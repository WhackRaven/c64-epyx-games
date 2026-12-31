import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { InputManager } from '../engine/input';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

/**
 * 100M DASH (Summer Games Module E: $4000-$7FF0, Entry $6D75).
 * Uses 100% genuine extracted track_bg.png, track_sprites_p1/p2.png (2-layer multicolor),
 * font_track.png, and authentic Epyx Left-Right joystick waggle cadence mechanics!
 */
export class EventDash100m implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private trackFont: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private inputMgr: InputManager;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordSec = 10.47;

  private phase: 'intro' | 'marks' | 'set' | 'running' | 'false_start' | 'finished' = 'intro';
  private phaseTimer = 0;
  private setDelay = 1.4;
  private raceTime = 0;
  private falseStarts = 0;

  // Player & Computer Pacer physics (meters: 0..100)
  private playerDist = 0;
  private playerSpeed = 0; // m/s (world record pace ~9.5-10.7 m/s)
  private lastWaggleSide: 'L' | 'R' | null = null;
  private lastWaggleTime = -1;
  private stridePhase = 0;
  private stumbleTimer = 0;

  private pacerDist = 0;
  private pacerSpeed = 0;
  private pacerTargetSpeed = 9.45; // ~10.6s competitive pacer
  private pacerStride = 0;

  private finalTime = 0;
  private isNewWR = false;
  private stepSfxAccum = 0;

  // Authentic 2-sprite stacked multicolor running frames from track_sprites ($4C00)
  private readonly RUN_FRAMES: [number, number][] = [
    [16, 17],
    [19, 20],
    [22, 23],
    [25, 26],
    [28, 29],
    [31, 32],
  ];

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    trackFont: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    inputMgr: InputManager,
    onFinish: (result: EventResult) => void,
    onAbort: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.trackFont = trackFont;
    this.audio = audio;
    this.console = cmdConsole;
    this.inputMgr = inputMgr;
    this.onFinish = onFinish;
    this.onAbort = onAbort;
  }

  public configure(contestant: Contestant, worldRecordSec: number): void {
    this.contestant = contestant;
    this.worldRecordSec = worldRecordSec;
  }

  public enter(): void {
    this.phase = 'intro';
    this.phaseTimer = 0;
    this.falseStarts = 0;
    this.resetHeat();
    this.audio.stopMusic();
    this.console.showLoadSummerModule('E', '100M DASH ($6D75)', '$4000-$7FF0');
    // Hint ergonomic alternating Left/Right Rüttel-Pads on mobile!
    this.inputMgr.setPadMode('waggle');
  }

  public exit(): void {
    this.inputMgr.setPadMode('stick');
  }

  private resetHeat(): void {
    this.raceTime = 0;
    this.playerDist = 0;
    this.playerSpeed = 0;
    this.lastWaggleSide = null;
    this.lastWaggleTime = -1;
    this.stridePhase = 0;
    this.stumbleTimer = 0;
    this.pacerDist = 0;
    this.pacerSpeed = 0;
    this.pacerTargetSpeed = 9.2 + Math.random() * 0.45;
    this.pacerStride = 0;
    this.setDelay = 1.0 + Math.random() * 1.1;
    this.finalTime = 0;
    this.isNewWR = false;
    this.stepSfxAccum = 0;
  }

  public update(dt: number, input: InputState): void {
    this.phaseTimer += dt;

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    if (this.phase === 'intro') {
      if (this.phaseTimer > 0.3 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'marks';
        this.phaseTimer = 0;
      }
      return;
    }

    if (this.phase === 'marks') {
      if (this.phaseTimer > 1.2) {
        this.phase = 'set';
        this.phaseTimer = 0;
        this.audio.playSfx('beep');
      }
      return;
    }

    if (this.phase === 'set') {
      // Early movement = FALSE START (just like 1984 Summer Games!)
      if (input.leftPressed || input.rightPressed || input.firePressed) {
        this.falseStarts++;
        this.audio.playSfx('falseStart');
        this.phase = 'false_start';
        this.phaseTimer = 0;
        return;
      }
      if (this.phaseTimer >= this.setDelay) {
        this.phase = 'running';
        this.phaseTimer = 0;
        this.audio.playSfx('gunshot');
      }
      return;
    }

    if (this.phase === 'false_start') {
      if (this.phaseTimer > 1.8) {
        if (this.falseStarts >= 2) {
          this.onFinish({
            contestantId: this.contestant.id,
            value: 99.99,
            displayText: 'DSQ',
            disqualified: true,
          });
        } else {
          this.resetHeat();
          this.phase = 'marks';
          this.phaseTimer = 0;
        }
      }
      return;
    }

    if (this.phase === 'running') {
      this.raceTime += dt;
      if (this.stumbleTimer > 0) this.stumbleTimer -= dt;

      // Authentic Left <-> Right Waggle Cadence Detection!
      let waggleHit = false;
      if (input.leftPressed && this.lastWaggleSide !== 'L') {
        this.lastWaggleSide = 'L';
        waggleHit = true;
      } else if (input.rightPressed && this.lastWaggleSide !== 'R') {
        this.lastWaggleSide = 'R';
        waggleHit = true;
      }

      if (waggleHit) {
        const delta = this.lastWaggleTime >= 0 ? this.raceTime - this.lastWaggleTime : 0.14;
        this.lastWaggleTime = this.raceTime;

        // Optimal Epyx rhythm: 0.065s..0.22s between alternating strokes!
        if (delta < 0.042) {
          // Slight over-mashing stumble penalty
          this.playerSpeed = Math.max(4.0, this.playerSpeed - 0.35);
          this.stumbleTimer = 0.12;
        } else {
          const quality = delta <= 0.16 ? 1.0 : Math.max(0.5, 1.0 - (delta - 0.16) * 2.0);
          this.playerSpeed = Math.min(11.15, this.playerSpeed + 1.42 * quality);
        }
      }

      // Natural aerodynamic drag / deceleration when not pumping
      const drag = this.playerSpeed > 8.0 ? 2.55 : 1.75;
      this.playerSpeed = Math.max(0, this.playerSpeed - drag * dt);

      // Advance player
      this.playerDist += this.playerSpeed * dt;
      this.stridePhase += this.playerSpeed * dt * 1.45;
      this.stepSfxAccum += this.playerSpeed * dt;
      if (this.stepSfxAccum >= 4.2) {
        this.stepSfxAccum = 0;
        this.audio.playSfx('step');
      }

      // Advance Computer Pacer
      const pacerAccel = this.pacerDist < 20 ? 5.2 : 2.8;
      this.pacerSpeed = Math.min(this.pacerTargetSpeed, this.pacerSpeed + pacerAccel * dt);
      this.pacerDist += this.pacerSpeed * dt;
      this.pacerStride += this.pacerSpeed * dt * 1.45;

      // Finish line at 100.0 meters!
      if (this.playerDist >= 100.0) {
        this.playerDist = 100.0;
        this.finalTime = Math.round(this.raceTime * 100) / 100;
        this.isNewWR = this.finalTime < this.worldRecordSec;
        this.phase = 'finished';
        this.phaseTimer = 0;
        this.audio.playSfx('cheer');
      }
      return;
    }

    if (this.phase === 'finished') {
      // Decelerate smoothly after tape
      this.playerSpeed = Math.max(0, this.playerSpeed - 5.5 * dt);
      this.playerDist += this.playerSpeed * dt * 0.4;
      this.stridePhase += this.playerSpeed * dt * 1.1;
      this.pacerDist += Math.max(0, this.pacerSpeed * 0.4) * dt;

      if (this.phaseTimer > 1.1 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalTime,
          displayText: `${this.finalTime.toFixed(2)}S`,
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  private drawSprinter(
    ctx: CanvasRenderingContext2D,
    sheet: HTMLImageElement,
    x: number,
    y: number,
    speed: number,
    stride: number,
    inBlocks: boolean
  ): void {
    if (inBlocks) {
      // Crouch / ready sprite
      const sx = (12 % 16) * 24;
      const sy = Math.floor(12 / 16) * 21;
      ctx.drawImage(sheet, sx, sy, 24, 21, Math.round(x), Math.round(y + 10), 24, 21);
      return;
    }
    if (speed < 0.35) {
      // Standing upright sprite #1
      ctx.drawImage(sheet, 24, 0, 24, 21, Math.round(x), Math.round(y + 6), 24, 21);
      return;
    }
    const [torso, legs] = this.RUN_FRAMES[Math.floor(stride) % this.RUN_FRAMES.length];
    const tx = (torso % 16) * 24;
    const ty = Math.floor(torso / 16) * 21;
    const lx = (legs % 16) * 24;
    const ly = Math.floor(legs / 16) * 21;
    ctx.drawImage(sheet, tx, ty, 24, 21, Math.round(x), Math.round(y), 24, 21);
    ctx.drawImage(sheet, lx, ly, 24, 21, Math.round(x), Math.round(y + 15), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Camera follows player along the 100m straightaway (1 meter = 18 pixels -> 1800px track)
    const PX_PER_M = 18;
    const camX = Math.max(0, this.playerDist * PX_PER_M - 86);

    // 1. Draw Real Extracted Track Stadium Background with Seamless Parallax Scroll!
    const bg = this.assets.images.trackBg;
    // Static sky & scoreboard top (y=0..32)
    ctx.drawImage(bg, 0, 0, 320, 32, 0, 0, 320, 32);

    // Scrolling stadium crowd & blue fence (y=32..100)
    const crowdScroll = Math.floor(camX * 0.55) % 320;
    ctx.drawImage(bg, crowdScroll, 32, 320 - crowdScroll, 68, 0, 32, 320 - crowdScroll, 68);
    if (crowdScroll > 0) {
      ctx.drawImage(bg, 0, 32, crowdScroll, 68, 320 - crowdScroll, 32, crowdScroll, 68);
    }

    // Track lanes & infield (y=100..200)
    ctx.drawImage(bg, 0, 100, 320, 100, 0, 100, 320, 100);

    // 2. Track Start Line, 10m Distance Markers, and Finish Line Tape
    for (let m = 0; m <= 100; m += 10) {
      const mx = Math.round(48 + m * PX_PER_M - camX);
      if (mx < -16 || mx > 336) continue;
      // White chalk line across both tracks
      ctx.fillStyle = m === 100 ? '#ffffff' : m === 0 ? '#ffffff' : '#b2b2b2';
      ctx.fillRect(mx, 104, m === 100 ? 3 : 1, 16);
      ctx.fillRect(mx, 144, m === 100 ? 3 : 1, 24);
      // Distance marker in green infield
      if (m > 0 && m < 100) {
        this.trackFont.draw(ctx, `${m}M`, mx, 128, '#ffffff', 1, 'center');
      } else if (m === 100) {
        this.trackFont.draw(ctx, 'FINISH', mx, 128, '#edf171', 1, 'center');
        // Finish tape ribbon
        ctx.fillStyle = '#813338';
        ctx.fillRect(mx, 146, 2, 20);
      }
    }

    // 3. Draw Computer Pacer (Upper Lane, real track_sprites_p2.png) & Player (Lower Lane, track_sprites_p1.png)
    const pacerScreenX = 38 + this.pacerDist * PX_PER_M - camX;
    const playerScreenX = 38 + this.playerDist * PX_PER_M - camX;
    const inBlocks = this.phase === 'marks' || this.phase === 'set' || this.phase === 'intro';

    if (pacerScreenX > -32 && pacerScreenX < 336) {
      this.drawSprinter(ctx, this.assets.images.trackSpritesP2, pacerScreenX, 86, this.pacerSpeed, this.pacerStride, inBlocks);
    }
    this.drawSprinter(ctx, this.assets.images.trackSpritesP1, playerScreenX, 134, this.playerSpeed, this.stridePhase, inBlocks);

    // 4. Authentic Top-Right Black Scoreboard Timer (inside the real C64 scoreboard rectangle!)
    const shownTime = this.phase === 'finished' ? this.finalTime : this.raceTime;
    this.trackFont.draw(ctx, `${shownTime.toFixed(2)}`, 240, 8, '#edf171', 1, 'center');

    // Left sky status (contestant + WR)
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 6, 5, 22, 11);
    this.font.draw(ctx, this.contestant.name, 32, 6, '#000000', 1, 'left');
    this.font.draw(ctx, `WR:${this.worldRecordSec.toFixed(2)}`, 6, 19, '#2e2c9b', 1, 'left');

    // 5. Bottom Black C64 HUD Bar (y=184..200) — Speedometer + Waggle Rhythm Cue
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);

    if (this.phase === 'running') {
      // Progress bar & speed bar
      this.font.draw(ctx, `${Math.min(100, Math.floor(this.playerDist))}M`, 8, 188, '#75cec8', 1, 'left');
      // Speed meter
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(58, 189, 100, 6);
      const spdFill = Math.round((this.playerSpeed / 11.15) * 100);
      ctx.fillStyle = this.stumbleTimer > 0 ? '#813338' : spdFill > 80 ? '#a9ff9f' : '#edf171';
      ctx.fillRect(58, 189, spdFill, 6);
      // Alternating Left/Right visual prompt
      const nextSide = this.lastWaggleSide === 'L' ? 'RIGHT >' : '< LEFT';
      this.font.draw(ctx, nextSide, 240, 188, '#edf171', 1, 'center');
    } else if (this.phase === 'marks') {
      this.font.draw(ctx, 'ON YOUR MARK...', 160, 188, '#edf171', 1, 'center');
    } else if (this.phase === 'set') {
      this.font.draw(ctx, 'GET SET! (WAIT FOR GUN)', 160, 188, '#c46c71', 1, 'center');
    } else if (this.phase === 'false_start') {
      this.font.draw(
        ctx,
        this.falseStarts >= 2 ? 'DISQUALIFIED!' : 'FALSE START! TRY AGAIN',
        160,
        188,
        '#c46c71',
        1,
        'center'
      );
    } else if (this.phase === 'finished') {
      this.font.draw(
        ctx,
        this.isNewWR ? `NEW WORLD RECORD! ${this.finalTime.toFixed(2)}S` : `TIME: ${this.finalTime.toFixed(2)}S - PRESS FIRE`,
        160,
        188,
        '#a9ff9f',
        1,
        'center'
      );
    } else {
      this.font.draw(ctx, 'PRESS FIRE TO ENTER BLOCKS', 160, 188, '#edf171', 1, 'center');
    }

    // Intro instruction overlay
    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.80)';
      ctx.fillRect(26, 42, 268, 114);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(27, 43, 266, 112);

      this.font.draw(ctx, '100M DASH', 160, 52, '#edf171', 1, 'center');
      this.font.draw(ctx, `SPIELER: ${this.contestant.name}`, 160, 68, '#75cec8', 1, 'center');
      this.font.draw(ctx, '1. WARTE AUF DEN STARTSCHUSS', 160, 86, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2. RHYTHMISCH LINKS / RECHTS', 160, 99, '#ffffff', 1, 'center');
      this.font.draw(ctx, '   RUETTELN (STICK ODER PADS)', 160, 111, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE / KLICK TO START', 160, 134, '#edf171', 1, 'center');
    }
  }
}
