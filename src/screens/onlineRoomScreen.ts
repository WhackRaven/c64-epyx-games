import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import { generateRoomCode, type RoomClient, type RoomSnapshot } from '../net/roomClient';
import type { AnyEventId, AppState, InputState, ScreenScene, SummerEventId, WinterEventId } from '../types';

const SUMMER_ALL: SummerEventId[] = [
  'pole_vault',
  'platform_diving',
  'relay_4x400',
  'dash_100m',
  'gymnastics',
  'freestyle_relay',
  'freestyle_100m',
  'skeet_shooting',
];

const WINTER_ALL: WinterEventId[] = [
  'hot_dog',
  'biathlon',
  'figure_skating',
  'ski_jump',
  'speed_skating',
  'free_skating',
  'bobsled',
];

interface QueuePreset {
  label: string;
  events: AnyEventId[];
}

/**
 * Authentic C64 Live-Room Code Multiplayer Lobby!
 * - Create a 4-character Room Code (Host) or Join an existing Room Code (Guest).
 * - Displays all connected players live with their real extracted 1984 ROM country flags!
 * - Works immediately across 2 browser tabs via BroadcastChannel AND over the internet
 *   when deployed to Cloudflare Workers + Durable Objects (`cloudflare/src/worker.ts`)!
 */
export class OnlineRoomScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private state: AppState;
  private roomClient: RoomClient;
  private onMatchStart: (snapshot: RoomSnapshot) => void;
  private onBack: () => void;

  private view: 'entry' | 'lobby' = 'entry';
  private entryCursor = 0; // 0 = Create Room, 1 = Join Room
  private presetIdx = 0;
  private myName = 'PLAYER 1';
  private myCountryId = 4; // Default: Austria (user can switch with LEFT/RIGHT in lobby!)
  private modalOpen = false;
  private errorMsg = '';
  private snapshot: RoomSnapshot | null = null;
  private time = 0;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    state: AppState,
    roomClient: RoomClient,
    onMatchStart: (snapshot: RoomSnapshot) => void,
    onBack: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.state = state;
    this.roomClient = roomClient;
    this.onMatchStart = onMatchStart;
    this.onBack = onBack;
  }

  private get presets(): QueuePreset[] {
    if (this.state.selectedGame === 'winter') {
      return [
        { label: 'ALLE 7 WINTER EVENTS', events: [...WINTER_ALL] },
        { label: 'SKI JUMP', events: ['ski_jump'] },
        { label: 'HOT DOG AERIALS', events: ['hot_dog'] },
        { label: 'BIATHLON', events: ['biathlon'] },
        { label: 'BOBSLED', events: ['bobsled'] },
        { label: 'SPEED SKATING', events: ['speed_skating'] },
        { label: 'FIGURE SKATING', events: ['figure_skating'] },
        { label: 'FREE SKATING', events: ['free_skating'] },
      ];
    }
    return [
      { label: 'ALLE 8 SUMMER EVENTS', events: [...SUMMER_ALL] },
      { label: '100M DASH', events: ['dash_100m'] },
      { label: 'SKEET SHOOTING', events: ['skeet_shooting'] },
      { label: 'POLE VAULT', events: ['pole_vault'] },
      { label: 'PLATFORM DIVING', events: ['platform_diving'] },
      { label: '4X400M RELAY', events: ['relay_4x400'] },
      { label: 'GYMNASTICS', events: ['gymnastics'] },
      { label: '100M FREESTYLE', events: ['freestyle_100m'] },
      { label: 'FREESTYLE RELAY', events: ['freestyle_relay'] },
    ];
  }

  private preserveExistingLobby = false;

  public enterExistingLobby(snapshot: RoomSnapshot): void {
    this.preserveExistingLobby = true;
    this.snapshot = snapshot;
    this.view = 'lobby';
    this.errorMsg = '';
    this.modalOpen = false;
    this.roomClient.setListener({
      onStateChange: (snap) => {
        this.snapshot = snap;
        this.state.roomCode = snap.code;
        this.state.selectedGame = snap.game === 'winter' ? 'winter' : 'summer';
      },
      onMatchStarted: (snap) => {
        this.snapshot = snap;
        this.state.roomCode = snap.code;
        this.state.selectedGame = snap.game === 'winter' ? 'winter' : 'summer';
        this.onMatchStart(snap);
      },
      onScoreUpdate: () => {},
      onError: (msg) => {
        this.errorMsg = msg;
      },
    });
  }

  public enter(): void {
    this.time = 0;
    this.modalOpen = false;
    this.errorMsg = '';
    if (this.preserveExistingLobby && this.snapshot) {
      this.preserveExistingLobby = false;
      this.view = 'lobby';
      this.console.showCloudflareRoom(this.snapshot.code, 'ZURUECK IN DER LOBBY');
      return;
    }
    this.view = 'entry';
    this.entryCursor = 0;
    this.presetIdx = 0;
    this.snapshot = null;
    this.roomClient.disconnect();
    this.state.roomCode = null;
    this.state.localPeerId = this.roomClient.peerId;
    this.console.showCloudflareRoom('NEW', 'CREATE OR JOIN ROOM CODE');
  }

  private openModalPrompt(
    title: string,
    initialValue: string,
    maxLen: number,
    onSubmit: (val: string) => void
  ): void {
    const modal = document.getElementById('name-modal');
    const titleEl = document.getElementById('name-modal-title');
    const inputEl = document.getElementById('name-modal-input') as HTMLInputElement | null;
    const okBtn = document.getElementById('name-modal-ok');
    if (!modal || !titleEl || !inputEl || !okBtn) {
      onSubmit(initialValue);
      return;
    }

    this.modalOpen = true;
    titleEl.textContent = title;
    inputEl.maxLength = maxLen;
    inputEl.value = initialValue;
    modal.classList.remove('hidden');
    window.setTimeout(() => {
      inputEl.focus();
      inputEl.select();
    }, 30);

    const finish = () => {
      cleanup();
      this.modalOpen = false;
      modal.classList.add('hidden');
      inputEl.maxLength = 10;
      this.audio.playSfx('beep');
      onSubmit(inputEl.value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cleanup();
        this.modalOpen = false;
        modal.classList.add('hidden');
        inputEl.maxLength = 10;
      }
    };
    const cleanup = () => {
      okBtn.removeEventListener('click', finish);
      inputEl.removeEventListener('keydown', onKey);
    };
    okBtn.addEventListener('click', finish);
    inputEl.addEventListener('keydown', onKey);
  }

  private startRoomConnection(code: string, asHost: boolean): void {
    this.errorMsg = '';
    this.roomClient.setListener({
      onStateChange: (snap) => {
        this.snapshot = snap;
        this.state.roomCode = snap.code;
        this.state.selectedGame = snap.game === 'winter' ? 'winter' : 'summer';
      },
      onMatchStarted: (snap) => {
        this.snapshot = snap;
        this.state.roomCode = snap.code;
        this.state.selectedGame = snap.game === 'winter' ? 'winter' : 'summer';
        this.onMatchStart(snap);
      },
      onScoreUpdate: () => {
        // Handled globally by C64App once match is underway
      },
      onError: (msg) => {
        this.errorMsg = msg;
      },
    });
    this.roomClient.connect(code, this.state.selectedGame, this.myName, this.myCountryId, asHost);
    this.view = 'lobby';
    this.console.showCloudflareRoom(
      code,
      asHost ? 'HOST LOBBY BEREIT' : 'JOINING ROOM...'
    );
  }

  private triggerCreateRoom(): void {
    const code = generateRoomCode();
    this.openModalPrompt('DEIN SPIELERNAME (HOST):', this.myName, 10, (raw) => {
      const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10);
      if (clean) this.myName = clean;
      this.startRoomConnection(code, true);
    });
  }

  private triggerJoinRoom(): void {
    this.openModalPrompt('RAUM-CODE EINGEBEN (4 ZEICHEN):', '', 6, (rawCode) => {
      const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (code.length < 4) {
        this.errorMsg = 'CODE MUSS MIND. 4 ZEICHEN HABEN!';
        this.audio.playSfx('fail');
        return;
      }
      this.openModalPrompt(`NAME FUER RAUM ${code}:`, this.myName === 'PLAYER 1' ? 'PLAYER 2' : this.myName, 10, (rawName) => {
        const clean = rawName.trim().toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10);
        if (clean) this.myName = clean;
        this.startRoomConnection(code, false);
      });
    });
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    if (this.modalOpen) return;

    if (this.view === 'entry') {
      if (input.backPressed) {
        this.audio.playSfx('click');
        this.onBack();
        return;
      }
      if (input.upPressed || input.downPressed) {
        this.entryCursor = this.entryCursor === 0 ? 1 : 0;
        this.audio.playSfx('click');
      }
      if (input.digitPressed === 1) {
        this.triggerCreateRoom();
        return;
      }
      if (input.digitPressed === 2) {
        this.triggerJoinRoom();
        return;
      }
      if (input.pointerTap) {
        const { y } = input.pointerTap;
        if (y >= 64 && y <= 98) {
          this.entryCursor = 0;
          this.triggerCreateRoom();
          return;
        }
        if (y >= 106 && y <= 140) {
          this.entryCursor = 1;
          this.triggerJoinRoom();
          return;
        }
        if (y >= 172) {
          this.audio.playSfx('click');
          this.onBack();
          return;
        }
      }
      if (input.firePressed) {
        if (this.entryCursor === 0) this.triggerCreateRoom();
        else this.triggerJoinRoom();
      }
      return;
    }

    // In Lobby!
    if (input.backPressed) {
      this.audio.playSfx('click');
      this.roomClient.disconnect();
      this.view = 'entry';
      return;
    }

    // LEFT / RIGHT cycles your country flag live in the lobby!
    if (input.leftPressed) {
      this.myCountryId = (this.myCountryId + 17) % 18;
      this.audio.playSfx('click');
      this.roomClient.updateProfile(this.myName, this.myCountryId);
    } else if (input.rightPressed) {
      this.myCountryId = (this.myCountryId + 1) % 18;
      this.audio.playSfx('click');
      this.roomClient.updateProfile(this.myName, this.myCountryId);
    }

    // Host: UP / DOWN selects event preset; FIRE starts match for all players in room!
    if (this.roomClient.isHost) {
      const list = this.presets;
      if (input.upPressed) {
        this.presetIdx = (this.presetIdx + list.length - 1) % list.length;
        this.audio.playSfx('click');
      } else if (input.downPressed) {
        this.presetIdx = (this.presetIdx + 1) % list.length;
        this.audio.playSfx('click');
      }

      if (input.pointerTap) {
        const { x, y } = input.pointerTap;
        if (y >= 140 && y <= 156) {
          // Cycle event preset on tap
          this.presetIdx = (this.presetIdx + 1) % list.length;
          this.audio.playSfx('click');
          return;
        }
        if (y >= 160 && y <= 186 && x >= 56 && x <= 264) {
          this.audio.playSfx('beep');
          this.roomClient.startMatch(list[this.presetIdx].events);
          return;
        }
        if (y >= 46 && y <= 62) {
          this.myCountryId = (this.myCountryId + 1) % 18;
          this.audio.playSfx('click');
          this.roomClient.updateProfile(this.myName, this.myCountryId);
          return;
        }
      }

      if (input.firePressed) {
        this.audio.playSfx('beep');
        this.roomClient.startMatch(list[this.presetIdx].events);
      }
    } else if (input.pointerTap && input.pointerTap.y >= 46 && input.pointerTap.y <= 62) {
      this.myCountryId = (this.myCountryId + 1) % 18;
      this.audio.playSfx('click');
      this.roomClient.updateProfile(this.myName, this.myCountryId);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(6, 6, 308, 188);
    ctx.strokeStyle = '#75cec8';
    ctx.lineWidth = 2;
    ctx.strokeRect(9, 9, 302, 182);

    if (this.view === 'entry') {
      this.renderEntry(ctx);
    } else {
      this.renderLobby(ctx);
    }
  }

  private renderEntry(ctx: CanvasRenderingContext2D): void {
    const gameLabel = this.state.selectedGame === 'winter' ? 'WINTER GAMES' : 'SUMMER GAMES';
    this.font.draw(ctx, 'LIVE-RAUM MULTIPLAYER', 160, 18, '#edf171', 1, 'center');
    this.font.draw(ctx, `${gameLabel} - LIVE LOBBY`, 160, 32, '#75cec8', 1, 'center');
    this.font.draw(ctx, 'ERSTELLE ODER TRITT PER CODE BEI', 160, 46, '#ffffff', 1, 'center');

    const opts = [
      { title: '1) RAUM ERSTELLEN', sub: 'ERZEUGT 4-STELLIGEN CODE' },
      { title: '2) RAUM BEITRETEN', sub: 'CODE VOM FREUND EINGEBEN' },
    ];
    for (let i = 0; i < 2; i++) {
      const y = 66 + i * 42;
      const active = this.entryCursor === i;
      ctx.fillStyle = active ? '#706deb' : '#1b1963';
      ctx.fillRect(24, y, 272, 32);
      if (active) {
        ctx.fillStyle = '#edf171';
        ctx.fillRect(24, y, 4, 32);
      }
      this.font.draw(ctx, (active ? '> ' : '  ') + opts[i].title, 32, y + 6, active ? '#edf171' : '#ffffff', 1, 'left');
      this.font.draw(ctx, '  ' + opts[i].sub, 32, y + 19, '#75cec8', 1, 'left');
    }

    if (this.errorMsg) {
      this.font.draw(ctx, this.errorMsg, 160, 152, '#c46c71', 1, 'center');
    } else {
      this.font.draw(ctx, 'TIPP: AUCH IN 2 TABS TESTBAR!', 160, 152, '#a9ff9f', 1, 'center');
    }
    this.font.draw(ctx, 'ESC / KLICK UNTEN = ZURUECK', 160, 174, '#b2b2b2', 1, 'center');
  }

  private renderLobby(ctx: CanvasRenderingContext2D): void {
    const snap = this.snapshot;
    const code = snap?.code ?? '----';
    const modeTag =
      this.roomClient.transport === 'cloudflare_ws'
        ? 'ONLINE LIVE'
        : this.roomClient.transport === 'local_tabs'
          ? 'LOKAL TAB-SYNC'
          : 'LOKAL PREVIEW';

    // Top Room Code Banner
    ctx.fillStyle = '#1b1963';
    ctx.fillRect(14, 14, 292, 26);
    this.font.draw(ctx, `RAUM-CODE: ${code}`, 22, 23, '#edf171', 1, 'left');
    this.font.draw(ctx, modeTag, 300, 23, '#a9ff9f', 1, 'right');

    // My Flag Selector Bar
    const myCountry = this.assets.rom.countries[this.myCountryId];
    ctx.fillStyle = '#141347';
    ctx.fillRect(14, 44, 292, 16);
    ctx.drawImage(this.assets.images.flags, myCountry.flagCol * 80, myCountry.flagRow * 40, 80, 40, 20, 47, 20, 10);
    this.font.draw(ctx, `< LAND: ${myCountry.name} > (L/R)`, 46, 48, '#75cec8', 1, 'left');

    // Connected Players List (up to 6 visible crisply)
    const players = snap?.players ?? [];
    this.font.draw(ctx, `SPIELER IM RAUM (${players.length}/8):`, 18, 65, '#ffffff', 1, 'left');

    for (let i = 0; i < Math.min(5, players.length); i++) {
      const p = players[i];
      const c = this.assets.rom.countries[p.countryId] ?? this.assets.rom.countries[0];
      const py = 77 + i * 12;
      ctx.drawImage(this.assets.images.flags, c.flagCol * 80, c.flagRow * 40, 80, 40, 18, py, 18, 9);
      const isHost = p.peerId === snap?.hostPeerId;
      const isMe = p.peerId === this.roomClient.peerId;
      this.font.draw(
        ctx,
        `${p.name}${isHost ? ' [HOST]' : ''}${isMe ? ' (DU)' : ''}`,
        42,
        py + 1,
        isMe ? '#edf171' : '#ffffff',
        1,
        'left'
      );
    }

    // Event selector & Start button (Host) or Waiting status (Guest)
    if (this.roomClient.isHost) {
      const preset = this.presets[this.presetIdx];
      ctx.fillStyle = '#1b1963';
      ctx.fillRect(14, 140, 292, 16);
      this.font.draw(ctx, `EVENTS (U/D): ${preset.label}`, 160, 144, '#75cec8', 1, 'center');

      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(58, 161, 204, 20);
      this.font.draw(ctx, 'FIRE / KLICK = START!', 160, 167, '#edf171', 1, 'center');
    } else {
      const dots = '.'.repeat((Math.floor(this.time * 2) % 3) + 1);
      ctx.fillStyle = '#1b1963';
      ctx.fillRect(24, 152, 272, 24);
      this.font.draw(ctx, `WARTE AUF HOST START${dots}`, 160, 160, '#edf171', 1, 'center');
    }
  }
}
