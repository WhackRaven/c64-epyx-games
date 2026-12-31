import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { AnyEventId, AppState, Contestant, EventResult, InputState, ScreenScene } from '../types';

const EVENT_TITLES: Record<AnyEventId, string> = {
  // Summer Games (1984)
  pole_vault: 'POLE VAULT',
  platform_diving: 'PLATFORM DIVING',
  relay_4x400: '4X400M RELAY',
  dash_100m: '100M DASH',
  gymnastics: 'GYMNASTICS',
  freestyle_relay: 'FREESTYLE RELAY',
  freestyle_100m: '100M FREESTYLE',
  skeet_shooting: 'SKEET SHOOTING',
  // Winter Games (1985)
  hot_dog: 'HOT DOG AERIALS',
  biathlon: 'BIATHLON',
  figure_skating: 'FIGURE SKATING',
  ski_jump: 'SKI JUMP',
  speed_skating: 'SPEED SKATING',
  free_skating: 'FREE SKATING',
  bobsled: 'BOBSLED',
};

const LOWER_IS_BETTER = new Set<AnyEventId>([
  'dash_100m',
  'relay_4x400',
  'freestyle_100m',
  'freestyle_relay',
  'biathlon',
  'speed_skating',
  'bobsled',
]);

export interface OnlineStandingsInfo {
  isOnline: boolean;
  isHost: boolean;
  hostName: string;
  allFinished: boolean;
  hasNextEvent: boolean;
}

/**
 * Event Results & Final Olympic Medal Podium Screen for ALL 15 Summer & Winter Events.
 *
 * Online Live-Room Synchronization:
 * - Shows live Zwischenscores of finished players + animated "SPIELT..." for players still running!
 * - Strictly waits until ALL players in the room finish (nobody can skip ahead early!).
 * - Once everyone finishes, ONLY the Room Creator (Host) can start the next event / podium / lobby!
 */
export class StandingsScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private state: AppState;
  private onContinue: () => void;

  private mode: 'event_results' | 'final_podium' = 'event_results';
  private eventId: AnyEventId = 'dash_100m';
  private sortedResults: { contestant: Contestant; result: EventResult }[] = [];
  private pendingPlayers: Contestant[] = [];
  private rankedContestants: Contestant[] = [];
  private onlineInfo: OnlineStandingsInfo = {
    isOnline: false,
    isHost: true,
    hostName: 'HOST',
    allFinished: true,
    hasNextEvent: false,
  };
  private time = 0;
  private anthemPlayedForRound = false;
  private advanceRequested = false;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    state: AppState,
    onContinue: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.state = state;
    this.onContinue = onContinue;
  }

  public setupEventResults(eventId: AnyEventId, awardMedals = true, onlineInfo?: OnlineStandingsInfo): void {
    this.mode = 'event_results';
    this.eventId = eventId;
    this.anthemPlayedForRound = false;
    this.advanceRequested = false;
    this.onlineInfo = onlineInfo ?? {
      isOnline: false,
      isHost: true,
      hostName: 'HOST',
      allFinished: true,
      hasNextEvent: false,
    };
    this.rebuildEventRanking(awardMedals, this.onlineInfo);
  }

  /** Called both initially and whenever a remote room peer finishes or disconnects! */
  public rebuildEventRanking(awardMedals: boolean, onlineInfo?: OnlineStandingsInfo): void {
    if (onlineInfo) {
      this.onlineInfo = onlineInfo;
    }
    const lowerIsBetter = LOWER_IS_BETTER.has(this.eventId);

    this.sortedResults = this.state.currentEventResults
      .map((res) => ({
        contestant: this.state.contestants.find((c) => c.id === res.contestantId)!,
        result: res,
      }))
      .filter((x) => Boolean(x.contestant))
      .sort((a, b) => {
        if (a.result.disqualified && !b.result.disqualified) return 1;
        if (!a.result.disqualified && b.result.disqualified) return -1;
        return lowerIsBetter ? a.result.value - b.result.value : b.result.value - a.result.value;
      });

    const finishedIds = new Set(this.sortedResults.map((x) => x.contestant.id));
    this.pendingPlayers = this.state.contestants.filter((c) => !finishedIds.has(c.id));

    if (!this.onlineInfo.isOnline && awardMedals && !this.state.isPractice) {
      const valid = this.sortedResults.filter((x) => !x.result.disqualified);
      if (valid[0]) valid[0].contestant.gold++;
      if (valid[1]) valid[1].contestant.silver++;
      if (valid[2]) valid[2].contestant.bronze++;
    }

    // Play winner's anthem the moment ALL online players finish!
    if (
      this.mode === 'event_results' &&
      this.onlineInfo.isOnline &&
      this.onlineInfo.allFinished &&
      !this.anthemPlayedForRound &&
      this.sortedResults[0] &&
      !this.sortedResults[0].result.disqualified
    ) {
      this.anthemPlayedForRound = true;
      this.audio.playAnthem(this.sortedResults[0].contestant.countryId, 7);
    }
  }

  public setupFinalPodium(onlineInfo?: OnlineStandingsInfo): void {
    this.mode = 'final_podium';
    this.advanceRequested = false;
    this.onlineInfo = onlineInfo ?? {
      isOnline: false,
      isHost: true,
      hostName: 'HOST',
      allFinished: true,
      hasNextEvent: false,
    };
    this.rankedContestants = [...this.state.contestants].sort((a, b) => {
      const ptsA = a.gold * 5 + a.silver * 3 + a.bronze * 1;
      const ptsB = b.gold * 5 + b.silver * 3 + b.bronze * 1;
      if (ptsB !== ptsA) return ptsB - ptsA;
      if (b.gold !== a.gold) return b.gold - a.gold;
      return b.silver - a.silver;
    });
  }

  public enter(): void {
    this.time = 0;
    this.advanceRequested = false;
    if (this.state.selectedGame === 'winter') {
      this.console.showLoadWinterModule('01', 'AWARDS & PODIUM', '$1000-$3F00');
    } else {
      this.console.showLoadSummerModule('B', 'AWARDS & STANDINGS', '$0C00-$3F00');
    }
    if (this.mode === 'final_podium' && this.rankedContestants[0]) {
      this.audio.playAnthem(this.rankedContestants[0].countryId);
    } else if (
      this.mode === 'event_results' &&
      this.onlineInfo.allFinished &&
      this.sortedResults[0] &&
      !this.sortedResults[0].result.disqualified
    ) {
      this.anthemPlayedForRound = true;
      this.audio.playAnthem(this.sortedResults[0].contestant.countryId, 7);
    }
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    if (this.time <= 0.45 || this.advanceRequested) return;

    if (this.onlineInfo.isOnline) {
      // STRICT ONLINE ROOM RULE:
      // 1) Whole room MUST wait until ALL players finished.
      // 2) ONLY the Room Creator (Host) can advance to the next game / podium / lobby!
      if (!this.onlineInfo.allFinished || !this.onlineInfo.isHost) {
        return;
      }
      if (input.firePressed || input.pointerTap) {
        this.advanceRequested = true;
        this.audio.playSfx('beep');
        this.onContinue();
      }
      return;
    }

    if (input.firePressed || input.backPressed || input.pointerTap) {
      this.audio.playSfx('beep');
      this.onContinue();
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(6, 6, 308, 188);
    ctx.strokeStyle = '#edf171';
    ctx.lineWidth = 2;
    ctx.strokeRect(9, 9, 302, 182);

    if (this.mode === 'event_results') {
      this.renderEventResults(ctx);
    } else {
      this.renderFinalPodium(ctx);
    }
  }

  private renderEventResults(ctx: CanvasRenderingContext2D): void {
    const evNum = this.state.currentEventIndex + 1;
    const evTot = Math.max(1, this.state.eventQueue.length);
    const header =
      this.onlineInfo.isOnline && evTot > 1
        ? `${EVENT_TITLES[this.eventId]} (${evNum}/${evTot})`
        : `${EVENT_TITLES[this.eventId]} RESULTS`;

    this.font.draw(ctx, header, 160, 15, '#edf171', 1, 'center');
    this.font.draw(
      ctx,
      this.onlineInfo.isOnline ? 'PLZ SPIELER     SCORE   G/S/B' : 'PLZ  SPIELER        SCORE',
      16,
      30,
      '#75cec8',
      1,
      'left'
    );
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(14, 40, 292, 1);

    const medalLabels = ['1ST', '2ND', '3RD'];
    const medalColors = ['#edf171', '#b2b2b2', '#8e5029'];
    const dots = '.'.repeat((Math.floor(this.time * 2.2) % 3) + 1);

    let rowIdx = 0;
    const maxRows = 7;

    // 1) Finished players (sorted live!)
    for (let i = 0; i < this.sortedResults.length && rowIdx < maxRows; i++, rowIdx++) {
      const { contestant, result } = this.sortedResults[i];
      const country = this.assets.rom.countries[contestant.countryId];
      const y = 45 + rowIdx * 15;

      const label = result.disqualified ? 'DSQ' : medalLabels[i] ?? `${i + 1}TH`;
      const color = result.disqualified ? '#c46c71' : medalColors[i] ?? '#ffffff';
      this.font.draw(ctx, label, 16, y + 2, color, 1, 'left');

      ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 44, y + 1, 18, 9);

      if (this.onlineInfo.isOnline) {
        this.font.draw(ctx, contestant.name.slice(0, 8), 66, y + 2, '#ffffff', 1, 'left');
        this.font.draw(ctx, result.displayText, 224, y + 2, color, 1, 'right');
        this.font.draw(
          ctx,
          `${contestant.gold}/${contestant.silver}/${contestant.bronze}`,
          304,
          y + 2,
          '#75cec8',
          1,
          'right'
        );
      } else {
        this.font.draw(ctx, contestant.name, 68, y + 2, '#ffffff', 1, 'left');
        this.font.draw(ctx, result.displayText, 304, y + 2, color, 1, 'right');
        if (result.newWorldRecord) {
          this.font.draw(ctx, 'WR!', 218, y + 2, '#a9ff9f', 1, 'left');
        }
      }
    }

    // 2) Online players still running this event!
    if (this.onlineInfo.isOnline) {
      for (let j = 0; j < this.pendingPlayers.length && rowIdx < maxRows; j++, rowIdx++) {
        const c = this.pendingPlayers[j];
        const country = this.assets.rom.countries[c.countryId];
        const y = 45 + rowIdx * 15;
        this.font.draw(ctx, '---', 16, y + 2, '#7b7b7b', 1, 'left');
        ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 44, y + 1, 18, 9);
        this.font.draw(ctx, c.name.slice(0, 8), 66, y + 2, '#b2b2b2', 1, 'left');
        this.font.draw(ctx, `SPIELT${dots}`, 224, y + 2, '#edf171', 1, 'right');
        this.font.draw(ctx, `${c.gold}/${c.silver}/${c.bronze}`, 304, y + 2, '#7b7b7b', 1, 'right');
      }
    }

    // Bottom status & controls banner
    if (this.onlineInfo.isOnline) {
      if (!this.onlineInfo.allFinished) {
        ctx.fillStyle = '#1b1963';
        ctx.fillRect(18, 155, 284, 30);
        this.font.draw(
          ctx,
          `WARTE AUF ALLE (${this.sortedResults.length}/${this.state.contestants.length})${dots}`,
          160,
          160,
          '#edf171',
          1,
          'center'
        );
        this.font.draw(ctx, 'NAECHSTES GAME ERST WENN ALLE FERTIG', 160, 173, '#75cec8', 1, 'center');
      } else if (this.onlineInfo.isHost) {
        ctx.fillStyle = '#56ac4d';
        ctx.fillRect(24, 158, 272, 24);
        const btnLabel = this.advanceRequested
          ? 'STARTE FUER ALLE...'
          : this.onlineInfo.hasNextEvent
            ? 'HOST: FIRE = NAECHSTES GAME!'
            : 'HOST: FIRE = SIEGERPODEST!';
        this.font.draw(ctx, btnLabel, 160, 166, '#edf171', 1, 'center');
      } else {
        ctx.fillStyle = '#1b1963';
        ctx.fillRect(18, 155, 284, 30);
        this.font.draw(ctx, 'ALLE SPIELER FERTIG!', 160, 160, '#a9ff9f', 1, 'center');
        this.font.draw(
          ctx,
          `WARTE AUF HOST (${this.onlineInfo.hostName})${dots}`,
          160,
          173,
          '#edf171',
          1,
          'center'
        );
      }
      return;
    }

    const hasWR = this.sortedResults.some((x) => x.result.newWorldRecord);
    if (hasWR) {
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(54, 156, 212, 14);
      this.font.draw(ctx, 'NEW WORLD RECORD!', 160, 159, '#edf171', 1, 'center');
    }

    this.font.draw(ctx, 'PUSH FIRE / KLICK TO CONTINUE', 160, 178, '#75cec8', 1, 'center');
  }

  private renderFinalPodium(ctx: CanvasRenderingContext2D): void {
    this.font.draw(ctx, 'FINAL STANDINGS & PODIUM', 160, 14, '#edf171', 1, 'center');

    const p1 = this.rankedContestants[0];
    const p2 = this.rankedContestants[1];
    const p3 = this.rankedContestants[2];

    const drawPodiumSlot = (c: Contestant | undefined, place: string, bx: number, by: number, bh: number, col: string) => {
      if (!c) return;
      const country = this.assets.rom.countries[c.countryId];
      ctx.fillStyle = '#000000';
      ctx.fillRect(bx + 9, by - 36, 54, 29);
      ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, bx + 11, by - 34, 50, 25);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, 72, bh);
      ctx.fillStyle = '#141347';
      ctx.fillRect(bx + 2, by + 2, 68, bh - 4);
      this.font.draw(ctx, place, bx + 36, by + 5, col, 1, 'center');
      this.font.draw(ctx, c.name.slice(0, 8), bx + 36, by + 16, '#ffffff', 1, 'center');
      this.font.draw(ctx, `G${c.gold} S${c.silver} B${c.bronze}`, bx + 36, by + 26, '#75cec8', 1, 'center');
    };

    if (this.rankedContestants.length === 2) {
      drawPodiumSlot(p1, '1. PLATZ', 68, 72, 46, '#edf171');
      drawPodiumSlot(p2, '2. PLATZ', 180, 84, 34, '#b2b2b2');
    } else {
      drawPodiumSlot(p2, '2ND', 34, 80, 38, '#b2b2b2');
      drawPodiumSlot(p1, '1ST', 124, 66, 52, '#edf171');
      drawPodiumSlot(p3, '3RD', 214, 88, 30, '#8e5029');
    }

    this.font.draw(ctx, 'COMPETITOR       G  S  B  PTS', 18, 126, '#75cec8', 1, 'left');
    for (let i = 0; i < Math.min(4, this.rankedContestants.length); i++) {
      const c = this.rankedContestants[i];
      const pts = c.gold * 5 + c.silver * 3 + c.bronze;
      const y = 138 + i * 10;
      this.font.draw(ctx, `${i + 1}.${c.name.slice(0, 10)}`, 18, y, i === 0 ? '#edf171' : '#ffffff', 1, 'left');
      this.font.draw(ctx, `${c.gold}  ${c.silver}  ${c.bronze}   ${pts}`, 154, y, '#ffffff', 1, 'left');
    }

    if (this.onlineInfo.isOnline) {
      if (this.onlineInfo.isHost) {
        this.font.draw(ctx, 'HOST: FIRE = ZURUECK ZUR LOBBY', 160, 180, '#a9ff9f', 1, 'center');
      } else {
        const dots = '.'.repeat((Math.floor(this.time * 2) % 3) + 1);
        this.font.draw(ctx, `WARTE AUF HOST (${this.onlineInfo.hostName})${dots}`, 160, 180, '#edf171', 1, 'center');
      }
    } else {
      this.font.draw(ctx, 'FIRE / KLICK = HAUPTMENUE', 160, 180, '#a9ff9f', 1, 'center');
    }
  }
}
