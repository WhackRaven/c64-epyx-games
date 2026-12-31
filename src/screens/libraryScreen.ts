import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import { applyGameTheme, LIBRARY_GAMES, type LibraryGameMeta } from '../library/catalog';
import type { InputState, LibraryGameId, ScreenScene } from '../types';

/**
 * NEW Main Commodore 64 Start Screen (placed cleanly BEFORE the unchanged Olympic Games screen).
 * Pure authentic Commodore 64 BASIC V2 aesthetic (#2e2c9b blue + #706deb border).
 * Lists OLYMPIC GAMES (Summer & Winter) at Slot #1 plus all 15 new ROM classics across 2 crisp pages!
 */
export class LibraryScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onSelectGame: (gameId: LibraryGameId) => void;

  private selected = 0; // 0..15 across LIBRARY_GAMES
  private time = 0;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onSelectGame: (gameId: LibraryGameId) => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onSelectGame = onSelectGame;
  }

  public enter(): void {
    this.time = 0;
    this.audio.stopMusic();
    applyGameTheme('c64_hub');
    this.console.showLibraryBoot();
  }

  private get totalPages(): number {
    return Math.ceil(LIBRARY_GAMES.length / 8);
  }

  private get page(): number {
    return Math.floor(this.selected / 8);
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    const total = LIBRARY_GAMES.length;
    const pages = this.totalPages;
    const pageStart = this.page * 8;
    const pageCount = Math.min(8, total - pageStart);
    const localIdx = this.selected - pageStart;
    const col = localIdx % 2;
    const row = Math.floor(localIdx / 2);

    if (input.leftPressed) {
      if (col === 1) {
        this.selected--;
      } else {
        const nextPage = (this.page + pages - 1) % pages;
        this.selected = Math.min(total - 1, nextPage * 8 + row * 2 + 1);
      }
      this.audio.playSfx('click');
    } else if (input.rightPressed) {
      if (col === 0 && this.selected + 1 < total) {
        this.selected++;
      } else {
        const nextPage = (this.page + 1) % pages;
        this.selected = Math.min(total - 1, nextPage * 8 + row * 2);
      }
      this.audio.playSfx('click');
    } else if (input.upPressed) {
      const rowsOnPage = Math.ceil(pageCount / 2);
      const nextRow = (row + rowsOnPage - 1) % rowsOnPage;
      this.selected = Math.min(total - 1, pageStart + nextRow * 2 + col);
      this.audio.playSfx('click');
    } else if (input.downPressed) {
      const rowsOnPage = Math.ceil(pageCount / 2);
      const nextRow = (row + 1) % rowsOnPage;
      this.selected = Math.min(total - 1, pageStart + nextRow * 2 + col);
      this.audio.playSfx('click');
    }

    if (input.digitPressed && input.digitPressed >= 1 && input.digitPressed <= 8) {
      const idx = pageStart + input.digitPressed - 1;
      if (idx < total) {
        this.selected = idx;
        this.confirm();
        return;
      }
    }

    if (input.pointerTap) {
      const { x, y } = input.pointerTap;
      // 3-tab Page Switcher Bar at bottom (y >= 172)
      if (y >= 172) {
        const nextPage = x < 109 ? 0 : x < 211 ? 1 : Math.min(pages - 1, 2);
        this.selected = Math.min(total - 1, nextPage * 8);
        this.audio.playSfx('click');
        return;
      }
      // 2x4 grid of game cards (y=35..170)
      if (y >= 34 && y <= 170 && x >= 10 && x <= 310) {
        const tc = x < 160 ? 0 : 1;
        const tr = Math.min(3, Math.max(0, Math.floor((y - 35) / 34)));
        const idx = pageStart + tr * 2 + tc;
        if (idx < total) {
          this.selected = idx;
          this.confirm();
          return;
        }
      }
    }

    if (input.firePressed) {
      this.confirm();
    }
  }

  private confirm(): void {
    const meta = LIBRARY_GAMES[this.selected];
    if (!meta) return;
    this.audio.playSfx('beep');
    this.onSelectGame(meta.id);
  }

  private drawMiniThumb(ctx: CanvasRenderingContext2D, meta: LibraryGameMeta, x: number, y: number): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, 28, 22);
    const img = this.assets.images;

    // 1) Genuine ROM Cover Paintings & Full-Screen Bitmaps!
    if (meta.id === 'olympic_games') {
      const pic = Math.floor(this.time / 2) % 2 === 0 ? img.openingBg : img.winterOpeningBg;
      ctx.drawImage(pic, 0, 0, 320, 200, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'boulder_dash') {
      ctx.drawImage(img.libBoulderDashTitle, 0, 0, 320, 200, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'impossible_mission') {
      ctx.drawImage(img.romImpMisCover, 0, 0, 320, 200, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'bruce_lee') {
      ctx.drawImage(img.libBruceLeeBg, 0, 0, 320, 200, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'giana_sisters') {
      ctx.drawImage(img.romGianaCover, 0, 0, 320, 200, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'california_games') {
      ctx.drawImage(img.romCaliSurfWave, 0, 0, 320, 128, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'paranoid') {
      ctx.drawImage(img.libParanoidBg, 0, 0, 320, 120, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'last_ninja_2') {
      ctx.drawImage(img.libLastNinja2Hud, 200, 100, 120, 100, x + 1, y + 1, 26, 20);
      return;
    }
    if (meta.id === 'ghostbusters') {
      ctx.drawImage(img.romGhostbustersStrip, 7 * 24, 0, 24, 21, x + 2, y + 1, 24, 20);
      return;
    }

    // 2) Authentic C64 Sprite Icons for all remaining Classics & Legends!
    ctx.fillStyle = '#0e0c29';
    ctx.fillRect(x + 1, y + 1, 26, 20);
    if (meta.id === 'bubble_bobble') {
      ctx.drawImage(img.romBubbleBobbleAtlas, 0, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'ik_plus') {
      ctx.drawImage(img.romIkPlusAtlas, 16, 0, 16, 18, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'archon') {
      ctx.drawImage(img.romArchonAtlas, 0, 0, 16, 16, x + 1, y + 3, 13, 16);
      ctx.drawImage(img.romArchonAtlas, 80, 0, 16, 16, x + 14, y + 3, 13, 16);
      return;
    }
    if (meta.id === 'wizball') {
      ctx.drawImage(img.romWizballAtlas, 0, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'turrican_2') {
      ctx.drawImage(img.romTurrican2Atlas, 0, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'pirates') {
      ctx.fillStyle = '#1b4978';
      ctx.fillRect(x + 1, y + 1, 26, 20);
      ctx.drawImage(img.romPiratesAtlas, 0, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'defender_of_the_crown') {
      ctx.drawImage(img.romDotcAtlas, 16, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'maniac_mansion') {
      ctx.drawImage(img.romScummAtlas, 16, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'zak_mckracken') {
      ctx.drawImage(img.romScummAtlas, 48, 0, 16, 16, x + 5, y + 2, 18, 18);
      return;
    }
    if (meta.id === 'elite') {
      // Classic 1985 Cobra Mk III wireframe icon
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 14, y + 4);
      ctx.lineTo(x + 24, y + 14);
      ctx.lineTo(x + 14, y + 18);
      ctx.lineTo(x + 4, y + 14);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 14, y + 4);
      ctx.lineTo(x + 14, y + 18);
      ctx.stroke();
      return;
    }

    this.font.draw(ctx, meta.badgeText, x + 14, y + 7, '#ffffff', 1, 'center');
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Authentic C64 Light Blue Border + Blue Screen
    ctx.fillStyle = '#706deb';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(6, 6, 308, 188);

    // Header
    this.font.draw(ctx, '**** COMMODORE 64 SPIELE-BOX ****', 160, 11, '#706deb', 1, 'center');
    this.font.draw(
      ctx,
      `WAEHLE DEIN SPIEL (SEITE ${this.page + 1}/${this.totalPages})`,
      160,
      22,
      '#edf171',
      1,
      'center'
    );

    const pageStart = this.page * 8;
    for (let i = 0; i < 8; i++) {
      const idx = pageStart + i;
      const meta = LIBRARY_GAMES[idx];
      if (!meta) continue;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 11 + col * 151;
      const y = 35 + row * 34;
      const w = 147;
      const h = 30;
      const active = idx === this.selected;

      ctx.fillStyle = active ? '#edf171' : '#706deb';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = active ? '#151357' : '#201e78';
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

      this.drawMiniThumb(ctx, meta, x + 4, y + 4);

      this.font.draw(
        ctx,
        meta.shortTitle.slice(0, 14),
        x + 33,
        y + 5,
        active ? '#edf171' : '#ffffff',
        1,
        'left'
      );
      this.font.draw(ctx, meta.year, x + 33, y + 16, '#75cec8', 1, 'left');

      // Multiplayer vs 1P pill
      const mpCol = meta.multiplayer ? '#56ac4d' : '#4a4a4a';
      ctx.fillStyle = mpCol;
      ctx.fillRect(x + w - 48, y + 15, 44, 10);
      this.font.draw(
        ctx,
        meta.multiplayer ? 'LIVE' : '1P',
        x + w - 26,
        y + 16,
        '#ffffff',
        1,
        'center'
      );
    }

    // Bottom 3-Page Switcher
    const tabs = ['1: OLYMPIC', '2: CLASSICS', '3: LEGENDS'];
    for (let p = 0; p < this.totalPages; p++) {
      const tx = 12 + p * 100;
      const tw = p === 2 ? 96 : 96;
      const act = this.page === p;
      ctx.fillStyle = act ? '#706deb' : '#1b1963';
      ctx.fillRect(tx, 174, tw, 14);
      this.font.draw(ctx, tabs[p] ?? `SEITE ${p + 1}`, tx + tw / 2, 177, act ? '#edf171' : '#b2b2b2', 1, 'center');
    }
  }
}
