import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

const TRICKS = [
  { name: 'SWAN', bonus: 1.5, sprite: 1 },
  { name: 'DAFFY', bonus: 2.1, sprite: 11 },
  { name: 'MULE KICK', bonus: 2.3, sprite: 6 },
  { name: 'BACKSCRATCHER', bonus: 2.4, sprite: 9 },
  { name: 'BACKFLIP', bonus: 3.1, sprite: 5 },
];

/**
 * HOT DOG AERIALS (Winter Games Module 02: $1000-$CFFF).
 * Uses 100% genuine extracted winter/hotdog_bg.png (Alps aerial ramp, judges tower, crowd)
 * and genuine winter/skijump_sprites.png aerial poses.
 * 3 jumps, best score counts (0.0-10.0 from 5 judges, WR 9.4 U.S.A.).
 */
export class EventHotDog implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordPts = 9.4;

  private attempt = 1; // 1..3
  private bestScore = 0;
  private phase: 'intro' | 'ramp' | 'air' | 'landed' = 'intro';
  private timer = 0;

  // Ramp: left slope (16, 82) -> lip (88, 124) -> huge arc over snow valley -> land (270, 166)
  private x = 16;
  private y = 82;
  private vx = 0;
  private vy = 0;
  private activeTrick: number | null = null;
  private trickHold = 0;
  private completedTricks: string[] = [];
  private trickScore = 0;
  private crashed = false;
  private lastScore = 0;
  private judgeScores: number[] = [];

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

  public configure(contestant: Contestant, worldRecordPts: number): void {
    this.contestant = contestant;
    this.worldRecordPts = worldRecordPts;
  }

  public enter(): void {
    this.attempt = 1;
    this.bestScore = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.resetJump();
    this.audio.stopMusic();
    this.console.showLoadWinterModule('02', 'HOT DOG AERIALS ($1000)', '$1000-$6DBF');
  }

  private resetJump(): void {
    this.x = 16;
    this.y = 82;
    this.vx = 52;
    this.vy = 26;
    this.activeTrick = null;
    this.trickHold = 0;
    this.completedTricks = [];
    this.trickScore = 0;
    this.crashed = false;
    this.lastScore = 0;
    this.judgeScores = [];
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
        this.audio.playSfx('ski');
        this.resetJump();
        this.phase = 'ramp';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'ramp') {
      this.x += 58 * dt;
      this.y = 82 + ((this.x - 16) / 74) * 38;
      if (this.x >= 84 || (this.x >= 68 && (input.firePressed || input.upPressed))) {
        const launchBoost = this.x >= 72 && this.x <= 88 && (input.fire || input.up) ? 1.15 : 0.96;
        this.audio.playSfx('polePlant');
        this.phase = 'air';
        this.vx = 72;
        this.vy = -104 * launchBoost;
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'air') {
      this.vy += 102 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Pick aerial trick with joystick directions / fire!
      let wantTrick: number | null = null;
      if (input.fire) wantTrick = 4; // BACKFLIP
      else if (input.up) wantTrick = 0; // SWAN
      else if (input.left) wantTrick = 1; // DAFFY
      else if (input.right) wantTrick = 2; // MULE KICK
      else if (input.down) wantTrick = 3; // BACKSCRATCHER

      if (wantTrick !== null) {
        if (this.activeTrick !== wantTrick) {
          this.activeTrick = wantTrick;
          this.trickHold = 0;
        }
        this.trickHold += dt;
        // Completing a 0.34s hold locks in the trick!
        if (this.trickHold >= 0.34) {
          const t = TRICKS[wantTrick];
          if (!this.completedTricks.includes(t.name)) {
            this.completedTricks.push(t.name);
            this.trickScore += t.bonus;
            this.audio.playSfx('beep');
          }
          this.trickHold = -0.35; // brief cooldown before next trick
        }
      } else {
        // Released -> clean landing stance!
        this.activeTrick = null;
        this.trickHold = 0;
      }

      // Touchdown on landing slope (y >= 164)
      if (this.y >= 164) {
        this.y = 164;
        // Landing mid-trick (still holding direction/fire!) = WIPEOUT!
        this.crashed = this.activeTrick !== null;
        if (this.crashed) {
          this.lastScore = Math.round((1.5 + Math.random() * 1.2) * 10) / 10;
          this.audio.playSfx('fail');
        } else {
          const base = Math.min(9.9, 3.8 + this.trickScore * 1.15);
          this.judgeScores = Array.from({ length: 5 }, () =>
            Math.max(1.0, Math.min(10.0, Math.round((base + (Math.random() - 0.5) * 0.6) * 10) / 10))
          );
          const avg = this.judgeScores.reduce((a, b) => a + b, 0) / 5;
          this.lastScore = Math.round(avg * 10) / 10;
          this.bestScore = Math.max(this.bestScore, this.lastScore);
          this.audio.playSfx(this.lastScore >= 7.5 ? 'cheer' : 'beep');
        }
        this.phase = 'landed';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'landed') {
      if (this.timer > 1.1 && (input.firePressed || input.pointerTap)) {
        if (this.attempt < 3) {
          this.attempt++;
          this.resetJump();
          this.phase = 'ramp';
          this.timer = 0;
        } else {
          this.onFinish({
            contestantId: this.contestant.id,
            value: this.bestScore,
            displayText: this.bestScore.toFixed(1),
            newWorldRecord: this.bestScore > this.worldRecordPts,
          });
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Hot Dog Aerials Alps Bitmap ($A000)
    ctx.drawImage(this.assets.images.winterHotDogBg, 0, 0);

    // 2. Real Aerial Skier Sprite
    let spIdx = 3;
    if (this.phase === 'ramp') spIdx = 4;
    else if (this.phase === 'air') {
      spIdx = this.activeTrick !== null ? TRICKS[this.activeTrick].sprite : 0;
    } else if (this.phase === 'landed') {
      spIdx = this.crashed ? 7 : 1;
    }
    ctx.drawImage(
      this.assets.images.winterSkiJumpSprites,
      spIdx * 24,
      0,
      24,
      21,
      Math.round(this.x - 12),
      Math.round(this.y - 14),
      24,
      21
    );

    // Top HUD
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(6, 6, 308, 22);
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 10, 10, 18, 9);
    this.font.draw(ctx, `${this.contestant.name.slice(0, 8)} ATTEMPT ${this.attempt}/3`, 32, 12, '#edf171', 1, 'left');
    this.font.draw(ctx, `BEST:${this.bestScore.toFixed(1)}`, 308, 12, '#75cec8', 1, 'right');

    // Live Trick Chain Display in Sky
    if (this.phase === 'air' && this.completedTricks.length > 0) {
      this.font.draw(ctx, this.completedTricks.join(' + '), 160, 34, '#edf171', 1, 'center');
    }

    if (this.phase === 'landed') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(34, 44, 252, 98);
      ctx.strokeStyle = this.crashed ? '#c46c71' : '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(35, 45, 250, 96);
      this.font.draw(ctx, this.crashed ? 'CRASH! TRICK NICHT BEENDET' : `SCORE: ${this.lastScore.toFixed(1)} / 10.0`, 160, 56, this.crashed ? '#c46c71' : '#edf171', 1, 'center');
      this.font.draw(ctx, this.completedTricks.length ? this.completedTricks.join(' + ').slice(0, 28) : 'NO TRICKS', 160, 76, '#75cec8', 1, 'center');
      if (this.judgeScores.length) {
        this.font.draw(ctx, this.judgeScores.map((s) => s.toFixed(1)).join(' '), 160, 96, '#ffffff', 1, 'center');
      }
      this.font.draw(ctx, 'PRESS FIRE FOR NEXT ATTEMPT', 160, 122, '#a9ff9f', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(16, 36, 288, 126);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(17, 37, 286, 124);
      this.font.draw(ctx, 'HOT DOG AERIALS (3 VERSUCHE)', 160, 46, '#edf171', 1, 'center');
      this.font.draw(ctx, 'IM SPRUNG TRICKS KOMBINIEREN:', 160, 64, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'UP=SWAN  LEFT=DAFFY  RIGHT=MULE', 160, 80, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'DOWN=BACKSCRATCH  FIRE=BACKFLIP', 160, 94, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'VOR DER LANDUNG LOSLASSEN!', 160, 112, '#c46c71', 1, 'center');
      this.font.draw(ctx, `WR: ${this.worldRecordPts.toFixed(1)} - PRESS FIRE`, 160, 136, '#edf171', 1, 'center');
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 186, 320, 14);
    this.font.draw(
      ctx,
      this.phase === 'air' ? 'TRICK HALTEN -> VOR LANDUNG LOSLASSEN!' : `HOT DOG - BEST: ${this.bestScore.toFixed(1)}`,
      160,
      189,
      '#edf171',
      1,
      'center'
    );
  }
}
