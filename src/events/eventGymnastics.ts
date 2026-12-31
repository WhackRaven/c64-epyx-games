import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

/**
 * GYMNASTICS — HORSE VAULT (Summer Games Module F: $4000-$BF12, Entry $4000).
 * Uses 100% genuine extracted gymnastics_bg.png (Koala arena bitmap at $9800-$BF10)
 * and gymnastics_sprites.png (variable-height gymnast sprites decoded from $52EC/$53BA).
 * 2 vaults scored 0.0-10.0 each (total up to 20.0, World Record: 11.9 U.S.S.R.).
 */
export class EventGymnastics implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordScore = 11.9;

  private vaultNum = 1; // 1..2
  private totalScore = 0;
  private lastScore = 0;
  private phase: 'intro' | 'run' | 'spring' | 'horse' | 'air' | 'landed' = 'intro';
  private timer = 0;

  // Vault physics matching exact gymnastics_bg.png geometry:
  // Runway left x=12..94, springboard x=96..126 y=144, yellow horse x=176..196 y=118, blue landing mat x=204..316 y=148
  private x = 16;
  private y = 140;
  private vx = 0;
  private vy = 0;
  private angleDeg = 0;
  private spinDeg = 0;
  private springQuality = 0;
  private horseQuality = 0;
  private stuckLanding = false;
  private resultMsg = '';

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onFinish: (result: EventResult) => void,
    onAbort: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onFinish = onFinish;
    this.onAbort = onAbort;
  }

  public configure(contestant: Contestant, worldRecordScore: number): void {
    this.contestant = contestant;
    this.worldRecordScore = worldRecordScore;
  }

  public enter(): void {
    this.vaultNum = 1;
    this.totalScore = 0;
    this.lastScore = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.resetVault();
    this.audio.stopMusic();
    this.console.showLoadSummerModule('F', 'GYMNASTICS ($4000)', '$4000-$BF12');
  }

  private resetVault(): void {
    this.x = 16;
    this.y = 140;
    this.vx = 0;
    this.vy = 0;
    this.angleDeg = 0;
    this.spinDeg = 0;
    this.springQuality = 0;
    this.horseQuality = 0;
    this.stuckLanding = false;
    this.resultMsg = '';
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    if (this.phase === 'intro') {
      if (this.timer > 0.25 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.resetVault();
        this.phase = 'run';
        this.vx = 68;
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'run') {
      if (input.rightPressed || input.leftPressed) {
        this.vx = Math.min(92, this.vx + 5);
      }
      this.x += this.vx * dt;
      // Springboard launch zone: x=86..126
      if ((input.firePressed || input.upPressed || input.pointerTap) && this.x >= 72) {
        const err = Math.abs(this.x - 110);
        this.springQuality = Math.max(0.25, 1 - err / 38);
        this.audio.playSfx('polePlant');
        this.phase = 'spring';
        this.vy = -88 * (0.7 + 0.3 * this.springQuality);
        this.vx = 72;
        this.timer = 0;
        return;
      }
      if (this.x > 130) {
        this.finishVault(1.0, 'MISSED SPRINGBOARD!');
      }
      return;
    }

    if (this.phase === 'spring') {
      this.vy += 170 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angleDeg += 180 * dt;

      // Reach yellow vaulting horse (x=166..196)
      if (this.x >= 164) {
        if (input.firePressed || input.upPressed || input.pointerTap) {
          const err = Math.abs(this.x - 180);
          this.horseQuality = Math.max(0.35, 1 - err / 24);
          this.launchOffHorse();
          return;
        }
        if (this.x >= 194) {
          this.horseQuality = 0.2;
          this.launchOffHorse();
        }
      }
      return;
    }

    if (this.phase === 'air') {
      this.vy += 155 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Spin somersaults with LEFT / RIGHT; straighten with neutral or DOWN!
      if (input.left || input.right) {
        const dA = 410 * dt;
        this.angleDeg += dA;
        this.spinDeg += dA;
      } else {
        this.angleDeg += 75 * dt;
      }

      // Touchdown on blue landing mat (y=144)
      if (this.y >= 144) {
        this.y = 144;
        const norm = ((this.angleDeg % 360) + 360) % 360;
        const uprightErr = Math.min(norm, 360 - norm);
        this.stuckLanding = uprightErr < 42;
        const landQual = Math.max(0.15, 1 - uprightErr / 110);
        const flips = Math.floor(this.spinDeg / 260);
        const difficultyBonus = Math.min(2.4, flips * 1.15);
        const rawScore = (this.springQuality * 2.4 + this.horseQuality * 2.8 + landQual * 2.6 + difficultyBonus);
        const clamped = Math.max(1.0, Math.min(10.0, Math.round(rawScore * 10) / 10));
        this.finishVault(clamped, this.stuckLanding ? 'STUCK LANDING!' : 'STUMBLED LANDING');
      }
      return;
    }

    if (this.phase === 'landed') {
      if (this.timer > 1.1 && (input.firePressed || input.pointerTap)) {
        if (this.vaultNum === 1) {
          this.vaultNum = 2;
          this.resetVault();
          this.phase = 'run';
          this.vx = 68;
          this.timer = 0;
        } else {
          const total = Math.round(this.totalScore * 10) / 10;
          this.onFinish({
            contestantId: this.contestant.id,
            value: total,
            displayText: total.toFixed(1),
            newWorldRecord: total > this.worldRecordScore,
          });
        }
      }
    }
  }

  private launchOffHorse(): void {
    this.audio.playSfx('beep');
    this.phase = 'air';
    this.vy = -(105 + this.horseQuality * 48);
    this.vx = 52 + this.horseQuality * 22;
    this.angleDeg = 180; // Handstand off horse
    this.spinDeg = 0;
  }

  private finishVault(score: number, msg: string): void {
    this.lastScore = score;
    this.totalScore = Math.round((this.totalScore + score) * 10) / 10;
    this.resultMsg = msg;
    this.phase = 'landed';
    this.timer = 0;
    this.audio.playSfx(score >= 7.0 ? 'cheer' : 'fail');
  }

  private drawGymnast(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number): void {
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.gymnasticsSprites, sx, sy, 24, 21, Math.round(x - 12), Math.round(y - 16), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Gymnastics Hall Koala Bitmap ($9800-$BF10)
    ctx.drawImage(this.assets.images.gymnasticsBg, 0, 0);

    // 2. Arena Overhead Black Scoreboard (exact rect x=114..206, y=18..38 on gymnastics_bg.png!)
    if (this.phase === 'landed') {
      this.font.draw(ctx, `V${this.vaultNum}: ${this.lastScore.toFixed(1)}`, 160, 20, '#edf171', 1, 'center');
      this.font.draw(ctx, `TOT:${this.totalScore.toFixed(1)}`, 160, 30, '#a9ff9f', 1, 'center');
    } else {
      this.font.draw(ctx, `VAULT ${this.vaultNum}/2`, 160, 20, '#75cec8', 1, 'center');
      this.font.draw(ctx, `TOT:${this.totalScore.toFixed(1)}`, 160, 30, '#edf171', 1, 'center');
    }

    // 3. Real Decoded Gymnast Sprites from gymnastics_sprites.png!
    if (this.phase === 'run') {
      const f = [16, 17, 18, 19, 20, 21][Math.floor(this.x * 0.25) % 6];
      this.drawGymnast(ctx, f, this.x, this.y);
    } else if (this.phase === 'spring') {
      this.drawGymnast(ctx, 11, this.x, this.y);
    } else if (this.phase === 'air') {
      const spinFrame = 24 + (Math.floor((this.angleDeg / 45) % 8));
      this.drawGymnast(ctx, spinFrame, this.x, this.y);
    } else if (this.phase === 'landed') {
      this.drawGymnast(ctx, this.stuckLanding ? 0 : 12, this.x, this.y);
    }

    // 4. Bottom HUD Bar (y=184..200)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);
    if (this.phase === 'run') {
      const nearBoard = this.x >= 84 && this.x <= 126;
      this.font.draw(ctx, nearBoard ? 'SPRINGBOARD: PRESS FIRE!' : 'ANLAUF -> BRETT: FIRE', 160, 188, nearBoard ? '#edf171' : '#ffffff', 1, 'center');
    } else if (this.phase === 'spring') {
      this.font.draw(ctx, 'PFERD ABSTOSS: PRESS FIRE!', 160, 188, '#edf171', 1, 'center');
    } else if (this.phase === 'air') {
      this.font.draw(ctx, 'SALTO: LINKS/RECHTS -> GERADE LANDEN!', 160, 188, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'landed') {
      this.font.draw(ctx, `${this.resultMsg} (${this.lastScore.toFixed(1)}) - FIRE`, 160, 188, '#edf171', 1, 'center');
    } else {
      this.font.draw(ctx, 'GYMNASTICS - PRESS FIRE TO START', 160, 188, '#75cec8', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(20, 46, 280, 116);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 47, 278, 114);
      this.font.draw(ctx, 'GYMNASTICS (PFERDSPRUNG)', 160, 56, '#edf171', 1, 'center');
      this.font.draw(ctx, `TURNER: ${this.contestant.name} (2 SPRUENGE)`, 160, 72, '#75cec8', 1, 'center');
      this.font.draw(ctx, '1. FIRE AM SPRUNGBRETT', 160, 88, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2. FIRE AM PFERD (ABDRUECKEN)', 160, 102, '#ffffff', 1, 'center');
      this.font.draw(ctx, '3. SALTO + GERADE LANDEN!', 160, 116, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, `WR: ${this.worldRecordScore.toFixed(1)} - PRESS FIRE`, 160, 138, '#edf171', 1, 'center');
    }
  }
}
