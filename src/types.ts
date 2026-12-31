export type GameId = 'summer' | 'winter';
export type PlayMode = 'single' | 'local_multi' | 'online_room';

export type LibraryGameId =
  | 'olympic_games'
  | 'california_games'
  | 'boulder_dash'
  | 'bruce_lee'
  | 'bubble_bobble'
  | 'ik_plus'
  | 'archon'
  | 'wizball'
  | 'ghostbusters'
  | 'impossible_mission'
  | 'paranoid'
  | 'turrican_2'
  | 'last_ninja_2'
  | 'elite'
  | 'pirates'
  | 'defender_of_the_crown'
  | 'giana_sisters'
  | 'maniac_mansion'
  | 'zak_mckracken';

export type SummerEventId =
  | 'pole_vault'
  | 'platform_diving'
  | 'relay_4x400'
  | 'dash_100m'
  | 'gymnastics'
  | 'freestyle_relay'
  | 'freestyle_100m'
  | 'skeet_shooting';

export type WinterEventId =
  | 'hot_dog'
  | 'biathlon'
  | 'figure_skating'
  | 'ski_jump'
  | 'speed_skating'
  | 'free_skating'
  | 'bobsled';

export type AnyEventId = SummerEventId | WinterEventId;

export interface CountryInfo {
  id: number;
  name: string;
  code: string;
  flagCol: number;
  flagRow: number;
  anthemSong: number;
}

export interface WorldRecord {
  eventId: AnyEventId;
  eventName: string;
  holder: string;
  scoreText: string;
}

export interface SidNoteStep {
  f: [number, number, number];
  d: number; // 60Hz NTSC frames
}

export interface SidSong {
  waveforms: [string, string, string];
  adsr: {
    attack: number;
    decay: number;
    sustain: number;
    release: number;
  };
  steps: SidNoteStep[];
}

export interface RawSidTrack {
  fps: number;
  frames: number;
  /** [frame, voice(0-2), freqHz, wave(1=tri,2=saw,3=pulse,4=noise), gate(0|1)] */
  ev: [number, number, number, number, number][];
}

export interface SkeetSfxEntry {
  hz: number;
  frames: number;
}

export interface RomData {
  c64Palette: string[];
  countries: CountryInfo[];
  worldRecords: WorldRecord[];
  winterRecords: WorldRecord[];
  openingSongs: SidSong[];
  winterOpeningSongs: SidSong[];
  anthems: Record<string, SidSong>;
  skeet: {
    stationX: number[];
    stationY: number[];
    shotSequence: number[];
    sfx: {
      shotgun: SkeetSfxEntry[];
      readyFanfare: SkeetSfxEntry[];
      roundOver: SkeetSfxEntry[];
    };
  };
  poleVault: {
    heights: number[];
    grips: string[];
  };
}

export interface Contestant {
  id: number;
  name: string;
  countryId: number;
  gold: number;
  silver: number;
  bronze: number;
  peerId?: string;
}

export interface EventResult {
  contestantId: number;
  value: number;
  displayText: string;
  disqualified?: boolean;
  newWorldRecord?: boolean;
}

export interface AppState {
  selectedGame: GameId;
  playMode: PlayMode;
  contestants: Contestant[];
  eventQueue: AnyEventId[];
  currentEventIndex: number;
  currentContestantIndex: number;
  currentEventResults: EventResult[];
  summerRecords: WorldRecord[];
  winterRecords: WorldRecord[];
  isPractice: boolean;
  roomCode: string | null;
  localPeerId: string | null;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
  back: boolean;
  upPressed: boolean;
  downPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  firePressed: boolean;
  backPressed: boolean;
  digitPressed: number | null;
  pointerTap: { x: number; y: number } | null;
}

export interface ScreenScene {
  enter(): void;
  exit?(): void;
  update(dt: number, input: InputState): void;
  render(ctx: CanvasRenderingContext2D): void;
}

/** Shared interface for all 15 new classic C64 games in the Library */
export interface LibraryGameResult {
  score: number;
  displayText: string;
  won?: boolean;
}

export interface LibraryGameConfig {
  playerName: string;
  playerIndex: number;
  totalPlayers: number;
  isMultiplayer: boolean;
  isOnlineRoom: boolean;
  opponentName?: string;
  onFinish: (result: LibraryGameResult) => void;
  onExit: () => void;
}

export interface LibraryGameScene extends ScreenScene {
  configure(cfg: LibraryGameConfig): void;
}
