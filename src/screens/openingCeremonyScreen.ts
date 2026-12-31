import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, ScreenScene } from '../types';

interface Dove {
  x: number;
  y: number;
  vx: number;
  vy: number;
  flapOffset: number;
}

/**
 * 100% Authentic Summer Games Opening Ceremonies (Module A: $4000-$7F9A).
 * Renders the real 320x200 stadium bitmap, animates the real torch runner sprites
 * running up the white steps, ignites the cauldron with real flame sprites,
 * releases the fluttering doves, and plays Randy Glover's real 1984 Opening Fanfare!
 */
export class OpeningCeremonyScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onDone: () => void;

  private phase: 'run' | 'climb' | 'ignite' | 'doves' = 'run';
  private time = 0;
  private runnerX = 310;
  private runnerY = 152;
  private lit = false;
  private doves: Dove[] = [];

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
    this.phase = 'run';
    this.time = 0;
    this.runnerX = 304;
    this.runnerY = 148;
    this.lit = false;
    this.doves = [];

    this.console.showLoadSummerModule('A', 'OPENING CEREMONIES', '$4000-$7F9A');
    this.audio.playOpeningSong(0);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;

    if (input.firePressed || input.backPressed || input.pointerTap) {
      this.audio.playSfx('click');
      this.onDone();
      return;
    }

    if (this.phase === 'run') {
      this.runnerX -= 38 * dt;
      if (this.runnerX <= 198) {
        this.phase = 'climb';
      }
    } else if (this.phase === 'climb') {
      this.runnerX -= 26 * dt;
      // Follow the exact 4 white stadium steps from (198,148) up to (52,102)
      const progress = Math.max(0, Math.min(1, (198 - this.runnerX) / (198 - 52)));
      this.runnerY = 148 - progress * 44;
      if (this.runnerX <= 52) {
        this.runnerX = 52;
        this.runnerY = 104;
        this.phase = 'ignite';
        this.lit = true;
        this.audio.playSfx('cheer');
        this.spawnDoves();
        this.time = 0;
      }
    } else if (this.phase === 'ignite') {
      this.updateDoves(dt);
      if (this.time > 1.4) {
        this.phase = 'doves';
      }
    } else if (this.phase === 'doves') {
      this.updateDoves(dt);
      if (this.time > 10.5) {
        this.onDone();
      }
    }
  }

  private spawnDoves(): void {
    this.doves = [];
    for (let i = 0; i < 12; i++) {
      this.doves.push({
        x: 90 + (i % 4) * 45 + Math.random() * 20,
        y: 122 + Math.floor(i / 4) * 14,
        vx: -14 + Math.random() * 44,
        vy: -24 - Math.random() * 22,
        flapOffset: i * 0.4,
      });
    }
  }

  private updateDoves(dt: number): void {
    for (const d of this.doves) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx += (Math.random() - 0.5) * 8 * dt;
    }
  }

  private drawOpeningSprite(ctx: CanvasRenderingContext2D, spriteIdx: number, x: number, y: number): void {
    const sx = (spriteIdx % 16) * 24;
    const sy = Math.floor(spriteIdx / 16) * 21;
    ctx.drawImage(this.assets.images.openingSprites, sx, sy, 24, 21, Math.round(x), Math.round(y), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Opening Ceremonies Stadium Bitmap from Module A ($4000)
    ctx.drawImage(this.assets.images.openingBg, 0, 0);

    // 2. Real Torch Runner Layered Sprites from Module A ($6800)
    if (this.phase === 'run' || this.phase === 'climb') {
      const stride = Math.floor(this.time * 10) % 5; // 5 real stride triplets (0..14)
      const torsoIdx = stride * 3;
      const legsIdx = stride * 3 + 2;
      this.drawOpeningSprite(ctx, torsoIdx, this.runnerX, this.runnerY - 14);
      this.drawOpeningSprite(ctx, legsIdx, this.runnerX, this.runnerY + 4);
    } else {
      // Standing beside cauldron holding torch aloft
      this.drawOpeningSprite(ctx, 29, 44, 96);
      this.drawOpeningSprite(ctx, 30, 44, 112);
    }

    // 3. Real Cauldron Flame Sprites ($6800 indices 43..50) once lit!
    if (this.lit) {
      const flameFrames = [47, 48, 49, 50];
      const fIdx = flameFrames[Math.floor(this.time * 10) % flameFrames.length];
      this.drawOpeningSprite(ctx, fIdx, 21, 90);
    }

    // 4. Real Fluttering White Dove Sprites (indices 51..55)
    for (const d of this.doves) {
      if (d.y < -24 || d.x < -24 || d.x > 330) continue;
      const flap = 51 + (Math.floor((this.time + d.flapOffset) * 10) % 5);
      this.drawOpeningSprite(ctx, flap, d.x, d.y);
    }

    // 5. Authentic Title Banner Overlay
    if (this.lit) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(46, 12, 228, 26);
      this.font.draw(ctx, 'EPYX SUMMER GAMES', 160, 16, '#edf171', 1, 'center');
      this.font.draw(ctx, 'LET THE GAMES BEGIN!', 160, 27, '#ffffff', 1, 'center');
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, 186, 320, 14);
    this.font.draw(ctx, 'PRESS FIRE / KLICK TO CONTINUE', 160, 189, '#75cec8', 1, 'center');
  }
}
