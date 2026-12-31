import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { GameId, InputState, ScreenScene } from '../types';

/**
 * C64 Boot & Game Selection Screen ("SUCH DEIN SPIEL AUS: SUMMER GAMES / WINTER GAMES").
 * Uses authentic C64 blue (#2e2c9b) + light blue (#706deb) border and cycles real extracted bitmaps.
 * Both Summer Games (8/8 events) and Winter Games (7/7 events) are 100% playable!
 */
export class GameSelectScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onPickGame: (game: GameId) => void;
  private onBack?: () => void;

  private selected = 0; // 0 = Summer Games, 1 = Winter Games
  private time = 0;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onPickGame: (game: GameId) => void,
    onBack?: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onPickGame = onPickGame;
    this.onBack = onBack;
  }

  public enter(): void {
    this.time = 0;
    this.audio.stopMusic();
    this.console.showBootSequence();
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;

    if (input.backPressed && this.onBack) {
      this.audio.playSfx('click');
      this.onBack();
      return;
    }

    if (input.leftPressed || input.upPressed) {
      this.selected = 0;
      this.audio.playSfx('click');
    } else if (input.rightPressed || input.downPressed) {
      this.selected = 1;
      this.audio.playSfx('click');
    }

    if (input.digitPressed === 1) {
      this.selected = 0;
      this.confirm();
      return;
    }
    if (input.digitPressed === 2) {
      this.selected = 1;
      this.confirm();
      return;
    }

    if (input.pointerTap) {
      const { x, y } = input.pointerTap;
      if (y >= 54 && y <= 176) {
        this.selected = x < 160 ? 0 : 1;
        this.confirm();
        return;
      }
      if (y > 176 && this.onBack) {
        this.audio.playSfx('click');
        this.onBack();
        return;
      }
    }

    if (input.firePressed) {
      this.confirm();
    }
  }

  private confirm(): void {
    this.audio.playSfx('beep');
    this.onPickGame(this.selected === 0 ? 'summer' : 'winter');
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Classic C64 Light Blue Border + Blue Interior
    ctx.fillStyle = '#706deb';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(8, 8, 304, 184);

    // Authentic C64 Header
    this.font.draw(ctx, '**** COMMODORE 64 BASIC V2 ****', 160, 14, '#706deb', 1, 'center');
    this.font.draw(ctx, 'SUCH DEIN SPIEL AUS:', 160, 28, '#edf171', 1, 'center');
    this.font.draw(ctx, '15/15 EVENTS - ORIGINAL ROMS', 160, 40, '#75cec8', 1, 'center');

    // Cycle genuine extracted ROM bitmaps for both games!
    const summerImgs = [
      this.assets.images.openingBg,
      this.assets.images.polevaultBg,
      this.assets.images.skeetBg,
      this.assets.images.divingBg,
      this.assets.images.gymnasticsBg,
      this.assets.images.swimBg,
    ];
    const winterImgs = [
      this.assets.images.winterOpeningBg,
      this.assets.images.winterSkiJumpBg,
      this.assets.images.winterHotDogBg,
      this.assets.images.winterBobsledBg,
      this.assets.images.winterBiathlonBg,
      this.assets.images.winterSpeedBg,
    ];
    const slide = Math.floor(this.time / 2.2) % 6;

    this.drawGameCard(ctx, 16, 56, 138, 114, {
      title: '1) SUMMER GAMES',
      badge: 'ALLE 8 EVENTS',
      badgeColor: '#56ac4d',
      img: summerImgs[slide],
      active: this.selected === 0,
    });

    this.drawGameCard(ctx, 166, 56, 138, 114, {
      title: '2) WINTER GAMES',
      badge: 'ALLE 7 EVENTS',
      badgeColor: '#56ac4d',
      img: winterImgs[slide],
      active: this.selected === 1,
    });

    // Bottom prompt
    const blink = Math.floor(this.time * 2.5) % 2 === 0;
    this.font.draw(
      ctx,
      blink ? 'JOYSTICK / KLICK + FIRE' : 'PRESS FIRE TO LOAD DISK',
      160,
      178,
      '#ffffff',
      1,
      'center'
    );
  }

  private drawGameCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    info: {
      title: string;
      badge: string;
      badgeColor: string;
      img: HTMLImageElement;
      active: boolean;
    }
  ): void {
    // Card frame
    ctx.fillStyle = info.active ? '#edf171' : '#706deb';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = info.active ? '#191761' : '#201e78';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

    // Title
    this.font.draw(ctx, info.title, x + w / 2, y + 7, info.active ? '#edf171' : '#ffffff', 1, 'center');

    // Real ROM Bitmap Thumbnail (124x70)
    const tx = x + 7;
    const ty = y + 19;
    ctx.fillStyle = '#000000';
    ctx.fillRect(tx - 1, ty - 1, 126, 72);
    ctx.drawImage(info.img, 0, 0, 320, 200, tx, ty, 124, 70);

    // Badge
    ctx.fillStyle = info.badgeColor;
    ctx.fillRect(x + 6, y + 94, w - 12, 13);
    this.font.draw(ctx, info.badge, x + w / 2, y + 97, '#ffffff', 1, 'center');
  }
}
