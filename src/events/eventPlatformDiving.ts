import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

const DIVE_TYPES = [
  { name: 'FORWARD DIVE', dir: -1, baseDD: 1.8 },
  { name: 'BACKWARD DIVE', dir: 1, baseDD: 2.0 },
  { name: 'REVERSE DIVE', dir: 1, baseDD: 2.2 },
  { name: 'INWARD DIVE', dir: -1, baseDD: 2.4 },
];

/**
 * PLATFORM DIVING (Summer Games Module D: $5800-$BC00, Entry $7FE0).
 * Uses genuine extracted diving_bg.png (10m yellow tower, 7 judges' desks, pool)
 * and diving_sprites.png (128 real tuck/pike/layout/splash frames from $8000),
 * with authentic 4-dive Olympic scoring (7 judges, drop high & low, × DD, WR 283.35).
 */
export class EventPlatformDiving implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordPts = 283.35;

  private diveIdx = 0; // 0..3
  private totalScore = 0;
  private phase: 'intro' | 'ready' | 'diving' | 'splash' | 'judges' = 'intro';
  private timer = 0;

  // Diver physics (starts on 10m platform edge x=212, y=46; pool surface y=166)
  private x = 212;
  private y = 46;
  private vx = 0;
  private vy = 0;
  private angleDeg = 0; // 0 = head up, 180 = perfect vertical head-first entry!
  private totalSpinDeg = 0;
  private pose: 'layout' | 'pike' | 'tuck' = 'layout';
  private entryQuality = 0; // 0..1
  private splashTimer = 0;
  private judgeScores: number[] = [];
  private lastDivePoints = 0;
  private lastDD = 1.8;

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
    this.diveIdx = 0;
    this.totalScore = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.resetDive();
    this.audio.stopMusic();
    this.console.showLoadSummerModule('D', 'PLATFORM DIVING ($7FE0)', '$5800-$BC00');
  }

  private resetDive(): void {
    this.x = 214;
    this.y = 44;
    this.vx = 0;
    this.vy = 0;
    this.angleDeg = 0;
    this.totalSpinDeg = 0;
    this.pose = 'layout';
    this.entryQuality = 0;
    this.splashTimer = 0;
    this.judgeScores = [];
    this.lastDivePoints = 0;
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
        this.phase = 'ready';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'ready') {
      if (this.timer > 0.25 && (input.firePressed || input.leftPressed || input.pointerTap)) {
        this.audio.playSfx('polePlant');
        this.phase = 'diving';
        this.timer = 0;
        // Leap cleanly off the 10m platform toward the pool (leftward)
        this.vx = -29;
        this.vy = -52;
        this.angleDeg = 0;
        this.totalSpinDeg = 0;
      }
      return;
    }

    if (this.phase === 'diving') {
      this.vy += 126 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      const dive = DIVE_TYPES[this.diveIdx];
      // Joystick controls diver body position & spin rate (authentic 1984 Epyx Diving!)
      // LEFT = fast TUCK spin, RIGHT = medium PIKE spin, UP/DOWN/RELEASE = straight LAYOUT for clean entry!
      if (input.left) {
        this.pose = 'tuck';
        const dAng = 390 * dt;
        this.angleDeg += dive.dir * dAng;
        this.totalSpinDeg += dAng;
      } else if (input.right) {
        this.pose = 'pike';
        const dAng = 250 * dt;
        this.angleDeg += dive.dir * dAng;
        this.totalSpinDeg += dAng;
      } else {
        this.pose = 'layout';
        const dAng = 95 * dt;
        this.angleDeg += dive.dir * dAng;
        this.totalSpinDeg += dAng;
      }

      // Hit water surface at y=166
      if (this.y >= 166) {
        this.y = 166;
        this.scoreDive();
        this.audio.playSfx('splash');
        this.phase = 'splash';
        this.splashTimer = 0;
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'splash') {
      this.splashTimer += dt;
      if (this.splashTimer >= 0.75) {
        this.phase = 'judges';
        this.timer = 0;
        if (this.entryQuality > 0.72) this.audio.playSfx('cheer');
        else this.audio.playSfx('beep');
      }
      return;
    }

    if (this.phase === 'judges') {
      if (this.timer > 0.9 && (input.firePressed || input.pointerTap)) {
        this.diveIdx++;
        if (this.diveIdx >= DIVE_TYPES.length) {
          const rounded = Math.round(this.totalScore * 100) / 100;
          this.onFinish({
            contestantId: this.contestant.id,
            value: rounded,
            displayText: rounded.toFixed(2),
            newWorldRecord: rounded > this.worldRecordPts,
          });
        } else {
          this.resetDive();
          this.phase = 'ready';
          this.timer = 0;
        }
      }
    }
  }

  private scoreDive(): void {
    const dive = DIVE_TYPES[this.diveIdx];
    const norm = ((this.angleDeg % 360) + 360) % 360;
    // Perfect vertical head-first entry = 180 deg (or feet-first 0 deg gets slight penalty vs head-first)
    const errHead = Math.abs(norm - 180);
    const errFeet = Math.min(norm, 360 - norm);
    const bestErr = Math.min(errHead, errFeet + 22);
    const poseBonus = this.pose === 'layout' ? 1.0 : 0.65;
    this.entryQuality = Math.max(0.05, (1 - bestErr / 95) * poseBonus);

    // Difficulty rating scales with total somersaults completed!
    const flips = Math.floor(this.totalSpinDeg / 180) * 0.5;
    this.lastDD = Math.min(3.5, Math.round((dive.baseDD + Math.min(1.4, flips * 0.45)) * 10) / 10);

    // 7 Judges score 0.0..10.0 in 0.5 increments
    const baseScore = Math.max(1.0, Math.min(10.0, this.entryQuality * 9.8 + (flips >= 1 ? 0.4 : -0.6)));
    this.judgeScores = Array.from({ length: 7 }, () => {
      const jitter = (Math.random() - 0.5) * 1.1;
      return Math.max(0.5, Math.min(10.0, Math.round((baseScore + jitter) * 2) / 2));
    });

    // Authentic ROM rule ($B476): DISCARD HIGH AND LOW, sum middle 5, multiply by DD!
    const sorted = [...this.judgeScores].sort((a, b) => a - b);
    const midSum = sorted.slice(1, 6).reduce((acc, v) => acc + v, 0);
    this.lastDivePoints = Math.round((midSum * this.lastDD * 0.6) * 100) / 100;
    this.totalScore = Math.round((this.totalScore + this.lastDivePoints) * 100) / 100;
  }

  private drawDiverSprite(ctx: CanvasRenderingContext2D, idx: number, cx: number, cy: number): void {
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.divingSprites, sx, sy, 24, 21, Math.round(cx - 12), Math.round(cy - 10), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Platform Diving Tower & Judges Bitmap from Module D ($6000)
    ctx.drawImage(this.assets.images.divingBg, 0, 0);

    // 2. Diver / Splash real sprites from diving_sprites.png ($8000)
    if (this.phase === 'ready' || this.phase === 'intro') {
      // Standing upright on platform edge
      this.drawDiverSprite(ctx, 102, this.x, this.y);
    } else if (this.phase === 'diving') {
      const norm = ((this.angleDeg % 360) + 360) % 360;
      const step12 = Math.floor((norm / 360) * 12) % 12;
      let spriteIdx = 100 + step12; // Layout rotation frames (row 6 of diving_sprites!)
      if (this.pose === 'tuck') spriteIdx = 1 + step12; // Tuck somersault frames (row 0!)
      else if (this.pose === 'pike') spriteIdx = 25 + step12; // Pike frames (row 1-2!)
      this.drawDiverSprite(ctx, spriteIdx, this.x, this.y);
    } else if (this.phase === 'splash') {
      // Big splash if belly flop, tiny clean ripple if vertical entry!
      const big = this.entryQuality < 0.6;
      const splashSpread = big ? 18 : 7;
      const rise = Math.sin((this.splashTimer / 0.75) * Math.PI) * (big ? 22 : 9);
      ctx.fillStyle = '#ffffff';
      for (let i = -3; i <= 3; i++) {
        ctx.fillRect(Math.round(this.x + i * (splashSpread / 3)), Math.round(166 - rise * (1 - Math.abs(i) * 0.2)), 3, 4);
      }
    }

    // 3. Draw 7 Judges' Scores RIGHT INSIDE the 7 white judges' desks on diving_bg.png (y=142..154)!
    if (this.phase === 'judges' && this.judgeScores.length === 7) {
      for (let j = 0; j < 7; j++) {
        const dx = 14 + j * 26;
        this.font.draw(ctx, this.judgeScores[j].toFixed(1), dx, 144, '#2e2c9b', 1, 'center');
      }
    }

    // 4. Top-Left HUD
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(4, 4, 178, 30);
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 8, 7, 18, 9);
    this.font.draw(ctx, `${this.contestant.name.slice(0, 8)} #${this.diveIdx + 1}/4`, 30, 8, '#edf171', 1, 'left');
    this.font.draw(ctx, `PTS:${this.totalScore.toFixed(1)} WR:${this.worldRecordPts.toFixed(0)}`, 8, 21, '#75cec8', 1, 'left');

    // 5. Judges Breakdown Card
    if (this.phase === 'judges') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(22, 42, 224, 84);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(23, 43, 222, 82);

      this.font.draw(ctx, DIVE_TYPES[this.diveIdx].name, 134, 50, '#edf171', 1, 'center');
      this.font.draw(ctx, `DIFFICULTY: ${this.lastDD.toFixed(1)}`, 134, 66, '#75cec8', 1, 'center');
      this.font.draw(ctx, `DIVE SCORE: ${this.lastDivePoints.toFixed(2)}`, 134, 80, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, `TOTAL: ${this.totalScore.toFixed(2)}`, 134, 94, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE FOR NEXT', 134, 111, '#edf171', 1, 'center');
    }

    // 6. Intro / Bottom Prompt Bar
    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(16, 40, 236, 108);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(17, 41, 234, 106);
      this.font.draw(ctx, 'PLATFORM DIVING', 134, 50, '#edf171', 1, 'center');
      this.font.draw(ctx, '4 SPRUENGE - 7 KAMPFRICHTER', 134, 66, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'FIRE = ABSPRINGEN', 134, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'LINKS=TUCK  RECHTS=PIKE', 134, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'LOSLASSEN = GERADE EINTAUCHEN', 134, 110, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE / KLICK', 134, 129, '#edf171', 1, 'center');
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 186, 320, 14);
    const curDive = DIVE_TYPES[Math.min(3, this.diveIdx)];
    if (this.phase === 'ready') {
      this.font.draw(ctx, `${curDive.name} - PRESS FIRE TO JUMP!`, 160, 189, '#edf171', 1, 'center');
    } else if (this.phase === 'diving') {
      this.font.draw(ctx, `L=TUCK  R=PIKE  NEUTRAL=LAYOUT (${this.pose.toUpperCase()})`, 160, 189, '#a9ff9f', 1, 'center');
    } else {
      this.font.draw(ctx, `PLATFORM DIVING - TOTAL: ${this.totalScore.toFixed(2)}`, 160, 189, '#75cec8', 1, 'center');
    }
  }
}
