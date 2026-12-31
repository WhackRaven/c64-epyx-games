import type { AnyEventId, Contestant, EventResult, GameId, LibraryGameId } from '../types';

export type RoomGameId = GameId | LibraryGameId;
export type RoomEventId = AnyEventId | LibraryGameId;

export interface RoomPlayer extends Contestant {
  peerId: string;
}

export interface RoomEventResult extends EventResult {
  peerId: string;
}

export interface EventConfig {
  poleVaultHeightIdx?: number;
}

export type RoomPhase = 'lobby' | 'configuring' | 'playing' | 'standings' | 'podium';

export interface RoomSnapshot {
  code: string;
  game: RoomGameId;
  hostPeerId: string;
  phase: RoomPhase;
  players: RoomPlayer[];
  eventQueue: RoomEventId[];
  currentEventIndex: number;
  eventConfig: EventConfig;
  eventResults: Record<string, RoomEventResult[]>;
  medalsAwardedForIndex: number;
}

export type TransportKind = 'cloudflare_ws' | 'local_tabs' | 'solo_preview';

export interface RoomClientListener {
  onStateChange(state: RoomSnapshot): void;
  onMatchStarted(state: RoomSnapshot): void;
  onEventConfigReady?(state: RoomSnapshot): void;
  onScoreUpdate(eventIndex: number, eventId: RoomEventId, result: RoomEventResult, state: RoomSnapshot): void;
  onRoundAdvanced?(state: RoomSnapshot): void;
  onError?(message: string): void;
}

declare global {
  interface Window {
    __C64_ROOM_WS_URL__?: string;
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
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

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function resolveServerUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('server');
    if (q && (q.startsWith('ws://') || q.startsWith('wss://'))) {
      return q.replace(/\/$/, '');
    }
  } catch {
    // ignore
  }
  if (window.__C64_ROOM_WS_URL__) {
    return window.__C64_ROOM_WS_URL__.replace(/\/$/, '');
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ROOM_WS_URL;
  if (envUrl && (envUrl.startsWith('ws://') || envUrl.startsWith('wss://'))) {
    return envUrl.replace(/\/$/, '');
  }
  return null;
}

/**
 * Dual-transport Synchronized Live-Room Client:
 * - Connects via WebSocket to the hosted Live-Room backend when configured.
 * - Falls back seamlessly to BroadcastChannel local tab-to-tab sync with identical
 *   host-authoritative pacing, shared event config, wait-for-all scoring, and host-controlled progression.
 */
export class RoomClient {
  public readonly peerId: string;
  public transport: TransportKind = 'local_tabs';
  public snapshot: RoomSnapshot | null = null;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private listener: RoomClientListener | null = null;
  private isHostLocal = false;

  constructor() {
    this.peerId = `P${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  }

  public setListener(listener: RoomClientListener | null): void {
    this.listener = listener;
  }

  public get isHost(): boolean {
    return Boolean(this.snapshot && this.snapshot.hostPeerId === this.peerId);
  }

  public get hostName(): string {
    if (!this.snapshot) return 'HOST';
    return this.snapshot.players.find((p) => p.peerId === this.snapshot!.hostPeerId)?.name ?? 'HOST';
  }

  public connect(
    code: string,
    game: RoomGameId,
    playerName: string,
    countryId: number,
    asHost: boolean
  ): void {
    this.disconnect();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || generateRoomCode();
    const serverUrl = resolveServerUrl();

    if (serverUrl) {
      this.connectWebSocket(serverUrl, cleanCode, game, playerName, countryId);
    } else {
      this.connectLocalChannel(cleanCode, game, playerName, countryId, asHost);
    }
  }

  private phaseForEvent(eventId: string): RoomPhase {
    return EVENTS_REQUIRING_HOST_CONFIG.has(eventId) ? 'configuring' : 'playing';
  }

  private connectWebSocket(
    serverUrl: string,
    code: string,
    game: RoomGameId,
    playerName: string,
    countryId: number
  ): void {
    this.transport = 'cloudflare_ws';
    const ws = new WebSocket(`${serverUrl}/api/room/${code}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          peerId: this.peerId,
          name: playerName,
          countryId,
          game,
        })
      );
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        if (msg.state) {
          this.snapshot = msg.state as RoomSnapshot;
        }
        if (!this.snapshot) return;
        if (msg.type === 'room_state') {
          this.listener?.onStateChange(this.snapshot);
        } else if (msg.type === 'match_started') {
          this.listener?.onMatchStarted(this.snapshot);
        } else if (msg.type === 'event_config_ready') {
          this.listener?.onEventConfigReady?.(this.snapshot);
        } else if (msg.type === 'score_update') {
          this.listener?.onScoreUpdate(
            Number(msg.eventIndex ?? this.snapshot.currentEventIndex),
            msg.eventId as RoomEventId,
            msg.result as RoomEventResult,
            this.snapshot
          );
        } else if (msg.type === 'round_advanced') {
          this.listener?.onRoundAdvanced?.(this.snapshot);
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      this.listener?.onError?.('ONLINE VERBINDUNG FEHLGESCHLAGEN');
    };
  }

  private connectLocalChannel(
    code: string,
    game: RoomGameId,
    playerName: string,
    countryId: number,
    asHost: boolean
  ): void {
    this.isHostLocal = asHost;
    this.snapshot = {
      code,
      game,
      hostPeerId: asHost ? this.peerId : '',
      phase: 'lobby',
      players: [
        {
          id: 0,
          peerId: this.peerId,
          name: playerName,
          countryId,
          gold: 0,
          silver: 0,
          bronze: 0,
        },
      ],
      eventQueue: [],
      currentEventIndex: 0,
      eventConfig: {},
      eventResults: {},
      medalsAwardedForIndex: -1,
    };

    try {
      const bc = new BroadcastChannel(`c64-epyx-room-${code}`);
      this.bc = bc;
      this.transport = 'local_tabs';

      bc.onmessage = (evt) => {
        const msg = evt.data as Record<string, unknown>;
        if (!msg || msg.sender === this.peerId) return;
        this.handleLocalMessage(msg);
      };

      if (asHost) {
        this.listener?.onStateChange(this.snapshot);
        this.postLocal({ type: 'room_state', state: this.snapshot });
      } else {
        this.listener?.onStateChange(this.snapshot);
        this.postLocal({
          type: 'join',
          peerId: this.peerId,
          name: playerName,
          countryId,
          game,
        });
      }
    } catch {
      this.transport = 'solo_preview';
      this.isHostLocal = true;
      this.snapshot.hostPeerId = this.peerId;
      this.listener?.onStateChange(this.snapshot);
    }
  }

  private finalizeLocalRoundIfReady(): void {
    if (!this.snapshot || this.snapshot.phase !== 'playing') return;
    const idx = this.snapshot.currentEventIndex;
    const key = String(idx);
    const list = this.snapshot.eventResults[key] ?? [];
    const activeIds = new Set(this.snapshot.players.map((p) => p.peerId));
    const activeResults = list.filter((r) => activeIds.has(r.peerId));
    if (activeResults.length < this.snapshot.players.length) return;

    if (this.snapshot.medalsAwardedForIndex < idx) {
      const eventId = this.snapshot.eventQueue[idx];
      const lower = LOWER_IS_BETTER.has(eventId);
      const valid = [...activeResults]
        .filter((r) => !r.disqualified)
        .sort((a, b) => (lower ? a.value - b.value : b.value - a.value));
      const award = (slot: number, field: 'gold' | 'silver' | 'bronze') => {
        const r = valid[slot];
        if (!r) return;
        const p = this.snapshot!.players.find((x) => x.peerId === r.peerId);
        if (p) p[field]++;
      };
      award(0, 'gold');
      award(1, 'silver');
      award(2, 'bronze');
      this.snapshot.medalsAwardedForIndex = idx;
    }
    this.snapshot.phase = 'standings';
  }

  private handleLocalMessage(msg: Record<string, unknown>): void {
    if (!this.snapshot) return;
    const type = String(msg.type ?? '');

    if (this.isHostLocal) {
      if (type === 'join') {
        const peerId = String(msg.peerId ?? '');
        if (!peerId) return;
        const existing = this.snapshot.players.find((p) => p.peerId === peerId);
        if (existing) {
          existing.name = String(msg.name ?? existing.name);
          existing.countryId = Number(msg.countryId ?? existing.countryId);
        } else if (this.snapshot.players.length < 8) {
          const nextId = this.snapshot.players.reduce((m, p) => Math.max(m, p.id + 1), 0);
          this.snapshot.players.push({
            id: nextId,
            peerId,
            name: String(msg.name ?? 'GUEST').slice(0, 10),
            countryId: Number(msg.countryId ?? 0),
            gold: 0,
            silver: 0,
            bronze: 0,
          });
        }
        this.postLocal({ type: 'room_state', state: this.snapshot });
        this.listener?.onStateChange(this.snapshot);
        return;
      }

      if (type === 'update_profile') {
        const p = this.snapshot.players.find((x) => x.peerId === msg.peerId);
        if (p) {
          if (typeof msg.name === 'string') p.name = msg.name;
          if (typeof msg.countryId === 'number') p.countryId = msg.countryId;
          this.postLocal({ type: 'room_state', state: this.snapshot });
          this.listener?.onStateChange(this.snapshot);
        }
        return;
      }

      if (type === 'leave') {
        this.snapshot.players = this.snapshot.players.filter((x) => x.peerId !== msg.peerId);
        this.finalizeLocalRoundIfReady();
        this.postLocal({ type: 'room_state', state: this.snapshot });
        this.listener?.onStateChange(this.snapshot);
        return;
      }

      if (type === 'submit_score') {
        const idx = this.snapshot.currentEventIndex;
        const key = String(idx);
        const eventId = this.snapshot.eventQueue[idx];
        const res = msg.result as RoomEventResult;
        const list = (this.snapshot.eventResults[key] ??= []);
        const pos = list.findIndex((r) => r.peerId === res.peerId);
        if (pos >= 0) list[pos] = res;
        else list.push(res);
        this.finalizeLocalRoundIfReady();
        this.postLocal({ type: 'score_update', eventIndex: idx, eventId, result: res, state: this.snapshot });
        this.listener?.onScoreUpdate(idx, eventId, res, this.snapshot);
        return;
      }
    }

    if (type === 'room_state' && msg.state) {
      this.snapshot = msg.state as RoomSnapshot;
      this.listener?.onStateChange(this.snapshot);
    } else if (type === 'match_started' && msg.state) {
      this.snapshot = msg.state as RoomSnapshot;
      this.listener?.onMatchStarted(this.snapshot);
    } else if (type === 'event_config_ready' && msg.state) {
      this.snapshot = msg.state as RoomSnapshot;
      this.listener?.onEventConfigReady?.(this.snapshot);
    } else if (type === 'score_update' && msg.state) {
      this.snapshot = msg.state as RoomSnapshot;
      this.listener?.onScoreUpdate(
        Number(msg.eventIndex ?? this.snapshot.currentEventIndex),
        msg.eventId as RoomEventId,
        msg.result as RoomEventResult,
        this.snapshot
      );
    } else if (type === 'round_advanced' && msg.state) {
      this.snapshot = msg.state as RoomSnapshot;
      this.listener?.onRoundAdvanced?.(this.snapshot);
    }
  }

  private postLocal(payload: Record<string, unknown>): void {
    try {
      this.bc?.postMessage({ ...payload, sender: this.peerId });
    } catch {
      // ignore
    }
  }

  public updateProfile(name: string, countryId: number): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update_profile', name, countryId }));
      return;
    }
    if (!this.snapshot) return;
    const me = this.snapshot.players.find((p) => p.peerId === this.peerId);
    if (me) {
      me.name = name;
      me.countryId = countryId;
    }
    if (this.isHostLocal) {
      this.postLocal({ type: 'room_state', state: this.snapshot });
      this.listener?.onStateChange(this.snapshot);
    } else {
      this.postLocal({ type: 'update_profile', peerId: this.peerId, name, countryId });
    }
  }

  public startMatch(eventQueue: RoomEventId[]): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'start_match', eventQueue }));
      return;
    }
    if (!this.snapshot || !this.isHostLocal) return;
    this.snapshot.eventQueue = [...eventQueue];
    this.snapshot.currentEventIndex = 0;
    this.snapshot.eventConfig = {};
    this.snapshot.eventResults = {};
    this.snapshot.medalsAwardedForIndex = -1;
    this.snapshot.phase = this.phaseForEvent(eventQueue[0]);
    for (const p of this.snapshot.players) {
      p.gold = 0;
      p.silver = 0;
      p.bronze = 0;
    }
    this.postLocal({ type: 'match_started', state: this.snapshot });
    this.listener?.onMatchStarted(this.snapshot);
  }

  /** Host-only: lock shared event configuration (e.g. Pole Vault opening bar height) for the entire room */
  public setEventConfig(config: EventConfig): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'set_event_config', config }));
      return;
    }
    if (!this.snapshot || !this.isHostLocal) return;
    this.snapshot.eventConfig = { ...config };
    this.snapshot.phase = 'playing';
    this.postLocal({ type: 'event_config_ready', state: this.snapshot });
    this.listener?.onEventConfigReady?.(this.snapshot);
  }

  public submitScore(eventIndex: number, eventId: RoomEventId, result: EventResult): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'submit_score',
          eventIndex,
          eventId,
          value: result.value,
          displayText: result.displayText,
          disqualified: result.disqualified,
          newWorldRecord: result.newWorldRecord,
        })
      );
      return;
    }
    if (!this.snapshot) return;
    const me = this.snapshot.players.find((p) => p.peerId === this.peerId);
    const full: RoomEventResult = {
      ...result,
      contestantId: me ? me.id : result.contestantId,
      peerId: this.peerId,
    };
    const key = String(eventIndex);
    const list = (this.snapshot.eventResults[key] ??= []);
    const pos = list.findIndex((r) => r.peerId === this.peerId);
    if (pos >= 0) list[pos] = full;
    else list.push(full);

    if (this.isHostLocal) {
      this.finalizeLocalRoundIfReady();
      this.postLocal({ type: 'score_update', eventIndex, eventId, result: full, state: this.snapshot });
      this.listener?.onScoreUpdate(eventIndex, eventId, full, this.snapshot);
    } else {
      this.postLocal({ type: 'submit_score', eventIndex, eventId, result: full });
      this.listener?.onScoreUpdate(eventIndex, eventId, full, this.snapshot);
    }
  }

  /** Host-only: advance the whole room from Standings -> Next Event (or Podium) or Podium -> Lobby */
  public advanceRound(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'advance_round' }));
      return;
    }
    if (!this.snapshot || !this.isHostLocal) return;
    if (this.snapshot.phase === 'standings') {
      if (this.snapshot.currentEventIndex + 1 < this.snapshot.eventQueue.length) {
        this.snapshot.currentEventIndex++;
        this.snapshot.eventConfig = {};
        const nextEv = this.snapshot.eventQueue[this.snapshot.currentEventIndex];
        this.snapshot.phase = this.phaseForEvent(nextEv);
      } else {
        this.snapshot.phase = 'podium';
      }
      this.postLocal({ type: 'round_advanced', state: this.snapshot });
      this.listener?.onRoundAdvanced?.(this.snapshot);
    } else if (this.snapshot.phase === 'podium') {
      this.snapshot.phase = 'lobby';
      this.snapshot.eventConfig = {};
      this.postLocal({ type: 'round_advanced', state: this.snapshot });
      this.listener?.onRoundAdvanced?.(this.snapshot);
    }
  }

  public returnToLobby(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'return_lobby' }));
      return;
    }
    if (!this.snapshot || !this.isHostLocal) return;
    this.snapshot.phase = 'lobby';
    this.snapshot.eventConfig = {};
    this.postLocal({ type: 'round_advanced', state: this.snapshot });
    this.listener?.onRoundAdvanced?.(this.snapshot);
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      this.postLocal({ type: 'leave', peerId: this.peerId });
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.snapshot = null;
  }
}
