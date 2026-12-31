import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, ScreenScene } from '../types';

/**
 * 100% Authentic Winter Games Opening Ceremonies (WINTGAM0.D64 Module 00, $6400-$C000).
 * Renders the genuine 1985 Alps Stadium bitmap, ski-torch bearer sprites,
 * ignites the bronze cauldron with animated flames & falling snowflakes,
 * and plays David Thiel's genuine 1985 Winter Games Opening Fanfare!
 */
export class WinterOpeningScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onDone: () => void;

  private phase: 'ski' | 'climb' | 'lit' = 'ski';
  private time = 0;
  private bearerX = 300;
  private bearerY = 152;
  private lit = false;
  private flakes: { x: number; y: number; spd: number }[] = [];

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onDone: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onDone = onDone;
  }

  public enter(): void {
    this.phase = 'ski';
    this.time = 0;
    this.bearerX = 300;
    this.bearerY = 150;
    this.lit = false;
    this.flakes = Array.from({ length: 28 }, () => ({
      x: Math.random() * 320,
      y: Math.random() * 185,
      spd: 12 + Math.random() * 18,
    }));

    this.console.showLoadWinterModule('00', 'WINTER OPENING ($8200)', '$6400-$C000');
    this.audio.playWinterOpeningSong(0);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    for (const f of this.flakes) {
      f.y += f.spd * dt;
      f.x += Math.sin(this.time * 2 + f.y * 0.05) * 6 * dt;
      if (f.y > 186) {
        f.y = 0;
        f.x = Math.random() * 320;
      }
    }

    if (input.firePressed || input.backPressed || input.pointerTap) {
      this.audio.playSfx('click');
      this.onDone();
      return;
    }

    if (this.phase === 'ski') {
      this.bearerX -= 42 * dt;
      if (this.bearerX <= 216) {
        this.phase = 'climb';
      }
    } else if (this.phase === 'climb') {
      this.bearerX -= 28 * dt;
      const p = Math.max(0, Math.min(1, (216 - this.bearerX) / (216 - 88)));
      this.bearerY = 150 - p * 36;
      if (this.bearerX <= 88) {
        this.bearerX = 88;
        this.bearerY = 114;
        this.phase = 'lit';
        this.lit = true;
        this.time = 0;
        this.audio.playSfx('cheer');
      }
    } else if (this.time > 10.0) {
      this.onDone();
    }
  }

  private drawWinterSprite(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number): void {
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.winterOpeningSprites, sx, sy, 24, 21, Math.round(x), Math.round(y), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Winter Games Opening Stadium Bitmap ($4000)
    ctx.drawImage(this.assets.images.winterOpeningBg, 0, 0);

    // 2. Real Ski-Torch Bearer Sprites ($6800)
    const step = Math.floor(this.time * 8) % 3;
    const torso = step === 0 ? 0 : step === 1 ? 16 : 32;
    const legs = step === 0 ? 5 : step === 1 ? 21 : 37;
    this.drawWinterSprite(ctx, torso, this.bearerX, this.bearerY - 12);
    this.drawWinterSprite(ctx, legs, this.bearerX + 6, this.bearerY + 5);

    // 3. Blazing Flame inside Bronze Cauldron (x=36..72, y=72..92)
    if (this.lit) {
      const fIdx = [47, 48, 49, 50][Math.floor(this.time * 10) % 4];
      ctx.drawImage(this.assets.images.openingSprites, (fIdx % 16) * 24, Math.floor(fIdx / 16) * 21, 24, 21, 40, 74, 24, 21);
      ctx.drawImage(this.assets.images.openingSprites, (fIdx % 16) * 24, Math.floor(fIdx / 16) * 21, 24, 21, 52, 74, 24, 21);
    }

    // 4. Falling Snowflakes
    ctx.fillStyle = '#ffffff';
    for (const f of this.flakes) {
      ctx.fillRect(Math.round(f.x), Math.round(f.y), 2, 2);
    }

    if (this.lit) {
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(46, 12, 228, 26);
      this.font.draw(ctx, 'EPYX WINTER GAMES', 160, 16, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'CALGARY ALPINE GAMES!', 160, 27, '#edf171', 1, 'center');
    }

    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 186, 320, 14);
    this.font.draw(ctx, 'PRESS FIRE / KLICK TO CONTINUE', 160, 189, '#75cec8', 1, 'center');
  }
}
