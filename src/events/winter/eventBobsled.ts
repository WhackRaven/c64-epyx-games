import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

interface TrackSeg {
  tStart: number;
  tEnd: number;
  curve: number; // -1 = sharp left bank, 0 = straight, +1 = sharp right bank
  mapX: number;
  mapY: number;
}

/**
 * BOBSLED (Winter Games Module 07: $1000-$CFFF).
 * Uses 100% genuine extracted winter/bobsled_bg.png split-screen layout:
 *  - Left half: Full alpine track map (START -> FINISH) with live sled indicator!
 *  - Top-right: 3D first-person icy bobsled chute with dynamic banking walls!
 *  - Bottom-right: G-Force/Tilt gauge & giant live 00.00 digital timer!
 * Authentic 1985 Epyx steering: bank WITH each curve to maximize speed without flipping!
 */
export class EventBobsled implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordSec = 38.5;

  private phase: 'intro' | 'push' | 'riding' | 'crashed' | 'finished' = 'intro';
  private timer = 0;
  private runTime = 0;

  // Progress 0..1 from START (bottom of left map) to FINISH (top of left map)
  private progress = 0;
  private speed = 0; // km/h (50..145 km/h)
  private bankAngle = 0; // -1.25..+1.25 (beyond +-1.05 = FLIP / CRASH!)
  private chuteScroll = 0;
  private finalTime = 0;
  private isNewWR = false;

  // Waypoints matching the EXACT twisting black bobsled track line on winter/bobsled_bg.png!
  private readonly TRACK: TrackSeg[] = [
    { tStart: 0.0, tEnd: 0.12, curve: 0.0, mapX: 82, mapY: 174 },
    { tStart: 0.12, tEnd: 0.24, curve: -0.75, mapX: 60, mapY: 140 },
    { tStart: 0.24, tEnd: 0.36, curve: 0.85, mapX: 30, mapY: 102 },
    { tStart: 0.36, tEnd: 0.48, curve: -0.9, mapX: 52, mapY: 80 },
    { tStart: 0.48, tEnd: 0.60, curve: 0.7, mapX: 90, mapY: 74 },
    { tStart: 0.60, tEnd: 0.72, curve: -0.95, mapX: 118, mapY: 60 },
    { tStart: 0.72, tEnd: 0.84, curve: 0.8, mapX: 68, mapY: 34 },
    { tStart: 0.84, tEnd: 0.93, curve: -0.7, mapX: 58, mapY: 12 },
    { tStart: 0.93, tEnd: 1.0, curve: 0.0, mapX: 102, mapY: 36 },
  ];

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

  public configure(contestant: Contestant, worldRecordSec: number): void {
    this.contestant = contestant;
    this.worldRecordSec = worldRecordSec;
  }

  public enter(): void {
    this.phase = 'intro';
    this.timer = 0;
    this.runTime = 0;
    this.progress = 0;
    this.speed = 45;
    this.bankAngle = 0;
    this.chuteScroll = 0;
    this.finalTime = 0;
    this.isNewWR = false;
    this.audio.stopMusic();
    this.console.showLoadWinterModule('07', 'BOBSLED ($1000)', '$1000-$A6FE');
  }

  private getCurrentSegment(): TrackSeg {
    for (const s of this.TRACK) {
      if (this.progress >= s.tStart && this.progress <= s.tEnd) return s;
    }
    return this.TRACK[this.TRACK.length - 1];
  }

  private getMapPos(): { x: number; y: number } {
    const idx = Math.min(this.TRACK.length - 2, Math.floor(this.progress * (this.TRACK.length - 1)));
    const a = this.TRACK[idx];
    const b = this.TRACK[idx + 1];
    const localT = this.progress * (this.TRACK.length - 1) - idx;
    return {
      x: a.mapX + (b.mapX - a.mapX) * localT,
      y: a.mapY + (b.mapY - a.mapY) * localT,
    };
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
        this.audio.playSfx('gunshot');
        this.phase = 'push';
        this.timer = 0;
        this.speed = 54;
      }
      return;
    }

    if (this.phase === 'push') {
      this.runTime += dt * 1.45;
      // 2-second push start: tap LEFT/RIGHT or FIRE to launch faster!
      if (input.leftPressed || input.rightPressed || input.firePressed) {
        this.speed = Math.min(92, this.speed + 6);
        this.audio.playSfx('ice');
      }
      this.progress += (this.speed / 120) * 0.028 * dt;
      if (this.timer >= 2.0) {
        this.phase = 'riding';
        this.audio.playSfx('beep');
      }
      return;
    }

    if (this.phase === 'riding') {
      this.runTime += dt * 1.45;
      const seg = this.getCurrentSegment();

      // Centrifugal force pushes sled up the outer wall of the curve!
      const centrifugal = seg.curve * (this.speed / 95) * 1.28;
      let steer = 0;
      if (input.left) steer -= 1.85;
      if (input.right) steer += 1.85;

      // Bank angle evolves with steering + centrifugal force + subtle self-centering gravity
      this.bankAngle += (centrifugal + steer - this.bankAngle * 0.75) * dt;

      // Optimal riding line: slightly banked into the curve gives maximum gravity acceleration!
      const idealBank = seg.curve * 0.42;
      const lineErr = Math.abs(this.bankAngle - idealBank);
      if (lineErr < 0.35) {
        this.speed = Math.min(144, this.speed + 16 * dt);
      } else {
        this.speed = Math.max(62, this.speed - 22 * lineErr * dt);
      }

      if (Math.random() < 0.12) this.audio.playSfx('ice');

      // Flip over the wall if bank exceeds +-1.08!
      if (Math.abs(this.bankAngle) >= 1.08) {
        this.phase = 'crashed';
        this.timer = 0;
        this.audio.playSfx('fail');
        return;
      }

      this.progress += (this.speed / 110) * 0.036 * dt;
      this.chuteScroll = (this.chuteScroll + this.speed * dt * 0.09) % 1;

      if (this.progress >= 1.0) {
        this.progress = 1.0;
        this.finalTime = Math.round(this.runTime * 100) / 100;
        this.isNewWR = this.finalTime < this.worldRecordSec;
        this.phase = 'finished';
        this.timer = 0;
        this.audio.playSfx('cheer');
      }
      return;
    }

    if (this.phase === 'crashed') {
      if (this.timer > 1.3 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: 99.99,
          displayText: 'CRASH',
          disqualified: true,
        });
      }
      return;
    }

    if (this.phase === 'finished') {
      if (this.timer > 1.1 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalTime,
          displayText: this.finalTime.toFixed(2),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Split-Screen Bobsled Track Map + 3D Chute + HUD Bitmap ($A000)
    ctx.drawImage(this.assets.images.winterBobsledBg, 0, 0);

    // 2. Live Blinking Sled Marker on Left Top-Down Track Map (x=0..150)!
    const mp = this.getMapPos();
    ctx.fillStyle = '#edf171';
    ctx.fillRect(Math.round(mp.x - 3), Math.round(mp.y - 3), 7, 7);
    ctx.fillStyle = '#813338';
    ctx.fillRect(Math.round(mp.x - 2), Math.round(mp.y - 2), 5, 5);

    // 3. Dynamic 3D First-Person Ice Chute Overlay inside Top-Right Viewport (x=159..315, y=4..98)!
    ctx.save();
    ctx.beginPath();
    ctx.rect(160, 4, 154, 94);
    ctx.clip();

    const seg = this.getCurrentSegment();
    // Moving ice chute depth bands rushing toward the viewer!
    ctx.strokeStyle = '#75cec8';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const d = (i / 4 + this.chuteScroll * 0.25) % 1;
      const ry = Math.round(42 + d * d * 54);
      const rx = Math.round(237 + seg.curve * (1 - d) * 32);
      const halfW = Math.round(16 + d * 48);
      ctx.beginPath();
      ctx.moveTo(rx - halfW, ry);
      ctx.lineTo(rx + halfW, ry);
      ctx.stroke();
    }

    // First-person Bobsled Nose & Pilot Helmets banking up the icy chute walls!
    const sledX = Math.round(237 + this.bankAngle * 38);
    const sledY = Math.round(80 - Math.abs(this.bankAngle) * 14);
    ctx.save();
    ctx.translate(sledX, sledY);
    ctx.rotate(this.bankAngle * 0.65);
    // Authentic red/white C64 bobsled cowling
    ctx.fillStyle = '#813338';
    ctx.fillRect(-16, -6, 32, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-12, -3, 24, 5);
    // Pilot & Brakeman helmets
    ctx.fillStyle = '#edf171';
    ctx.fillRect(-5, -10, 10, 6);
    ctx.restore();

    // Upcoming Curve Warning Arrow inside chute sky!
    if (Math.abs(seg.curve) > 0.2 && this.phase === 'riding') {
      this.font.draw(ctx, seg.curve < 0 ? '<<< LEFT' : 'RIGHT >>>', 237, 10, '#edf171', 1, 'center');
    }
    ctx.restore();

    // 4. Populate Bottom-Right Authentic Bobsled HUD Box (x=176..298, y=114..180)!
    // G-Force / Bank Meter bar (x=224..290, y=132)
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(224, 134, 66, 6);
    const gX = Math.round(257 + (this.bankAngle / 1.1) * 30);
    ctx.fillStyle = Math.abs(this.bankAngle) > 0.78 ? '#c46c71' : '#edf171';
    ctx.fillRect(gX - 2, 132, 5, 10);

    // Speed readout (km/h)
    this.font.draw(ctx, `${Math.round(this.speed)}KMH`, 257, 121, '#75cec8', 1, 'center');

    // Overwrite the 00.00 grey digital timer box (x=194..280, y=148..172) with LIVE RUN TIME!
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(194, 148, 86, 24);
    const shownT = this.phase === 'finished' ? this.finalTime : this.runTime;
    this.font.draw(ctx, shownT.toFixed(2).padStart(5, '0'), 237, 156, '#ffffff', 1, 'center');

    // Bottom status strip
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 190, 320, 10);
    if (this.phase === 'push') {
      this.font.draw(ctx, 'PUSH START! TAP L/R/FIRE!', 160, 191, '#edf171', 1, 'center');
    } else if (this.phase === 'riding') {
      this.font.draw(ctx, 'STEER L/R - NICHT UMKIPPEN!', 160, 191, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'crashed') {
      this.font.draw(ctx, 'BOBSLED CRASHED! (FIRE)', 160, 191, '#c46c71', 1, 'center');
    } else if (this.phase === 'finished') {
      this.font.draw(ctx, `${this.isNewWR ? 'NEW WR! ' : 'FINISH: '}${this.finalTime.toFixed(2)}S (FIRE)`, 160, 191, '#edf171', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(18, 36, 284, 122);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(19, 37, 282, 120);
      this.font.draw(ctx, 'BOBSLED (EISKANAL)', 160, 46, '#edf171', 1, 'center');
      this.font.draw(ctx, `PILOT: ${this.contestant.name}`, 160, 62, '#75cec8', 1, 'center');
      this.font.draw(ctx, '1. ANSCHIEBEN: L/R/FIRE TIPPEN', 160, 80, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2. IN KURVEN GEGENLENKEN (L/R)', 160, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'NICHT ZU HOCH AN DIE WAND!', 160, 110, '#c46c71', 1, 'center');
      this.font.draw(ctx, `WR: ${this.worldRecordSec.toFixed(2)}S - PRESS FIRE`, 160, 134, '#edf171', 1, 'center');
    }
  }
}
