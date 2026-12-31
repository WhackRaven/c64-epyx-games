/**
 * Cloudflare Worker + Durable Object Live-Room Server for C64 Summer & Winter Games.
 *
 * Authoritative 5-phase room state machine:
 *   'lobby' -> ('configuring' for events with host-chosen rules like Pole Vault) -> 'playing'
 *           -> 'standings' (once ALL players finish & medals are awarded) -> next event or 'podium' -> 'lobby'
 *
 * Guarantees:
 * - Only the Room Creator (Host) chooses shared event settings (e.g. Pole Vault opening bar height).
 * - Everyone sees live Zwischenscores while waiting for the remaining players to finish.
 * - Nobody can advance until ALL players in the room have finished the current event.
 * - Only the Host can advance to the next event, the final podium, or back to the lobby.
 * - Disconnect-safe: if a player disconnects mid-event, remaining players never get softlocked.
 */

interface Env {
  GAME_ROOMS: DurableObjectNamespace;
}

interface RoomPlayer {
  id: number;
  peerId: string;
  name: string;
  countryId: number;
  gold: number;
  silver: number;
  bronze: number;
}

interface RoomEventResult {
  contestantId: number;
  peerId: string;
  value: number;
  displayText: string;
  disqualified?: boolean;
  newWorldRecord?: boolean;
}

interface EventConfig {
  poleVaultHeightIdx?: number;
}

type RoomPhase = 'lobby' | 'configuring' | 'playing' | 'standings' | 'podium';

interface RoomSnapshot {
  code: string;
  game: string;
  hostPeerId: string;
  phase: RoomPhase;
  players: RoomPlayer[];
  eventQueue: string[];
  currentEventIndex: number;
  eventConfig: EventConfig;
  eventResults: Record<string, RoomEventResult[]>;
  medalsAwardedForIndex: number;
}

const EVENTS_REQUIRING_HOST_CONFIG = new Set<string>(['pole_vault']);

const LOWER_IS_BETTER = new Set<string>([
  'dash_100m',
  'relay_4x400',
  'freestyle_100m',
  'freestyle_relay',
  'biathlon',
  'speed_skating',
  'bobsled',
]);

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return Response.json(
        { ok: true, service: 'c64-epyx-games-rooms', status: 'READY.' },
        { headers: CORS_HEADERS }
      );
    }

    const match = url.pathname.match(/^\/api\/room\/([A-Z0-9]{4,8})\/ws$/i);
    if (match) {
      const code = match[1].toUpperCase();
      const id = env.GAME_ROOMS.idFromName(code);
      const stub = env.GAME_ROOMS.get(id);
      return stub.fetch(request);
    }

    return new Response('C64 Epyx Games Live-Room Worker. Connect via /api/room/<CODE>/ws', {
      status: 200,
      headers: CORS_HEADERS,
    });
  },
};

export class GameRoom {
  private sockets = new Map<WebSocket, string>(); // ws -> peerId
  private snapshot: RoomSnapshot = {
    code: '',
    game: 'summer',
    hostPeerId: '',
    phase: 'lobby',
    players: [],
    eventQueue: [],
    currentEventIndex: 0,
    eventConfig: {},
    eventResults: {},
    medalsAwardedForIndex: -1,
  };

  constructor(_state: DurableObjectState, _env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/room\/([A-Z0-9]{4,8})\/ws$/i);
    if (match && !this.snapshot.code) {
      this.snapshot.code = match[1].toUpperCase();
    }

    const upgrade = request.headers.get('Upgrade');
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      return Response.json(this.snapshot, { headers: CORS_HEADERS });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    server.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        this.handleMessage(server, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    const onDisconnect = () => {
      const peerId = this.sockets.get(server);
      this.sockets.delete(server);
      if (peerId) {
        this.removePeer(peerId);
      }
    };
    server.addEventListener('close', onDisconnect);
    server.addEventListener('error', onDisconnect);

    return new Response(null, { status: 101, webSocket: client });
  }

  private phaseForEvent(eventId: string): RoomPhase {
    return EVENTS_REQUIRING_HOST_CONFIG.has(eventId) ? 'configuring' : 'playing';
  }

  private checkAndFinalizeRound(): void {
    if (this.snapshot.phase !== 'playing') return;
    if (this.snapshot.players.length === 0) return;

    const idx = this.snapshot.currentEventIndex;
    const key = String(idx);
    const results = this.snapshot.eventResults[key] ?? [];
    const activePeerIds = new Set(this.snapshot.players.map((p) => p.peerId));
    const activeResults = results.filter((r) => activePeerIds.has(r.peerId));

    if (activeResults.length < this.snapshot.players.length) {
      return; // Still waiting for remaining players!
    }

    if (this.snapshot.medalsAwardedForIndex < idx) {
      const eventId = this.snapshot.eventQueue[idx] ?? '';
      const lowerIsBetter = LOWER_IS_BETTER.has(eventId);
      const sorted = [...activeResults].sort((a, b) => {
        if (a.disqualified && !b.disqualified) return 1;
        if (!a.disqualified && b.disqualified) return -1;
        return lowerIsBetter ? a.value - b.value : b.value - a.value;
      });
      const valid = sorted.filter((r) => !r.disqualified);
      const award = (slot: number, field: 'gold' | 'silver' | 'bronze') => {
        const r = valid[slot];
        if (!r) return;
        const player = this.snapshot.players.find((p) => p.peerId === r.peerId);
        if (player) player[field]++;
      };
      award(0, 'gold');
      award(1, 'silver');
      award(2, 'bronze');
      this.snapshot.medalsAwardedForIndex = idx;
    }

    this.snapshot.phase = 'standings';
  }

  private handleMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    const type = String(msg.type ?? '');

    if (type === 'join') {
      const peerId = String(msg.peerId ?? '').slice(0, 32);
      if (!peerId) return;
      const name = String(msg.name ?? 'PLAYER').toUpperCase().slice(0, 10) || 'PLAYER';
      const countryId = Math.max(0, Math.min(17, Number(msg.countryId ?? 4) | 0));
      const game = typeof msg.game === 'string' && msg.game.trim() ? msg.game.trim().slice(0, 32) : 'summer';

      this.sockets.set(ws, peerId);
      if (this.snapshot.players.length === 0) {
        this.snapshot.game = game;
        this.snapshot.hostPeerId = peerId;
        this.snapshot.phase = 'lobby';
      }

      const existing = this.snapshot.players.find((p) => p.peerId === peerId);
      if (existing) {
        existing.name = name;
        existing.countryId = countryId;
      } else if (this.snapshot.players.length < 8) {
        const nextId = this.snapshot.players.reduce((m, p) => Math.max(m, p.id + 1), 0);
        this.snapshot.players.push({
          id: nextId,
          peerId,
          name,
          countryId,
          gold: 0,
          silver: 0,
          bronze: 0,
        });
      }
      this.broadcastState();
      return;
    }

    if (type === 'update_profile') {
      const peerId = this.sockets.get(ws);
      const player = this.snapshot.players.find((p) => p.peerId === peerId);
      if (!player) return;
      if (typeof msg.name === 'string' && msg.name.trim()) {
        player.name = msg.name.trim().toUpperCase().slice(0, 10);
      }
      if (typeof msg.countryId === 'number') {
        player.countryId = Math.max(0, Math.min(17, msg.countryId | 0));
      }
      this.broadcastState();
      return;
    }

    if (type === 'start_match') {
      const peerId = this.sockets.get(ws);
      if (peerId !== this.snapshot.hostPeerId) return;
      const events = Array.isArray(msg.eventQueue) ? msg.eventQueue.map(String) : [];
      if (events.length === 0) return;

      this.snapshot.eventQueue = events;
      this.snapshot.currentEventIndex = 0;
      this.snapshot.eventConfig = {};
      this.snapshot.eventResults = {};
      this.snapshot.medalsAwardedForIndex = -1;
      this.snapshot.phase = this.phaseForEvent(events[0]);
      for (const p of this.snapshot.players) {
        p.gold = 0;
        p.silver = 0;
        p.bronze = 0;
      }
      this.broadcast({ type: 'match_started', state: this.snapshot });
      return;
    }

    if (type === 'set_event_config') {
      const peerId = this.sockets.get(ws);
      if (peerId !== this.snapshot.hostPeerId) return;
      if (this.snapshot.phase !== 'configuring') return;

      const rawCfg = (msg.config ?? {}) as Record<string, unknown>;
      const cfg: EventConfig = {};
      if (typeof rawCfg.poleVaultHeightIdx === 'number') {
        cfg.poleVaultHeightIdx = Math.max(0, Math.min(15, rawCfg.poleVaultHeightIdx | 0));
      }
      this.snapshot.eventConfig = cfg;
      this.snapshot.phase = 'playing';
      this.broadcast({ type: 'event_config_ready', state: this.snapshot });
      return;
    }

    if (type === 'submit_score') {
      const peerId = this.sockets.get(ws);
      const player = this.snapshot.players.find((p) => p.peerId === peerId);
      if (!player) return;
      if (this.snapshot.phase !== 'playing' && this.snapshot.phase !== 'standings') return;

      const idx = this.snapshot.currentEventIndex;
      const key = String(idx);
      const eventId = this.snapshot.eventQueue[idx] ?? String(msg.eventId ?? '');
      if (!eventId) return;

      const list = (this.snapshot.eventResults[key] ??= []);
      const existingIdx = list.findIndex((r) => r.peerId === peerId);
      const entry: RoomEventResult = {
        contestantId: player.id,
        peerId,
        value: Number(msg.value ?? 0),
        displayText: String(msg.displayText ?? ''),
        disqualified: Boolean(msg.disqualified),
        newWorldRecord: Boolean(msg.newWorldRecord),
      };
      if (existingIdx >= 0) list[existingIdx] = entry;
      else list.push(entry);

      this.checkAndFinalizeRound();
      this.broadcast({
        type: 'score_update',
        eventIndex: idx,
        eventId,
        result: entry,
        state: this.snapshot,
      });
      return;
    }

    if (type === 'advance_round') {
      const peerId = this.sockets.get(ws);
      if (peerId !== this.snapshot.hostPeerId) return;

      if (this.snapshot.phase === 'standings') {
        if (this.snapshot.currentEventIndex + 1 < this.snapshot.eventQueue.length) {
          this.snapshot.currentEventIndex++;
          this.snapshot.eventConfig = {};
          const nextEv = this.snapshot.eventQueue[this.snapshot.currentEventIndex];
          this.snapshot.phase = this.phaseForEvent(nextEv);
        } else {
          this.snapshot.phase = 'podium';
        }
        this.broadcast({ type: 'round_advanced', state: this.snapshot });
        return;
      }

      if (this.snapshot.phase === 'podium') {
        this.snapshot.phase = 'lobby';
        this.snapshot.eventConfig = {};
        this.broadcast({ type: 'round_advanced', state: this.snapshot });
      }
      return;
    }

    if (type === 'return_lobby') {
      const peerId = this.sockets.get(ws);
      if (peerId === this.snapshot.hostPeerId) {
        this.snapshot.phase = 'lobby';
        this.snapshot.eventConfig = {};
        this.broadcast({ type: 'round_advanced', state: this.snapshot });
      }
    }
  }

  private removePeer(peerId: string): void {
    this.snapshot.players = this.snapshot.players.filter((p) => p.peerId !== peerId);
    if (this.snapshot.hostPeerId === peerId) {
      this.snapshot.hostPeerId = this.snapshot.players[0]?.peerId ?? '';
    }
    if (this.snapshot.players.length === 0) {
      this.snapshot.phase = 'lobby';
      this.snapshot.eventQueue = [];
      this.snapshot.currentEventIndex = 0;
      this.snapshot.eventConfig = {};
      this.snapshot.eventResults = {};
      this.snapshot.medalsAwardedForIndex = -1;
    } else {
      // Prevent room softlock if a player disconnects while others wait on them
      this.checkAndFinalizeRound();
    }
    this.broadcastState();
  }

  private broadcastState(): void {
    this.broadcast({ type: 'room_state', state: this.snapshot });
  }

  private broadcast(payload: unknown): void {
    const raw = JSON.stringify(payload);
    for (const ws of this.sockets.keys()) {
      try {
        ws.send(raw);
      } catch {
        // socket closed
      }
    }
  }
}
