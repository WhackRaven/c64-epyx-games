import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

/**
 * 4X400M RELAY (Summer Games Module E: $4000-$7FF0, Entry $5700).
 * Authentic Epyx pacing & stamina strategy across 4 legs (4 x 400m = 1600m)
 * using real extracted track_bg.png, track_sprites_p1/p2.png, and font_track.png!
 * World Record: 3:11.8 (SPAIN).
 */
export class EventRelay4x400 implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private trackFont: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordSec = 191.8; // 3:11.8

  private phase: 'intro' | 'marks' | 'running' | 'finished' = 'intro';
  private timer = 0;
  private raceClockSec = 0; // Scaled game time (authentic ~45-55s real time plays out 3:05-3:30 race clock!)

  // 4 legs x 400m = 1600m (played at ~3.5x time-scale so each leg takes ~11s of thrilling pacing!)
  private readonly TIME_SCALE = 3.6;
  private distM = 0;
  private leg = 1; // 1..4
  private pace = 0.55; // 0.25..1.0
  private stamina = 1.0; // 0..1 per runner
  private batonPassedThisZone = false;
  private batonMsg = '';
  private batonMsgTimer = 0;
  private stride = 0;

  private pacerDistM = 0;
  private pacerStride = 0;
  private finalTimeSec = 0;
  private isNewWR = false;

  private readonly RUN_FRAMES: [number, number][] = [
    [16, 17], [19, 20], [22, 23], [25, 26], [28, 29], [31, 32],
  ];

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    trackFont: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onFinish: (result: EventResult) => void,
    onAbort: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.trackFont = trackFont;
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
    this.raceClockSec = 0;
    this.distM = 0;
    this.leg = 1;
    this.pace = 0.55;
    this.stamina = 1.0;
    this.batonPassedThisZone = false;
    this.batonMsg = '';
    this.batonMsgTimer = 0;
    this.stride = 0;
    this.pacerDistM = 0;
    this.pacerStride = 0;
    this.audio.stopMusic();
    this.console.showLoadSummerModule('E', '4X400M RELAY ($5700)', '$4000-$7FF0');
  }

  public static formatRelayTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (this.batonMsgTimer > 0) this.batonMsgTimer -= dt;

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    if (this.phase === 'intro') {
      if (this.timer > 0.25 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'marks';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'marks') {
      if (this.timer > 1.2) {
        this.audio.playSfx('gunshot');
        this.phase = 'running';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'running') {
      const simDt = dt * this.TIME_SCALE;
      this.raceClockSec += simDt;

      // Authentic Epyx 4x400m Pace Control: RIGHT speeds up (drains stamina), LEFT eases off (recovers stamina)
      if (input.right) this.pace = Math.min(1.0, this.pace + 0.85 * dt);
      if (input.left) this.pace = Math.max(0.25, this.pace - 0.85 * dt);

      // Stamina drain vs recovery
      if (this.pace > 0.58) {
        const burn = (this.pace - 0.54) * (this.pace - 0.54) * 0.78;
        this.stamina = Math.max(0, this.stamina - burn * dt);
      } else {
        this.stamina = Math.min(1.0, this.stamina + (0.6 - this.pace) * 0.32 * dt);
      }

      // Effective running speed (m/s in real 400m units: world-class ~8.5 m/s -> 47s per 400m -> 3:08 total!)
      const effectivePace = this.stamina > 0.04 ? this.pace : Math.min(this.pace, 0.36);
      const speedMs = 5.4 + effectivePace * 3.7;
      this.distM += speedMs * simDt;
      this.stride += speedMs * dt * 1.9;

      // Computer pacer (runs ~3:14.0 steady pace)
      this.pacerDistM += 8.24 * simDt;
      this.pacerStride += 8.24 * dt * 1.9;

      // Check Baton Exchange Zone at 382..405m, 782..805m, 1182..1205m
      const legBoundary = this.leg * 400;
      const inZone = this.leg < 4 && this.distM >= legBoundary - 18 && this.distM <= legBoundary + 8;

      if (inZone && !this.batonPassedThisZone && (input.firePressed || input.pointerTap)) {
        this.batonPassedThisZone = true;
        this.leg++;
        this.stamina = 1.0; // Fresh runner!
        this.audio.playSfx('beep');
        this.batonMsg = `CLEAN PASS! LEG ${this.leg}/4`;
        this.batonMsgTimer = 1.4;
      } else if (this.leg < 4 && this.distM > legBoundary + 8) {
        // Missed manual handoff -> clumsy late pass slows runner down
        this.leg++;
        this.stamina = 0.85;
        this.pace = Math.min(this.pace, 0.45);
        this.batonPassedThisZone = false;
        this.audio.playSfx('fail');
        this.batonMsg = `LATE PASS! LEG ${this.leg}/4`;
        this.batonMsgTimer = 1.4;
      }

      if (this.distM < this.leg * 400 - 30) {
        this.batonPassedThisZone = false;
      }

      if (this.distM >= 1600) {
        this.distM = 1600;
        this.finalTimeSec = Math.round(this.raceClockSec * 10) / 10;
        this.isNewWR = this.finalTimeSec < this.worldRecordSec;
        this.phase = 'finished';
        this.timer = 0;
        this.audio.playSfx('cheer');
      }
      return;
    }

    if (this.phase === 'finished') {
      if (this.timer > 1.0 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalTimeSec,
          displayText: EventRelay4x400.formatRelayTime(this.finalTimeSec),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  private drawRunner(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number, stride: number): void {
    const [torso, legs] = this.RUN_FRAMES[Math.floor(stride) % this.RUN_FRAMES.length];
    ctx.drawImage(sheet, (torso % 16) * 24, Math.floor(torso / 16) * 21, 24, 21, Math.round(x), Math.round(y), 24, 21);
    ctx.drawImage(sheet, (legs % 16) * 24, Math.floor(legs / 16) * 21, 24, 21, Math.round(x), Math.round(y + 15), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const PX_PER_M = 4.5;
    const camX = Math.max(0, this.distM * PX_PER_M - 90);
    const bg = this.assets.images.trackBg;

    // Sky + Scoreboard
    ctx.drawImage(bg, 0, 0, 320, 32, 0, 0, 320, 32);
    // Scrolling crowd & fence
    const scroll = Math.floor(camX * 0.6) % 320;
    ctx.drawImage(bg, scroll, 32, 320 - scroll, 68, 0, 32, 320 - scroll, 68);
    if (scroll > 0) ctx.drawImage(bg, 0, 32, scroll, 68, 320 - scroll, 32, scroll, 68);
    // Lanes & Infield
    ctx.drawImage(bg, 0, 100, 320, 100, 0, 100, 320, 100);

    // Draw 100m markers & yellow Baton Exchange Zones at 400m, 800m, 1200m, Finish at 1600m
    for (let m = 100; m <= 1600; m += 100) {
      const mx = Math.round(48 + m * PX_PER_M - camX);
      if (mx < -40 || mx > 360) continue;
      if (m === 400 || m === 800 || m === 1200) {
        ctx.fillStyle = 'rgba(237, 241, 113, 0.55)';
        ctx.fillRect(mx - 80, 144, 88, 24);
        this.trackFont.draw(ctx, 'BATON', mx - 36, 128, '#edf171', 1, 'center');
        // Teammate waiting for baton!
        if (this.leg * 400 === m) {
          ctx.drawImage(this.assets.images.trackSpritesP1, 24, 0, 24, 21, mx - 18, 140, 24, 21);
        }
      } else if (m === 1600) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mx, 104, 3, 16);
        ctx.fillRect(mx, 144, 3, 24);
        this.trackFont.draw(ctx, 'FINISH', mx, 128, '#edf171', 1, 'center');
      } else {
        ctx.fillStyle = '#b2b2b2';
        ctx.fillRect(mx, 144, 1, 24);
        this.trackFont.draw(ctx, `${m}M`, mx, 128, '#ffffff', 1, 'center');
      }
    }

    // Runners
    const pacerX = 38 + this.pacerDistM * PX_PER_M - camX;
    const playerX = 38 + this.distM * PX_PER_M - camX;
    if (pacerX > -32 && pacerX < 336) {
      this.drawRunner(ctx, this.assets.images.trackSpritesP2, pacerX, 86, this.pacerStride);
    }
    this.drawRunner(ctx, this.assets.images.trackSpritesP1, playerX, 134, this.stride);

    // Scoreboard Clock
    const tShown = this.phase === 'finished' ? this.finalTimeSec : this.raceClockSec;
    this.trackFont.draw(ctx, EventRelay4x400.formatRelayTime(tShown), 240, 8, '#edf171', 1, 'center');

    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 6, 5, 22, 11);
    this.font.draw(ctx, `${this.contestant.name.slice(0, 8)} L${this.leg}/4`, 32, 6, '#000000', 1, 'left');
    this.font.draw(ctx, `WR:${EventRelay4x400.formatRelayTime(this.worldRecordSec)}`, 6, 19, '#2e2c9b', 1, 'left');

    // Bottom HUD: Pace + Stamina Gauges + Baton Cue
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);

    const legBoundary = this.leg * 400;
    const inZone = this.phase === 'running' && this.leg < 4 && this.distM >= legBoundary - 24 && this.distM <= legBoundary + 8;

    if (this.phase === 'running') {
      if (inZone) {
        this.font.draw(ctx, 'BATON ZONE! PRESS FIRE NOW!', 160, 188, '#edf171', 1, 'center');
      } else if (this.batonMsgTimer > 0) {
        this.font.draw(ctx, this.batonMsg, 160, 188, '#a9ff9f', 1, 'center');
      } else {
        this.font.draw(ctx, 'PACE', 6, 188, '#75cec8', 1, 'left');
        ctx.fillStyle = '#4a4a4a';
        ctx.fillRect(42, 189, 76, 6);
        ctx.fillStyle = '#edf171';
        ctx.fillRect(42, 189, Math.round(this.pace * 76), 6);

        this.font.draw(ctx, 'ENERG', 130, 188, '#a9ff9f', 1, 'left');
        ctx.fillStyle = '#4a4a4a';
        ctx.fillRect(176, 189, 80, 6);
        ctx.fillStyle = this.stamina < 0.25 ? '#c46c71' : '#56ac4d';
        ctx.fillRect(176, 189, Math.round(this.stamina * 80), 6);

        this.font.draw(ctx, `${Math.floor(this.distM)}M`, 314, 188, '#ffffff', 1, 'right');
      }
    } else if (this.phase === 'finished') {
      this.font.draw(
        ctx,
        `${this.isNewWR ? 'NEW WR! ' : 'FINISH: '}${EventRelay4x400.formatRelayTime(this.finalTimeSec)} (FIRE)`,
        160,
        188,
        '#a9ff9f',
        1,
        'center'
      );
    } else {
      this.font.draw(ctx, this.phase === 'marks' ? 'ON YOUR MARK...' : 'PRESS FIRE TO START RELAY', 160, 188, '#edf171', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(20, 40, 280, 118);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 41, 278, 116);
      this.font.draw(ctx, '4X400M RELAY (1600M)', 160, 50, '#edf171', 1, 'center');
      this.font.draw(ctx, `TEAM: ${this.contestant.name}`, 160, 66, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'RECHTS = SCHNELLER (KOSTET ENERG)', 160, 84, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'LINKS = ERHOLEN (SPAREN)', 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'GELBE ZONE = FIRE (STABUEBERGABE)', 160, 112, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE / KLICK TO START', 160, 134, '#edf171', 1, 'center');
    }
  }
}
