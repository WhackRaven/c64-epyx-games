import './styles/c64.css';
import { SidAudioEngine } from './audio/sidAudio';
import { loadAllAssets, type GameAssets } from './engine/assets';
import { BitmapFont } from './engine/bitmapFont';
import { CommandConsole } from './engine/commandConsole';
import { InputManager } from './engine/input';
import { RoomClient, type RoomSnapshot } from './net/roomClient';
import { applyGameTheme, getLibraryGame } from './library/catalog';
import { LibraryScreen } from './screens/libraryScreen';
import { ArcadeHubScreen } from './screens/arcadeHubScreen';
import { GameSelectScreen } from './screens/gameSelectScreen';
import { ModeSelectScreen } from './screens/modeSelectScreen';
import { CountrySetupScreen } from './screens/countrySetupScreen';
import { OnlineRoomScreen } from './screens/onlineRoomScreen';
import { SummerMenuScreen } from './screens/summerMenuScreen';
import { OpeningCeremonyScreen } from './screens/openingCeremonyScreen';
import { WinterOpeningScreen } from './screens/winterOpeningScreen';
import { StandingsScreen } from './screens/standingsScreen';
// All 8 Summer Games (1984) Events
import { EventDash100m } from './events/eventDash100m';
import { EventSkeetShooting } from './events/eventSkeetShooting';
import { EventPoleVault } from './events/eventPoleVault';
import { EventPlatformDiving } from './events/eventPlatformDiving';
import { EventRelay4x400 } from './events/eventRelay4x400';
import { EventGymnastics } from './events/eventGymnastics';
import { EventSwimming } from './events/eventSwimming';
// All 7 Winter Games (1985) Events
import { EventSkiJump } from './events/winter/eventSkiJump';
import { EventHotDog } from './events/winter/eventHotDog';
import { EventBiathlon } from './events/winter/eventBiathlon';
import { EventBobsled } from './events/winter/eventBobsled';
import { EventSpeedSkating } from './events/winter/eventSpeedSkating';
import { EventSkating } from './events/winter/eventSkating';
// All 15 New C64 Library Classics
import { GameBoulderDash } from './games/gameBoulderDash';
import { GameBruceLee } from './games/gameBruceLee';
import { GameBubbleBobble } from './games/gameBubbleBobble';
import { GameParanoid } from './games/gameParanoid';
import { GameWizball } from './games/gameWizball';
import { GameIkPlus } from './games/gameIkPlus';
import { GameImpossibleMission } from './games/gameImpossibleMission';
import { GameTurrican2 } from './games/gameTurrican2';
import { GameLastNinja2 } from './games/gameLastNinja2';
import { GameGhostbusters } from './games/gameGhostbusters';
import { GameCaliforniaGames } from './games/gameCaliforniaGames';
import { GameArchon } from './games/gameArchon';
import { GameElite } from './games/gameElite';
import { GamePirates } from './games/gamePirates';
import { GameDefenderOfTheCrown } from './games/gameDefenderOfTheCrown';
import { GameGianaSisters } from './games/gameGianaSisters';
import { GameManiacMansion } from './games/gameManiacMansion';
import { GameZakMcKracken } from './games/gameZakMcKracken';
import type { AnyEventId, AppState, EventResult, LibraryGameId, LibraryGameScene, ScreenScene } from './types';

function parseRecordNumber(scoreText: string, fallback: number): number {
  const clean = scoreText.trim();
  if (clean.includes(':')) {
    const [mStr, sStr] = clean.split(':');
    const mins = parseInt(mStr, 10);
    const secs = parseFloat(sStr);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return mins * 60 + secs;
    }
  }
  const parsed = parseFloat(clean);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatRecordScore(eventId: AnyEventId, val: number): string {
  const fmtMinSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  };
  switch (eventId) {
    case 'relay_4x400':
    case 'freestyle_100m':
    case 'freestyle_relay':
    case 'biathlon':
    case 'speed_skating':
      return fmtMinSec(val);
    case 'skeet_shooting':
      return String(Math.round(val));
    case 'gymnastics':
    case 'hot_dog':
    case 'ski_jump':
    case 'figure_skating':
    case 'free_skating':
      return val.toFixed(1);
    default:
      return val.toFixed(2);
  }
}

class C64App {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio = new SidAudioEngine();
  private console: CommandConsole;
  private roomClient = new RoomClient();
  private input!: InputManager;
  private assets!: GameAssets;
  private menuFont!: BitmapFont;
  private trackFont!: BitmapFont;

  private state: AppState = {
    selectedGame: 'summer',
    playMode: 'single',
    contestants: [],
    eventQueue: [],
    currentEventIndex: 0,
    currentContestantIndex: 0,
    currentEventResults: [],
    summerRecords: [],
    winterRecords: [],
    isPractice: false,
    roomCode: null,
    localPeerId: null,
  };

  private currentScene: ScreenScene | null = null;
  private libraryScreen!: LibraryScreen;
  private arcadeHubScreen!: ArcadeHubScreen;
  private libraryGames = new Map<LibraryGameId, LibraryGameScene>();

  private gameSelectScreen!: GameSelectScreen;
  private modeSelectScreen!: ModeSelectScreen;
  private countrySetupScreen!: CountrySetupScreen;
  private onlineRoomScreen!: OnlineRoomScreen;
  private gameMenuScreen!: SummerMenuScreen;
  private summerOpeningScreen!: OpeningCeremonyScreen;
  private winterOpeningScreen!: WinterOpeningScreen;
  private standingsScreen!: StandingsScreen;

  // Summer Games Events (8/8)
  private eventDash!: EventDash100m;
  private eventSkeet!: EventSkeetShooting;
  private eventPoleVault!: EventPoleVault;
  private eventDiving!: EventPlatformDiving;
  private eventRelay!: EventRelay4x400;
  private eventGymnastics!: EventGymnastics;
  private eventSwimming!: EventSwimming;

  // Winter Games Events (7/7)
  private eventSkiJump!: EventSkiJump;
  private eventHotDog!: EventHotDog;
  private eventBiathlon!: EventBiathlon;
  private eventBobsled!: EventBobsled;
  private eventSpeedSkating!: EventSpeedSkating;
  private eventSkating!: EventSkating;

  private lastFrameTime = 0;

  constructor() {
    this.canvas = document.getElementById('c64-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.console = new CommandConsole(this.audio);
    this.bindHardwareButtons();
    void this.boot();
  }

  private bindHardwareButtons(): void {
    const appEl = document.getElementById('app')!;
    const crtWrap = document.getElementById('crt-wrap')!;
    const btnSound = document.getElementById('btn-sound')!;
    const btnCrt = document.getElementById('btn-crt')!;
    const btnTouch = document.getElementById('btn-touch-toggle')!;
    const btnReset = document.getElementById('btn-reset')!;

    if (window.matchMedia('(pointer: coarse)').matches) {
      appEl.classList.add('show-touch');
      btnTouch.classList.add('active');
    }

    const lsSound = document.getElementById('ls-sound');
    const lsCrt = document.getElementById('ls-crt');
    const lsReset = document.getElementById('ls-reset');

    const refocusCanvas = (btn: HTMLElement | null) => {
      btn?.blur();
      this.canvas.focus();
    };

    const toggleSound = (btn: HTMLElement | null) => {
      this.audio.unlock();
      const next = !this.audio.isEnabled();
      this.audio.setEnabled(next);
      btnSound.classList.toggle('active', next);
      lsSound?.classList.toggle('active', next);
      if (next) this.audio.playSfx('beep');
      refocusCanvas(btn);
    };

    const toggleCrt = (btn: HTMLElement | null) => {
      const on = crtWrap.classList.toggle('crt-on');
      btnCrt.classList.toggle('active', on);
      lsCrt?.classList.toggle('active', on);
      this.audio.playSfx('click');
      refocusCanvas(btn);
    };

    const triggerReset = (btn: HTMLElement | null) => {
      this.audio.unlock();
      this.audio.playSfx('beep');
      this.roomClient.disconnect();
      this.state.roomCode = null;
      applyGameTheme('c64_hub');
      this.input?.setPadMode('stick', true);
      if (this.libraryScreen) {
        this.switchScene(this.libraryScreen);
      } else if (this.gameSelectScreen) {
        this.switchScene(this.gameSelectScreen);
      }
      refocusCanvas(btn);
    };

    btnSound.addEventListener('click', () => toggleSound(btnSound));
    lsSound?.addEventListener('click', () => toggleSound(lsSound));

    btnCrt.addEventListener('click', () => toggleCrt(btnCrt));
    lsCrt?.addEventListener('click', () => toggleCrt(lsCrt));

    btnTouch.addEventListener('click', () => {
      const on = appEl.classList.toggle('show-touch');
      btnTouch.classList.toggle('active', on);
      this.audio.playSfx('click');
      refocusCanvas(btnTouch);
    });

    btnReset.addEventListener('click', () => triggerReset(btnReset));
    lsReset?.addEventListener('click', () => triggerReset(lsReset));
  }

  private async boot(): Promise<void> {
    this.drawBootLoading('LOADING ORIGINAL C64 ROM ASSETS...');
    try {
      this.assets = await loadAllAssets();
      this.audio.setRomData(this.assets.rom);
      this.audio.setLibrarySids(this.assets.librarySids);
      this.menuFont = new BitmapFont(this.assets.images.fontMenu);
      this.trackFont = new BitmapFont(this.assets.images.fontTrack);
      this.state.summerRecords = this.assets.rom.worldRecords.map((r) => ({ ...r }));
      this.state.winterRecords = this.assets.rom.winterRecords.map((r) => ({ ...r }));

      this.input = new InputManager(this.canvas, () => this.audio.unlock());
      this.initScenes();
      this.switchScene(this.libraryScreen);

      this.lastFrameTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    } catch (err) {
      this.drawBootLoading(`ERROR: ${String(err)}`);
    }
  }

  private drawBootLoading(msg: string): void {
    this.ctx.fillStyle = '#706deb';
    this.ctx.fillRect(0, 0, 320, 200);
    this.ctx.fillStyle = '#2e2c9b';
    this.ctx.fillRect(10, 10, 300, 180);
    this.ctx.fillStyle = '#706deb';
    this.ctx.font = '8px monospace';
    this.ctx.fillText('**** COMMODORE 64 BASIC V2 ****', 36, 42);
    this.ctx.fillText('64K RAM SYSTEM  38911 BASIC BYTES FREE', 18, 56);
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillText(msg.slice(0, 38), 18, 92);
  }

  private launchActiveOpening(): void {
    this.switchScene(this.state.selectedGame === 'winter' ? this.winterOpeningScreen : this.summerOpeningScreen);
  }

  private initScenes(): void {
    const abortToMenu = () => {
      if (this.state.playMode === 'online_room') {
        // In Online Room mode, keep players locked into the synchronized room (top RESET button cleanly leaves)
        return;
      }
      this.switchScene(this.gameMenuScreen);
    };

    // ---- NEW MAIN C64 LIBRARY HUB + 15 NEW CLASSICS ----
    this.libraryGames.set('boulder_dash', new GameBoulderDash(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('bruce_lee', new GameBruceLee(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('bubble_bobble', new GameBubbleBobble(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('paranoid', new GameParanoid(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('wizball', new GameWizball(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('ik_plus', new GameIkPlus(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('impossible_mission', new GameImpossibleMission(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('turrican_2', new GameTurrican2(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('last_ninja_2', new GameLastNinja2(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('ghostbusters', new GameGhostbusters(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('california_games', new GameCaliforniaGames(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('archon', new GameArchon(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('elite', new GameElite(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('pirates', new GamePirates(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('defender_of_the_crown', new GameDefenderOfTheCrown(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('giana_sisters', new GameGianaSisters(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('maniac_mansion', new GameManiacMansion(this.assets, this.menuFont, this.audio));
    this.libraryGames.set('zak_mckracken', new GameZakMcKracken(this.assets, this.menuFont, this.audio));

    this.libraryScreen = new LibraryScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (gameId) => {
        if (gameId === 'olympic_games') {
          applyGameTheme('olympic_games');
          this.input.setPadMode('stick', true);
          this.switchScene(this.gameSelectScreen);
          return;
        }
        const meta = getLibraryGame(gameId);
        applyGameTheme(gameId);
        this.input.setPadMode(meta.defaultPad, true);
        this.arcadeHubScreen.configureGame(gameId);
        this.switchScene(this.arcadeHubScreen);
      }
    );

    this.arcadeHubScreen = new ArcadeHubScreen(
      this.menuFont,
      this.audio,
      this.console,
      this.roomClient,
      (gameId, _mode, players, playerIndex, isOnline) => {
        const scene = this.libraryGames.get(gameId);
        if (!scene) return;
        const meta = getLibraryGame(gameId);
        this.input.setPadMode(meta.defaultPad, true);
        scene.configure({
          playerName: players[playerIndex]?.name ?? 'PLAYER 1',
          playerIndex,
          totalPlayers: players.length,
          isMultiplayer: players.length > 1,
          isOnlineRoom: isOnline,
          onFinish: (res) => {
            const launchedNext = this.arcadeHubScreen.handleGameFinished(res);
            if (!launchedNext) {
              this.switchScene(this.arcadeHubScreen);
            }
          },
          onExit: () => {
            if (isOnline) return;
            this.arcadeHubScreen.returnToMode();
            this.switchScene(this.arcadeHubScreen);
          },
        });
        this.switchScene(scene);
      },
      () => {
        this.roomClient.disconnect();
        this.input.setPadMode('stick', true);
        this.switchScene(this.libraryScreen);
      }
    );

    // ---- UNCHANGED OLYMPIC GAMES (SUMMER & WINTER) ----
    this.gameSelectScreen = new GameSelectScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (game) => {
        this.state.selectedGame = game;
        this.switchScene(this.modeSelectScreen);
      },
      () => {
        this.roomClient.disconnect();
        this.input.setPadMode('stick', true);
        this.switchScene(this.libraryScreen);
      }
    );

    this.modeSelectScreen = new ModeSelectScreen(
      this.menuFont,
      this.audio,
      this.console,
      this.state,
      (mode) => {
        this.state.playMode = mode;
        if (mode === 'online_room') {
          this.switchScene(this.onlineRoomScreen);
        } else {
          this.roomClient.disconnect();
          this.state.roomCode = null;
          this.countrySetupScreen.configure(mode);
          this.switchScene(this.countrySetupScreen);
        }
      },
      () => this.switchScene(this.gameSelectScreen)
    );

    this.countrySetupScreen = new CountrySetupScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (contestants) => {
        this.state.contestants = contestants;
        this.launchActiveOpening();
      },
      () => this.switchScene(this.modeSelectScreen)
    );

    this.onlineRoomScreen = new OnlineRoomScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.state,
      this.roomClient,
      (snap) => this.startOnlineRoomMatch(snap),
      () => this.switchScene(this.modeSelectScreen)
    );

    this.summerOpeningScreen = new OpeningCeremonyScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      () => this.switchScene(this.gameMenuScreen)
    );

    this.winterOpeningScreen = new WinterOpeningScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      () => this.switchScene(this.gameMenuScreen)
    );

    this.gameMenuScreen = new SummerMenuScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.state,
      (events, practice) => this.startCompetition(events, practice),
      () => this.launchActiveOpening(),
      () => this.switchScene(this.modeSelectScreen)
    );

    this.standingsScreen = new StandingsScreen(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.state,
      () => this.handleAfterStandings()
    );

    // ---- ALL 8 SUMMER GAMES EVENTS ----
    this.eventDash = new EventDash100m(
      this.assets,
      this.menuFont,
      this.trackFont,
      this.audio,
      this.console,
      this.input,
      (res) => this.handleEventTurnComplete('dash_100m', res),
      abortToMenu
    );
    this.eventSkeet = new EventSkeetShooting(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('skeet_shooting', res),
      abortToMenu
    );
    this.eventPoleVault = new EventPoleVault(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('pole_vault', res),
      abortToMenu
    );
    this.eventDiving = new EventPlatformDiving(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('platform_diving', res),
      abortToMenu
    );
    this.eventRelay = new EventRelay4x400(
      this.assets,
      this.menuFont,
      this.trackFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('relay_4x400', res),
      abortToMenu
    );
    this.eventGymnastics = new EventGymnastics(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('gymnastics', res),
      abortToMenu
    );
    this.eventSwimming = new EventSwimming(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.input,
      (res) => {
        const curEv = this.state.eventQueue[this.state.currentEventIndex];
        this.handleEventTurnComplete(curEv === 'freestyle_relay' ? 'freestyle_relay' : 'freestyle_100m', res);
      },
      abortToMenu
    );

    // ---- ALL 7 WINTER GAMES EVENTS ----
    this.eventSkiJump = new EventSkiJump(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('ski_jump', res),
      abortToMenu
    );
    this.eventHotDog = new EventHotDog(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('hot_dog', res),
      abortToMenu
    );
    this.eventBiathlon = new EventBiathlon(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.input,
      (res) => this.handleEventTurnComplete('biathlon', res),
      abortToMenu
    );
    this.eventBobsled = new EventBobsled(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => this.handleEventTurnComplete('bobsled', res),
      abortToMenu
    );
    this.eventSpeedSkating = new EventSpeedSkating(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      this.input,
      (res) => this.handleEventTurnComplete('speed_skating', res),
      abortToMenu
    );
    this.eventSkating = new EventSkating(
      this.assets,
      this.menuFont,
      this.audio,
      this.console,
      (res) => {
        const curEv = this.state.eventQueue[this.state.currentEventIndex];
        this.handleEventTurnComplete(curEv === 'free_skating' ? 'free_skating' : 'figure_skating', res);
      },
      abortToMenu
    );
  }

  private syncContestantsFromSnapshot(snap: RoomSnapshot): void {
    this.state.contestants = snap.players.map((p) => ({
      id: p.id,
      name: p.name,
      countryId: p.countryId,
      gold: p.gold,
      silver: p.silver,
      bronze: p.bronze,
      peerId: p.peerId,
    }));
    const myIdx = this.state.contestants.findIndex((c) => c.peerId === this.roomClient.peerId);
    this.state.currentContestantIndex = myIdx >= 0 ? myIdx : 0;
  }

  private syncEventResultsFromSnapshot(snap: RoomSnapshot, eventIndex: number): void {
    const list = snap.eventResults[String(eventIndex)] ?? [];
    this.state.currentEventResults = list.map((r) => ({
      contestantId: r.contestantId,
      value: r.value,
      displayText: r.displayText,
      disqualified: r.disqualified,
      newWorldRecord: r.newWorldRecord,
    }));
  }

  private buildOnlineStandingsInfo(snap: RoomSnapshot | null) {
    const idx = snap ? snap.currentEventIndex : this.state.currentEventIndex;
    const activeIds = new Set((snap?.players ?? this.state.contestants).map((p) => p.id));
    const finishedCount = this.state.currentEventResults.filter((r) => activeIds.has(r.contestantId)).length;
    const totalCount = Math.max(1, snap?.players.length ?? this.state.contestants.length);
    const allFinished =
      snap?.phase === 'standings' || snap?.phase === 'podium' || finishedCount >= totalCount;

    return {
      isOnline: true,
      isHost: this.roomClient.isHost,
      hostName: this.roomClient.hostName,
      allFinished,
      hasNextEvent: idx + 1 < this.state.eventQueue.length,
    };
  }

  private startOnlineRoomMatch(snap: RoomSnapshot): void {
    this.state.playMode = 'online_room';
    this.state.selectedGame = snap.game === 'winter' ? 'winter' : 'summer';
    this.state.roomCode = snap.code;
    this.state.localPeerId = this.roomClient.peerId;
    this.state.eventQueue = [...snap.eventQueue] as AnyEventId[];
    this.state.currentEventIndex = snap.currentEventIndex;
    this.state.isPractice = false;
    this.syncContestantsFromSnapshot(snap);
    this.syncEventResultsFromSnapshot(snap, snap.currentEventIndex);

    this.roomClient.setListener({
      onStateChange: (nextSnap) => {
        this.syncContestantsFromSnapshot(nextSnap);
        this.syncEventResultsFromSnapshot(nextSnap, this.state.currentEventIndex);
        if (this.currentScene === this.eventPoleVault) {
          this.eventPoleVault.updateHostInfo(this.roomClient.isHost, this.roomClient.hostName);
        }
        if (this.currentScene === this.standingsScreen) {
          if (nextSnap.phase === 'podium') {
            this.standingsScreen.setupFinalPodium(this.buildOnlineStandingsInfo(nextSnap));
          } else {
            this.standingsScreen.rebuildEventRanking(false, this.buildOnlineStandingsInfo(nextSnap));
          }
        }
      },
      onMatchStarted: (nextSnap) => {
        this.startOnlineRoomMatch(nextSnap);
      },
      onEventConfigReady: (nextSnap) => {
        this.syncContestantsFromSnapshot(nextSnap);
        if (this.currentScene === this.eventPoleVault) {
          this.eventPoleVault.applyRoomStartHeight(nextSnap.eventConfig.poleVaultHeightIdx ?? 0);
        }
      },
      onScoreUpdate: (eventIndex, _eventId, _res, nextSnap) => {
        this.syncContestantsFromSnapshot(nextSnap);
        if (eventIndex !== this.state.currentEventIndex) return;
        this.syncEventResultsFromSnapshot(nextSnap, eventIndex);
        if (this.currentScene === this.standingsScreen) {
          this.standingsScreen.rebuildEventRanking(false, this.buildOnlineStandingsInfo(nextSnap));
        }
      },
      onRoundAdvanced: (nextSnap) => {
        this.syncContestantsFromSnapshot(nextSnap);
        this.state.currentEventIndex = nextSnap.currentEventIndex;
        if (nextSnap.phase === 'lobby') {
          this.onlineRoomScreen.enterExistingLobby(nextSnap);
          this.switchScene(this.onlineRoomScreen);
          return;
        }
        if (nextSnap.phase === 'podium') {
          this.standingsScreen.setupFinalPodium(this.buildOnlineStandingsInfo(nextSnap));
          this.switchScene(this.standingsScreen);
          return;
        }
        // Launch next event simultaneously for Host and all Guests!
        this.syncEventResultsFromSnapshot(nextSnap, nextSnap.currentEventIndex);
        this.launchCurrentTurn();
      },
    });

    this.launchCurrentTurn();
  }

  private startCompetition(events: AnyEventId[], practice: boolean): void {
    this.state.eventQueue = events;
    this.state.currentEventIndex = 0;
    this.state.currentContestantIndex = 0;
    this.state.currentEventResults = [];
    this.state.isPractice = practice;
    if (!practice) {
      for (const c of this.state.contestants) {
        c.gold = 0;
        c.silver = 0;
        c.bronze = 0;
      }
    }
    this.launchCurrentTurn();
  }

  private findRecord(eventId: AnyEventId) {
    return (
      this.state.summerRecords.find((r) => r.eventId === eventId) ??
      this.state.winterRecords.find((r) => r.eventId === eventId)
    );
  }

  private getWorldRecordNumber(eventId: AnyEventId, fallback: number): number {
    const wr = this.findRecord(eventId);
    if (!wr) return fallback;
    return parseRecordNumber(wr.scoreText, fallback);
  }

  private updateWorldRecordIfBroken(eventId: AnyEventId, res: EventResult, contestantName: string): void {
    if (!res.newWorldRecord || res.disqualified) return;
    const wr = this.findRecord(eventId);
    if (!wr) return;
    wr.holder = contestantName.slice(0, 10);
    wr.scoreText = formatRecordScore(eventId, res.value);
  }

  private launchCurrentTurn(): void {
    const eventId = this.state.eventQueue[this.state.currentEventIndex];
    const contestant = this.state.contestants[this.state.currentContestantIndex];
    if (!eventId || !contestant) {
      this.switchScene(this.gameMenuScreen);
      return;
    }

    switch (eventId) {
      // Summer Games (8/8)
      case 'dash_100m':
        this.eventDash.configure(contestant, this.getWorldRecordNumber('dash_100m', 10.47));
        this.switchScene(this.eventDash);
        break;
      case 'skeet_shooting':
        this.eventSkeet.configure(contestant, this.getWorldRecordNumber('skeet_shooting', 12));
        this.switchScene(this.eventSkeet);
        break;
      case 'pole_vault': {
        const isOnline = this.state.playMode === 'online_room';
        const snap = this.roomClient.snapshot;
        this.eventPoleVault.configure(contestant, this.getWorldRecordNumber('pole_vault', 4.5), {
          isOnline,
          isHost: this.roomClient.isHost,
          hostName: this.roomClient.hostName,
          lockedStartHeightIdx:
            isOnline && snap?.phase === 'playing' ? snap.eventConfig.poleVaultHeightIdx : undefined,
          onHostConfirmHeight: (heightIdx) => {
            this.roomClient.setEventConfig({ poleVaultHeightIdx: heightIdx });
          },
        });
        this.switchScene(this.eventPoleVault);
        break;
      }
      case 'platform_diving':
        this.eventDiving.configure(contestant, this.getWorldRecordNumber('platform_diving', 283.35));
        this.switchScene(this.eventDiving);
        break;
      case 'relay_4x400':
        this.eventRelay.configure(contestant, this.getWorldRecordNumber('relay_4x400', 191.8));
        this.switchScene(this.eventRelay);
        break;
      case 'gymnastics':
        this.eventGymnastics.configure(contestant, this.getWorldRecordNumber('gymnastics', 11.9));
        this.switchScene(this.eventGymnastics);
        break;
      case 'freestyle_100m':
        this.eventSwimming.configure(contestant, false, this.getWorldRecordNumber('freestyle_100m', 26.4));
        this.switchScene(this.eventSwimming);
        break;
      case 'freestyle_relay':
        this.eventSwimming.configure(contestant, true, this.getWorldRecordNumber('freestyle_relay', 108.6));
        this.switchScene(this.eventSwimming);
        break;
      // Winter Games (7/7)
      case 'ski_jump':
        this.eventSkiJump.configure(contestant, this.getWorldRecordNumber('ski_jump', 218.3));
        this.switchScene(this.eventSkiJump);
        break;
      case 'hot_dog':
        this.eventHotDog.configure(contestant, this.getWorldRecordNumber('hot_dog', 9.4));
        this.switchScene(this.eventHotDog);
        break;
      case 'biathlon':
        this.eventBiathlon.configure(contestant, this.getWorldRecordNumber('biathlon', 135.0));
        this.switchScene(this.eventBiathlon);
        break;
      case 'bobsled':
        this.eventBobsled.configure(contestant, this.getWorldRecordNumber('bobsled', 38.5));
        this.switchScene(this.eventBobsled);
        break;
      case 'speed_skating':
        this.eventSpeedSkating.configure(contestant, this.getWorldRecordNumber('speed_skating', 27.3));
        this.switchScene(this.eventSpeedSkating);
        break;
      case 'figure_skating':
        this.eventSkating.configure(contestant, false, this.getWorldRecordNumber('figure_skating', 5.6));
        this.switchScene(this.eventSkating);
        break;
      case 'free_skating':
        this.eventSkating.configure(contestant, true, this.getWorldRecordNumber('free_skating', 5.8));
        this.switchScene(this.eventSkating);
        break;
    }
  }

  private handleEventTurnComplete(eventId: AnyEventId, res: EventResult): void {
    const contestant = this.state.contestants[this.state.currentContestantIndex];
    if (!this.state.isPractice && contestant) {
      this.updateWorldRecordIfBroken(eventId, res, contestant.name);
    }

    if (this.state.playMode === 'online_room') {
      const idx = this.state.currentEventIndex;
      this.roomClient.submitScore(idx, eventId, res);
      const snap = this.roomClient.snapshot;
      if (snap) {
        this.syncContestantsFromSnapshot(snap);
        this.syncEventResultsFromSnapshot(snap, idx);
      }
      if (!this.state.currentEventResults.some((m) => m.contestantId === res.contestantId)) {
        this.state.currentEventResults.push(res);
      }
      this.standingsScreen.setupEventResults(eventId, false, this.buildOnlineStandingsInfo(snap));
      this.switchScene(this.standingsScreen);
      return;
    }

    // Singleplayer / Local Hot-Seat Turn-Based C64 Order!
    this.state.currentEventResults.push(res);
    this.state.currentContestantIndex++;
    if (this.state.currentContestantIndex < this.state.contestants.length) {
      this.launchCurrentTurn();
      return;
    }

    this.standingsScreen.setupEventResults(eventId, true);
    this.switchScene(this.standingsScreen);
  }

  private handleAfterStandings(): void {
    if (this.state.playMode === 'online_room') {
      // Host-only authoritative progression: server broadcasts round_advanced to EVERY player!
      this.roomClient.advanceRound();
      return;
    }

    if (this.state.currentEventIndex < this.state.eventQueue.length) {
      this.state.currentEventIndex++;
      if (this.state.currentEventIndex < this.state.eventQueue.length) {
        this.state.currentContestantIndex = 0;
        this.state.currentEventResults = [];
        this.launchCurrentTurn();
        return;
      }

      if (!this.state.isPractice && (this.state.eventQueue.length > 1 || this.state.contestants.length > 1)) {
        this.state.currentEventIndex = this.state.eventQueue.length + 1;
        this.standingsScreen.setupFinalPodium();
        this.switchScene(this.standingsScreen);
        return;
      }
    }

    this.switchScene(this.gameMenuScreen);
  }

  private switchScene(next: ScreenScene): void {
    this.currentScene?.exit?.();
    this.currentScene = next;
    this.currentScene.enter();
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.currentScene) {
      const inp = this.input.poll();
      this.currentScene.update(dt, inp);
      this.ctx.imageSmoothingEnabled = false;
      this.currentScene.render(this.ctx);
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

new C64App();
