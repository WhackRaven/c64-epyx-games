import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { AnyEventId, AppState, InputState, ScreenScene, SummerEventId, WinterEventId } from '../types';

const ALL_SUMMER_EVENTS: { id: SummerEventId; label: string; module: string }[] = [
  { id: 'pole_vault', label: '1) POLE VAULT', module: 'C' },
  { id: 'platform_diving', label: '2) PLATFORM DIVING', module: 'D' },
  { id: 'relay_4x400', label: '3) 4X400M RELAY', module: 'E' },
  { id: 'dash_100m', label: '4) 100M DASH', module: 'E' },
  { id: 'gymnastics', label: '5) GYMNASTICS', module: 'F' },
  { id: 'freestyle_relay', label: '6) FREESTYLE RELAY', module: 'G' },
  { id: 'freestyle_100m', label: '7) 100M FREESTYLE', module: 'G' },
  { id: 'skeet_shooting', label: '8) SKEET SHOOTING', module: 'H' },
];

const ALL_WINTER_EVENTS: { id: WinterEventId; label: string; module: string }[] = [
  { id: 'hot_dog', label: '1) HOT DOG AERIALS', module: '02' },
  { id: 'biathlon', label: '2) BIATHLON', module: '03' },
  { id: 'figure_skating', label: '3) FIGURE SKATING', module: '04' },
  { id: 'ski_jump', label: '4) SKI JUMP', module: '05' },
  { id: 'speed_skating', label: '5) SPEED SKATING', module: '06' },
  { id: 'free_skating', label: '6) FREE SKATING', module: '04' },
  { id: 'bobsled', label: '7) BOBSLED', module: '07' },
];

/**
 * Unified Faithful Epyx Main Menu for BOTH Summer Games (8/8 events, SUMMER1B.D64)
 * AND Winter Games (7/7 events, WINTGAM0.D64), including Event Selection and World Records!
 */
export class SummerMenuScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private state: AppState;
  private onStartEvents: (events: AnyEventId[], practice: boolean) => void;
  private onOpeningCeremony: () => void;
  private onChangeSetup: () => void;

  private subView: 'main' | 'pick_event' | 'world_records' = 'main';
  private practiceMode = false;
  private cursor = 0;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    state: AppState,
    onStartEvents: (events: AnyEventId[], practice: boolean) => void,
    onOpeningCeremony: () => void,
    onChangeSetup: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.state = state;
    this.onStartEvents = onStartEvents;
    this.onOpeningCeremony = onOpeningCeremony;
    this.onChangeSetup = onChangeSetup;
  }

  private get isWinter(): boolean {
    return this.state.selectedGame === 'winter';
  }

  private get activeEvents(): { id: AnyEventId; label: string; module: string }[] {
    return this.isWinter ? ALL_WINTER_EVENTS : ALL_SUMMER_EVENTS;
  }

  private get mainItems(): string[] {
    const count = this.activeEvents.length;
    return [
      `1) COMPETE IN ALL ${count} EVENTS`,
      '2) COMPETE IN ONE EVENT',
      '3) PRACTICE ONE EVENT',
      '4) SEE WORLD RECORDS',
      '5) OPENING CEREMONIES',
      '6) CHANGE PLAYERS / MODE',
    ];
  }

  public enter(): void {
    this.subView = 'main';
    this.cursor = 0;
    this.audio.stopMusic();
    if (this.isWinter) {
      this.console.showLoadWinterModule('01', 'WINTER GAMES MENU', '$1000-$3F00');
    } else {
      this.console.showLoadSummerModule('B', 'SUMMER GAMES MENU', '$0C00-$3F00');
    }
  }

  public update(_dt: number, input: InputState): void {
    if (this.subView === 'world_records') {
      if (input.firePressed || input.backPressed || input.pointerTap) {
        this.audio.playSfx('click');
        this.subView = 'main';
      }
      return;
    }

    if (this.subView === 'pick_event') {
      const list = this.activeEvents;
      if (input.backPressed) {
        this.audio.playSfx('click');
        this.subView = 'main';
        this.cursor = 0;
        return;
      }
      if (input.upPressed) {
        this.cursor = (this.cursor + list.length - 1) % list.length;
        this.audio.playSfx('click');
      } else if (input.downPressed) {
        this.cursor = (this.cursor + 1) % list.length;
        this.audio.playSfx('click');
      }
      if (input.digitPressed && input.digitPressed >= 1 && input.digitPressed <= list.length) {
        this.cursor = input.digitPressed - 1;
        this.launchPickedEvent();
        return;
      }
      if (input.pointerTap) {
        const { y } = input.pointerTap;
        const stepY = this.isWinter ? 19 : 17;
        for (let i = 0; i < list.length; i++) {
          const ey = 38 + i * stepY;
          if (y >= ey && y <= ey + stepY - 2) {
            this.cursor = i;
            this.launchPickedEvent();
            return;
          }
        }
        if (y >= 174) {
          this.audio.playSfx('click');
          this.subView = 'main';
          this.cursor = 0;
        }
        return;
      }
      if (input.firePressed) {
        this.launchPickedEvent();
      }
      return;
    }

    // Main Menu
    const items = this.mainItems;
    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onChangeSetup();
      return;
    }
    if (input.upPressed) {
      this.cursor = (this.cursor + items.length - 1) % items.length;
      this.audio.playSfx('click');
    } else if (input.downPressed) {
      this.cursor = (this.cursor + 1) % items.length;
      this.audio.playSfx('click');
    }
    if (input.digitPressed && input.digitPressed >= 1 && input.digitPressed <= 6) {
      this.cursor = input.digitPressed - 1;
      this.confirmMain();
      return;
    }
    if (input.pointerTap) {
      const { y } = input.pointerTap;
      for (let i = 0; i < items.length; i++) {
        const my = 56 + i * 19;
        if (y >= my && y <= my + 16) {
          this.cursor = i;
          this.confirmMain();
          return;
        }
      }
    }
    if (input.firePressed) {
      this.confirmMain();
    }
  }

  private confirmMain(): void {
    this.audio.playSfx('beep');
    switch (this.cursor) {
      case 0: // Compete in ALL events!
        this.onStartEvents(
          this.activeEvents.map((e) => e.id),
          false
        );
        break;
      case 1: // Compete in one event
        this.practiceMode = false;
        this.subView = 'pick_event';
        this.cursor = 0;
        break;
      case 2: // Practice one event
        this.practiceMode = true;
        this.subView = 'pick_event';
        this.cursor = 0;
        break;
      case 3: // World Records
        this.subView = 'world_records';
        if (this.isWinter) {
          this.console.showLoadWinterModule('HI!', 'WINTER GAMES-HI! RECORDS', '$0C00-$0D00');
        } else {
          this.console.showLoadSummerModule('DEFAULT', 'WORLD RECORDS ($0B00)', '$0B00-$0BA0');
        }
        break;
      case 4: // Opening Ceremonies
        this.onOpeningCeremony();
        break;
      case 5: // Change Players / Mode
        this.onChangeSetup();
        break;
    }
  }

  private launchPickedEvent(): void {
    const ev = this.activeEvents[this.cursor];
    if (!ev) return;
    this.audio.playSfx('beep');
    this.onStartEvents([ev.id], this.practiceMode);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(6, 6, 308, 188);
    ctx.strokeStyle = this.isWinter ? '#ffffff' : '#706deb';
    ctx.lineWidth = 2;
    ctx.strokeRect(9, 9, 302, 182);

    if (this.subView === 'world_records') {
      this.renderWorldRecords(ctx);
      return;
    }

    if (this.subView === 'pick_event') {
      this.renderEventPicker(ctx);
      return;
    }

    // Header
    this.font.draw(ctx, this.isWinter ? 'WINTER GAMES' : 'SUMMER GAMES', 160, 16, '#edf171', 1, 'center');
    this.font.draw(
      ctx,
      this.isWinter ? 'COPYRIGHT (C) 1985 EPYX' : 'COPYRIGHT (C) 1984 EPYX',
      160,
      27,
      '#75cec8',
      1,
      'center'
    );

    // Active Contestants Strip (with real flag or Room Code!)
    const pCount = this.state.contestants.length;
    ctx.fillStyle = '#1b1963';
    ctx.fillRect(14, 39, 292, 13);
    if (this.state.roomCode) {
      this.font.draw(
        ctx,
        `LIVE RAUM ${this.state.roomCode} - ${pCount} SPIELER`,
        160,
        42,
        '#a9ff9f',
        1,
        'center'
      );
    } else if (pCount === 1) {
      const p = this.state.contestants[0];
      const c = this.assets.rom.countries[p.countryId];
      ctx.drawImage(this.assets.images.flags, c.flagCol * 80, c.flagRow * 40, 80, 40, 18, 41, 18, 9);
      this.font.draw(ctx, `${p.name} (${c.code}) - SINGLEPLAYER`, 42, 42, '#ffffff', 1, 'left');
    } else {
      this.font.draw(ctx, `MULTIPLAYER: ${pCount} SPIELER BEREIT`, 160, 42, '#a9ff9f', 1, 'center');
    }

    // Menu Items
    const items = this.mainItems;
    for (let i = 0; i < items.length; i++) {
      const y = 57 + i * 19;
      const active = i === this.cursor;
      if (active) {
        ctx.fillStyle = '#706deb';
        ctx.fillRect(16, y - 2, 288, 15);
      }
      this.font.draw(ctx, (active ? '>' : ' ') + items[i], 20, y + 1, active ? '#edf171' : '#ffffff', 1, 'left');
    }

    this.font.draw(
      ctx,
      this.isWinter ? 'ALLE 7 WINTER EVENTS SPIELBAR!' : 'ALLE 8 SUMMER EVENTS SPIELBAR!',
      160,
      176,
      '#a9ff9f',
      1,
      'center'
    );
  }

  private renderEventPicker(ctx: CanvasRenderingContext2D): void {
    const list = this.activeEvents;
    const stepY = this.isWinter ? 19 : 17;

    this.font.draw(
      ctx,
      this.practiceMode ? 'PRACTICE WHICH EVENT?' : 'COMPETE IN WHICH EVENT?',
      160,
      16,
      '#edf171',
      1,
      'center'
    );

    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      const y = 38 + i * stepY;
      const active = i === this.cursor;
      if (active) {
        ctx.fillStyle = '#706deb';
        ctx.fillRect(14, y - 2, 292, 14);
      }
      this.font.draw(ctx, (active ? '>' : ' ') + ev.label, 18, y + 1, active ? '#edf171' : '#ffffff', 1, 'left');
      this.font.draw(ctx, `[${ev.module}]`, 300, y + 1, active ? '#a9ff9f' : '#75cec8', 1, 'right');
    }

    this.font.draw(ctx, 'FIRE = START   ESC = ZURUECK', 160, 177, '#75cec8', 1, 'center');
  }

  private renderWorldRecords(ctx: CanvasRenderingContext2D): void {
    const records = this.isWinter ? this.state.winterRecords : this.state.summerRecords;
    this.font.draw(
      ctx,
      this.isWinter ? 'WORLD RECORDS (WINTGAM0.D64)' : 'WORLD RECORDS (SUMMER1B.D64)',
      160,
      16,
      '#edf171',
      1,
      'center'
    );
    this.font.draw(ctx, 'EVENT            HOLDER   SCORE', 16, 32, '#75cec8', 1, 'left');
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(16, 42, 288, 1);

    for (let i = 0; i < records.length; i++) {
      const wr = records[i];
      const y = 48 + i * 16;
      this.font.draw(ctx, wr.eventName.slice(0, 15), 16, y, '#ffffff', 1, 'left');
      this.font.draw(ctx, wr.holder.slice(0, 8), 152, y, '#a9ff9f', 1, 'left');
      this.font.draw(ctx, wr.scoreText, 304, y, '#edf171', 1, 'right');
    }

    this.font.draw(ctx, 'PUSH FIRE / KLICK TO RETURN', 160, 177, '#75cec8', 1, 'center');
  }
}
