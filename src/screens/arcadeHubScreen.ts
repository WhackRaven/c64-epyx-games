import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import { getLibraryGame, loadHighScore, saveHighScore } from '../library/catalog';
import { generateRoomCode, type RoomClient, type RoomSnapshot } from '../net/roomClient';
import type {
  Contestant,
  InputState,
  LibraryGameId,
  LibraryGameResult,
  PlayMode,
  ScreenScene,
} from '../types';

/**
 * Unified Mode Select, Local Multiplayer (2-4P), Synchronized Online Live-Room Lobby
 * (4-char Room Code + Wait-For-All + Host Next Round), and Standings/Podium for ALL
 * new Library games! Adapts visually to each game's custom palette!
 */
export class ArcadeHubScreen implements ScreenScene {
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private roomClient: RoomClient;
  private onLaunchGame: (
    gameId: LibraryGameId,
    mode: PlayMode,
    players: Contestant[],
    playerIndex: number,
    isOnline: boolean
  ) => void;
  private onBackToLibrary: () => void;

  private gameId: LibraryGameId = 'boulder_dash';
  private view: 'mode' | 'local_count' | 'room_entry' | 'room_lobby' | 'standings' = 'mode';
  private cursor = 0;
  private localCount = 2;
  private myName = 'PLAYER 1';
  private modalOpen = false;
  private errorMsg = '';
  private time = 0;

  private mode: PlayMode = 'single';
  private contestants: Contestant[] = [];
  private results: { contestantId: number; name: string; score: number; displayText: string }[] = [];
  private currentTurnIdx = 0;
  private snapshot: RoomSnapshot | null = null;
  private lastNewHigh = false;

  constructor(
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    roomClient: RoomClient,
    onLaunchGame: (
      gameId: LibraryGameId,
      mode: PlayMode,
      players: Contestant[],
      playerIndex: number,
      isOnline: boolean
    ) => void,
    onBackToLibrary: () => void
  ) {
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.roomClient = roomClient;
    this.onLaunchGame = onLaunchGame;
    this.onBackToLibrary = onBackToLibrary;
  }

  public configureGame(gameId: LibraryGameId): void {
    this.gameId = gameId;
    this.view = 'mode';
    this.cursor = 0;
    this.errorMsg = '';
    this.results = [];
    this.contestants = [];
    this.snapshot = null;
    this.lastNewHigh = false;
  }

  public enter(): void {
    this.time = 0;
    this.modalOpen = false;
    const meta = getLibraryGame(this.gameId);
    if (this.view === 'mode') {
      this.roomClient.disconnect();
      this.console.showLoadLibraryGame(meta.diskFile, meta.prgName, `${meta.year} ${meta.publisher}`);
      if (meta.sidSlug) {
        this.audio.playLibrarySid(meta.sidSlug, true);
      }
    }
  }

  public returnToMode(): void {
    this.view = 'mode';
    this.errorMsg = '';
  }

  /**
   * Called by main.ts when a Library game turn completes.
   * Returns true if another local player's turn was immediately launched,
   * or false if main.ts should switch back to ArcadeHubScreen to display Standings.
   */
  public handleGameFinished(res: LibraryGameResult): boolean {
    this.lastNewHigh = saveHighScore(this.gameId, res.score);

    if (this.mode === 'online_room') {
      const me = this.contestants[this.currentTurnIdx];
      this.roomClient.submitScore(0, this.gameId, {
        contestantId: me?.id ?? 0,
        value: res.score,
        displayText: res.displayText,
      });
      this.syncOnlineResults();
      this.view = 'standings';
      return false;
    }

    const cur = this.contestants[this.currentTurnIdx];
    this.results.push({
      contestantId: cur?.id ?? this.currentTurnIdx,
      name: cur?.name ?? `PLAYER ${this.currentTurnIdx + 1}`,
      score: res.score,
      displayText: res.displayText,
    });
    this.currentTurnIdx++;

    if (this.mode === 'local_multi' && this.currentTurnIdx < this.contestants.length) {
      this.onLaunchGame(this.gameId, 'local_multi', this.contestants, this.currentTurnIdx, false);
      return true;
    }

    this.results.sort((a, b) => b.score - a.score);
    this.view = 'standings';
    return false;
  }

  private syncOnlineResults(): void {
    const snap = this.roomClient.snapshot;
    if (!snap) return;
    this.snapshot = snap;
    this.contestants = snap.players.map((p) => ({ ...p }));
    const raw = snap.eventResults['0'] ?? [];
    this.results = raw
      .map((r) => {
        const p = snap.players.find((x) => x.id === r.contestantId);
        return {
          contestantId: r.contestantId,
          name: p?.name ?? 'PLAYER',
          score: r.value,
          displayText: r.displayText,
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  private openPrompt(title: string, initial: string, maxLen: number, cb: (val: string) => void): void {
    const modal = document.getElementById('name-modal');
    const titleEl = document.getElementById('name-modal-title');
    const inputEl = document.getElementById('name-modal-input') as HTMLInputElement | null;
    const okBtn = document.getElementById('name-modal-ok');
    if (!modal || !titleEl || !inputEl || !okBtn) {
      cb(initial);
      return;
    }
    this.modalOpen = true;
    titleEl.textContent = title;
    inputEl.maxLength = maxLen;
    inputEl.value = initial;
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
      cb(inputEl.value);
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

  private connectRoom(code: string, asHost: boolean): void {
    this.errorMsg = '';
    this.mode = 'online_room';
    this.roomClient.setListener({
      onStateChange: (snap) => {
        this.snapshot = snap;
        this.contestants = snap.players.map((p) => ({ ...p }));
        if (this.view === 'standings') this.syncOnlineResults();
      },
      onMatchStarted: (snap) => {
        this.snapshot = snap;
        this.contestants = snap.players.map((p) => ({ ...p }));
        this.results = [];
        const myIdx = this.contestants.findIndex((c) => c.peerId === this.roomClient.peerId);
        this.currentTurnIdx = myIdx >= 0 ? myIdx : 0;
        this.onLaunchGame(this.gameId, 'online_room', this.contestants, this.currentTurnIdx, true);
      },
      onScoreUpdate: () => {
        this.syncOnlineResults();
      },
      onRoundAdvanced: (snap) => {
        this.snapshot = snap;
        this.contestants = snap.players.map((p) => ({ ...p }));
        if (snap.phase === 'lobby') {
          this.view = 'room_lobby';
        } else if (snap.phase === 'podium') {
          this.roomClient.advanceRound(); // returns straight to lobby cleanly for rematch
        }
      },
      onError: (msg) => {
        this.errorMsg = msg;
      },
    });
    this.roomClient.connect(code, this.gameId, this.myName, 4, asHost);
    this.view = 'room_lobby';
    this.console.showCloudflareRoom(code, asHost ? 'HOST LOBBY BEREIT' : 'BEIGETRETEN');
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    if (this.modalOpen) return;

    const meta = getLibraryGame(this.gameId);

    if (this.view === 'mode') {
      const optCount = meta.multiplayer ? 3 : 1;
      if (input.backPressed) {
        this.audio.playSfx('click');
        this.onBackToLibrary();
        return;
      }
      if (optCount > 1) {
        if (input.upPressed) {
          this.cursor = (this.cursor + optCount - 1) % optCount;
          this.audio.playSfx('click');
        } else if (input.downPressed) {
          this.cursor = (this.cursor + 1) % optCount;
          this.audio.playSfx('click');
        }
      }
      if (input.digitPressed && input.digitPressed >= 1 && input.digitPressed <= optCount) {
        this.cursor = input.digitPressed - 1;
        this.confirmMode();
        return;
      }
      if (input.pointerTap) {
        const { y } = input.pointerTap;
        if (y >= 172) {
          this.audio.playSfx('click');
          this.onBackToLibrary();
          return;
        }
        for (let i = 0; i < optCount; i++) {
          const oy = 68 + i * 32;
          if (y >= oy && y <= oy + 26) {
            this.cursor = i;
            this.confirmMode();
            return;
          }
        }
      }
      if (input.firePressed) this.confirmMode();
      return;
    }

    if (this.view === 'local_count') {
      if (input.backPressed) {
        this.view = 'mode';
        this.audio.playSfx('click');
        return;
      }
      if (input.leftPressed || input.downPressed) {
        this.localCount = Math.max(2, this.localCount - 1);
        this.audio.playSfx('click');
      } else if (input.rightPressed || input.upPressed) {
        this.localCount = Math.min(4, this.localCount + 1);
        this.audio.playSfx('click');
      }
      if (input.firePressed || input.pointerTap) {
        this.audio.playSfx('beep');
        this.mode = 'local_multi';
        this.contestants = Array.from({ length: this.localCount }, (_, i) => ({
          id: i,
          name: `PLAYER ${i + 1}`,
          countryId: i % 18,
          gold: 0,
          silver: 0,
          bronze: 0,
        }));
        this.results = [];
        this.currentTurnIdx = 0;
        this.onLaunchGame(this.gameId, 'local_multi', this.contestants, 0, false);
      }
      return;
    }

    if (this.view === 'room_entry') {
      if (input.backPressed) {
        this.view = 'mode';
        this.audio.playSfx('click');
        return;
      }
      if (input.upPressed || input.downPressed) {
        this.cursor = this.cursor === 0 ? 1 : 0;
        this.audio.playSfx('click');
      }
      const doCreate = () => {
        const code = generateRoomCode();
        this.openPrompt('DEIN NAME (HOST):', this.myName, 10, (v) => {
          const c = v.trim().toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10);
          if (c) this.myName = c;
          this.connectRoom(code, true);
        });
      };
      const doJoin = () => {
        this.openPrompt('RAUM-CODE EINGEBEN:', '', 6, (rawCode) => {
          const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
          if (code.length < 4) {
            this.errorMsg = 'CODE MIND. 4 ZEICHEN!';
            return;
          }
          this.openPrompt(`NAME FUER ${code}:`, 'PLAYER 2', 10, (v) => {
            const c = v.trim().toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10);
            if (c) this.myName = c;
            this.connectRoom(code, false);
          });
        });
      };
      if (input.pointerTap) {
        if (input.pointerTap.y >= 170) {
          this.view = 'mode';
          return;
        }
        if (input.pointerTap.y >= 68 && input.pointerTap.y <= 100) doCreate();
        else if (input.pointerTap.y >= 108 && input.pointerTap.y <= 140) doJoin();
        return;
      }
      if (input.firePressed) {
        if (this.cursor === 0) doCreate();
        else doJoin();
      }
      return;
    }

    if (this.view === 'room_lobby') {
      if (input.backPressed) {
        this.roomClient.disconnect();
        this.view = 'mode';
        return;
      }
      if (this.roomClient.isHost && (input.firePressed || (input.pointerTap && input.pointerTap.y >= 148))) {
        this.audio.playSfx('beep');
        this.roomClient.startMatch([this.gameId]);
      }
      return;
    }

    if (this.view === 'standings') {
      if (this.time < 0.45) return;
      if (this.mode === 'online_room') {
        const allDone = this.snapshot?.phase === 'standings' || this.results.length >= this.contestants.length;
        if (!allDone || !this.roomClient.isHost) return;
        if (input.firePressed || input.pointerTap) {
          this.audio.playSfx('beep');
          this.roomClient.returnToLobby();
        }
        return;
      }
      if (input.backPressed) {
        this.audio.playSfx('click');
        this.view = 'mode';
        return;
      }
      if (input.firePressed || input.pointerTap) {
        this.audio.playSfx('beep');
        this.view = 'mode';
      }
    }
  }

  private confirmMode(): void {
    this.audio.playSfx('beep');
    if (this.cursor === 0) {
      this.mode = 'single';
      this.contestants = [{ id: 0, name: 'PLAYER 1', countryId: 4, gold: 0, silver: 0, bronze: 0 }];
      this.results = [];
      this.currentTurnIdx = 0;
      this.onLaunchGame(this.gameId, 'single', this.contestants, 0, false);
    } else if (this.cursor === 1) {
      this.view = 'local_count';
    } else {
      this.cursor = 0;
      this.view = 'room_entry';
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const meta = getLibraryGame(this.gameId);
    ctx.fillStyle = '#090912';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#141528';
    ctx.fillRect(8, 8, 304, 184);
    ctx.strokeStyle = meta.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 300, 180);

    // Header
    this.font.draw(ctx, meta.title, 160, 18, meta.accent, 1, 'center');
    this.font.draw(ctx, `${meta.year} ${meta.publisher} - ${meta.genre.slice(0, 20)}`, 160, 31, meta.accent2, 1, 'center');

    if (this.view === 'mode') {
      const hs = loadHighScore(this.gameId, 0);
      this.font.draw(ctx, `HIGHSCORE: ${hs}`, 160, 47, '#ffffff', 1, 'center');
      const opts = meta.multiplayer
        ? [
            { l: '1) SINGLEPLAYER', s: 'ALLEIN AUF HIGHSCORE-JAGD' },
            { l: '2) MULTIPLAYER (LOKAL)', s: '2-4 SPIELER NACHEINANDER' },
            { l: '3) LIVE-RAUM MIT CODE', s: 'ONLINE LOBBY MIT CODE' },
          ]
        : [{ l: '1) SPIEL STARTEN', s: 'ORIGINAL 1P CLASSIC MODUS' }];

      for (let i = 0; i < opts.length; i++) {
        const y = 68 + i * 32;
        const active = i === this.cursor;
        ctx.fillStyle = active ? '#282b57' : '#191b36';
        ctx.fillRect(24, y, 272, 26);
        if (active) {
          ctx.fillStyle = meta.accent;
          ctx.fillRect(24, y, 4, 26);
        }
        this.font.draw(ctx, (active ? '> ' : '  ') + opts[i].l, 32, y + 4, active ? meta.accent : '#ffffff', 1, 'left');
        this.font.draw(ctx, '  ' + opts[i].s, 32, y + 15, meta.accent2, 1, 'left');
      }
      this.font.draw(ctx, 'ESC / KLICK UNTEN = SPIELE-BOX', 160, 175, '#b2b2b2', 1, 'center');
      return;
    }

    if (this.view === 'local_count') {
      this.font.draw(ctx, 'WIE VIELE SPIELER? (2-4)', 160, 66, '#ffffff', 1, 'center');
      this.font.draw(ctx, `<  ${this.localCount} SPIELER  >`, 160, 96, meta.accent, 2, 'center');
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(72, 134, 176, 22);
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 141, '#ffffff', 1, 'center');
      return;
    }

    if (this.view === 'room_entry') {
      const opts = ['1) RAUM ERSTELLEN', '2) RAUM BEITRETEN'];
      for (let i = 0; i < 2; i++) {
        const y = 72 + i * 38;
        const active = i === this.cursor;
        ctx.fillStyle = active ? '#282b57' : '#191b36';
        ctx.fillRect(30, y, 260, 28);
        this.font.draw(ctx, (active ? '> ' : '  ') + opts[i], 42, y + 10, active ? meta.accent : '#ffffff', 1, 'left');
      }
      if (this.errorMsg) this.font.draw(ctx, this.errorMsg, 160, 152, '#c46c71', 1, 'center');
      this.font.draw(ctx, 'ESC = ZURUECK', 160, 174, '#b2b2b2', 1, 'center');
      return;
    }

    if (this.view === 'room_lobby') {
      const code = this.snapshot?.code ?? '----';
      const tag = this.roomClient.transport === 'cloudflare_ws' ? 'ONLINE LIVE' : 'LOKAL TAB-SYNC';
      ctx.fillStyle = '#1b1e40';
      ctx.fillRect(18, 48, 284, 22);
      this.font.draw(ctx, `RAUM-CODE: ${code}`, 26, 55, meta.accent, 1, 'left');
      this.font.draw(ctx, tag, 294, 55, '#a9ff9f', 1, 'right');

      const players = this.snapshot?.players ?? [];
      this.font.draw(ctx, `SPIELER (${players.length}/8):`, 22, 78, '#ffffff', 1, 'left');
      for (let i = 0; i < Math.min(4, players.length); i++) {
        const p = players[i];
        const isH = p.peerId === this.snapshot?.hostPeerId;
        this.font.draw(ctx, `${i + 1}. ${p.name}${isH ? ' [HOST]' : ''}`, 28, 92 + i * 13, '#75cec8', 1, 'left');
      }

      if (this.roomClient.isHost) {
        ctx.fillStyle = '#56ac4d';
        ctx.fillRect(54, 154, 212, 22);
        this.font.draw(ctx, 'HOST: FIRE = START!', 160, 161, '#edf171', 1, 'center');
      } else {
        const dots = '.'.repeat((Math.floor(this.time * 2) % 3) + 1);
        this.font.draw(ctx, `WARTE AUF HOST${dots}`, 160, 160, meta.accent, 1, 'center');
      }
      return;
    }

    // Standings & Podium!
    this.font.draw(ctx, 'ERGEBNIS & RANGLISTE', 160, 48, '#ffffff', 1, 'center');
    const medals = ['1ST', '2ND', '3RD'];
    const cols = ['#edf171', '#b2b2b2', '#8e5029'];
    let row = 0;
    for (const r of this.results.slice(0, 5)) {
      const y = 66 + row * 16;
      this.font.draw(ctx, medals[row] ?? `${row + 1}TH`, 24, y, cols[row] ?? '#ffffff', 1, 'left');
      this.font.draw(ctx, r.name.slice(0, 10), 66, y, '#ffffff', 1, 'left');
      this.font.draw(ctx, r.displayText, 296, y, cols[row] ?? meta.accent, 1, 'right');
      row++;
    }

    if (this.mode === 'online_room') {
      const doneIds = new Set(this.results.map((r) => r.contestantId));
      const waiting = this.contestants.filter((c) => !doneIds.has(c.id));
      const dots = '.'.repeat((Math.floor(this.time * 2) % 3) + 1);
      for (const w of waiting.slice(0, Math.max(0, 5 - row))) {
        const y = 66 + row * 16;
        this.font.draw(ctx, '---', 24, y, '#7b7b7b', 1, 'left');
        this.font.draw(ctx, w.name.slice(0, 10), 66, y, '#b2b2b2', 1, 'left');
        this.font.draw(ctx, `SPIELT${dots}`, 296, y, '#edf171', 1, 'right');
        row++;
      }

      if (waiting.length > 0) {
        this.font.draw(ctx, `WARTE AUF ALLE (${this.results.length}/${this.contestants.length})${dots}`, 160, 166, '#edf171', 1, 'center');
      } else if (this.roomClient.isHost) {
        ctx.fillStyle = '#56ac4d';
        ctx.fillRect(42, 156, 236, 22);
        this.font.draw(ctx, 'HOST: FIRE = ZURUECK ZUR LOBBY', 160, 163, '#edf171', 1, 'center');
      } else {
        this.font.draw(ctx, `ALLE FERTIG! WARTE AUF HOST${dots}`, 160, 166, '#a9ff9f', 1, 'center');
      }
      return;
    }

    if (this.lastNewHigh) {
      this.font.draw(ctx, 'NEUER HIGHSCORE!', 160, 152, '#a9ff9f', 1, 'center');
    }
    this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 172, meta.accent2, 1, 'center');
  }
}
