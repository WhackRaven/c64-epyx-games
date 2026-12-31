import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

/**
 * SKI JUMP (Winter Games Module 05: $1000-$CFFF).
 * Uses 100% genuine extracted winter/skijump_bg.png (Alps jump tower)
 * and all 12 genuine winter/skijump_sprites.png (crouch, in-run, V-flight, crash, telemark landing!).
 * Authentic 2-jump total scoring matching ROM strings: DISTANCE - METERS, DISTANCE POINTS, STYLE POINTS, TOTAL POINTS!
 * World Record: 218.3 (M. PLATE from WINTER GAMES-HI!).
 */
export class EventSkiJump implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordPts = 218.3;

  private jumpNum = 1; // 1..2
  private totalPts = 0;
  private phase: 'intro' | 'gate' | 'inrun' | 'flight' | 'result' = 'intro';
  private timer = 0;

  // In-run along exact ramp geometry on skijump_bg.png: top (38, 22) -> takeoff lip (262, 142)
  private rampT = 0; // 0..1
  private takeoffQuality = 0;
  private x = 38;
  private y = 22;

  // Flight physics: balance posture (-1 = too far back, 0 = ideal aerodynamic V, +1 = nose dive!)
  private flightT = 0;
  private lean = 0;
  private windGust = 0;
  private postureScoreAcc = 0;
  private postureSamples = 0;
  private telemarkPressed = false;
  private crashed = false;

  private lastDistM = 0;
  private lastDistPts = 0;
  private lastStylePts = 0;
  private lastJumpPts = 0;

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
    this.jumpNum = 1;
    this.totalPts = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.resetJump();
    this.audio.stopMusic();
    this.console.showLoadWinterModule('05', 'SKI JUMP ($1000)', '$1000-$7BBF');
  }

  private resetJump(): void {
    this.rampT = 0;
    this.takeoffQuality = 0;
    this.x = 38;
    this.y = 22;
    this.flightT = 0;
    this.lean = 0;
    this.windGust = (Math.random() - 0.5) * 0.9;
    this.postureScoreAcc = 0;
    this.postureSamples = 0;
    this.telemarkPressed = false;
    this.crashed = false;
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
        this.resetJump();
        this.phase = 'gate';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'gate') {
      if (this.timer > 0.2 && (input.firePressed || input.rightPressed || input.pointerTap)) {
        this.audio.playSfx('ski');
        this.phase = 'inrun';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'inrun') {
      // Accelerate down the icy jump ramp!
      const speed = 0.28 + this.rampT * 0.55;
      this.rampT += speed * dt;
      // Ramp curve on skijump_bg.png: (38, 22) -> (260, 140)
      this.x = 38 + this.rampT * 224;
      this.y = 22 + Math.pow(this.rampT, 1.08) * 118;

      if (Math.random() < 0.14) this.audio.playSfx('ski');

      // Press FIRE or UP right at the takeoff lip (rampT 0.85..1.0)!
      if (input.firePressed || input.upPressed || input.pointerTap) {
        if (this.rampT >= 0.72) {
          const err = Math.abs(this.rampT - 0.96);
          this.takeoffQuality = Math.max(0.25, 1.0 - err * 4.2);
          this.startFlight();
          return;
        }
      }

      if (this.rampT >= 1.02) {
        // Late takeoff off lip
        this.takeoffQuality = 0.35;
        this.startFlight();
      }
      return;
    }

    if (this.phase === 'flight') {
      this.flightT += dt;
      // Dynamic alpine wind gusts try to tilt skis back or nose-down
      this.windGust += (Math.random() - 0.5) * 1.6 * dt;
      this.windGust = Math.max(-1.1, Math.min(1.1, this.windGust));

      // Player balances skis with LEFT/UP (tips up) vs RIGHT/DOWN (lean forward)
      let steer = 0;
      if (input.left || input.up) steer -= 1.65;
      if (input.right || input.down) steer += 1.65;

      this.lean += (this.windGust * 0.65 + steer) * dt;
      this.lean = Math.max(-1.35, Math.min(1.35, this.lean));

      // Ideal aerodynamic V-lean is close to 0.0 (-0.28..+0.28)
      const q = Math.max(0, 1 - Math.abs(this.lean) * 1.15);
      this.postureScoreAcc += q;
      this.postureSamples++;

      // Flight duration scales with takeoff quality & average posture (2.1s..3.2s)
      const totalFlightDur = 1.9 + this.takeoffQuality * 1.15;
      const frac = Math.min(1, this.flightT / totalFlightDur);
      // Close-up landing arc across the snow hill (x=42..282, y=38..164)
      this.x = 42 + frac * 240;
      this.y = 38 + Math.pow(frac, 1.35) * 124 - Math.sin(frac * Math.PI) * 26 * this.takeoffQuality;

      // Press FIRE right before landing (frac > 0.78) for Telemark Landing!
      if (frac > 0.76 && (input.firePressed || input.downPressed || input.pointerTap)) {
        this.telemarkPressed = true;
      }

      if (frac >= 1.0) {
        this.finishJump();
      }
      return;
    }

    if (this.phase === 'result') {
      if (this.timer > 1.1 && (input.firePressed || input.pointerTap)) {
        if (this.jumpNum === 1) {
          this.jumpNum = 2;
          this.resetJump();
          this.phase = 'gate';
          this.timer = 0;
        } else {
          const rounded = Math.round(this.totalPts * 10) / 10;
          this.onFinish({
            contestantId: this.contestant.id,
            value: rounded,
            displayText: rounded.toFixed(1),
            newWorldRecord: rounded > this.worldRecordPts,
          });
        }
      }
    }
  }

  private startFlight(): void {
    this.audio.playSfx('polePlant');
    this.phase = 'flight';
    this.flightT = 0;
    this.lean = (Math.random() - 0.5) * 0.25;
    this.postureScoreAcc = 0;
    this.postureSamples = 0;
    this.telemarkPressed = false;
  }

  private finishJump(): void {
    const avgPosture = this.postureSamples > 0 ? this.postureScoreAcc / this.postureSamples : 0.5;
    this.crashed = Math.abs(this.lean) > 0.88;

    // Authentic 90m K-point Olympic Ski Jump scoring (100-125m jumps -> ~95..120 pts per jump -> ~218.3 WR!)
    const dist = 54 + this.takeoffQuality * 36 + avgPosture * 34 - (this.crashed ? 12 : 0);
    this.lastDistM = Math.round(dist * 2) / 2;
    this.lastDistPts = Math.round(Math.max(10, 60 + (this.lastDistM - 78) * 1.4) * 10) / 10;

    if (this.crashed) {
      this.lastStylePts = 12.0;
      this.audio.playSfx('fail');
    } else {
      const styleBase = 34 + avgPosture * 19 + (this.telemarkPressed ? 5.5 : 0) - Math.abs(this.lean) * 10;
      this.lastStylePts = Math.round(Math.max(18, Math.min(58.5, styleBase)) * 10) / 10;
      this.audio.playSfx(this.lastDistM >= 95 ? 'cheer' : 'beep');
    }

    this.lastJumpPts = Math.round((this.lastDistPts + this.lastStylePts) * 10) / 10;
    this.totalPts = Math.round((this.totalPts + this.lastJumpPts) * 10) / 10;
    this.phase = 'result';
    this.timer = 0;
  }

  private drawJumperSprite(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number): void {
    ctx.drawImage(this.assets.images.winterSkiJumpSprites, idx * 24, 0, 24, 21, Math.round(x - 12), Math.round(y - 14), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Ski Jump Tower & Alps Bitmap ($A000)
    ctx.drawImage(this.assets.images.winterSkiJumpBg, 0, 0);

    // 2. Real Ski Jumper Sprites ($8700, 12 crisp frames!)
    if (this.phase === 'gate' || this.phase === 'intro') {
      this.drawJumperSprite(ctx, 2, 38, 22); // Gate crouch
    } else if (this.phase === 'inrun') {
      this.drawJumperSprite(ctx, 4, this.x, this.y); // Aerodynamic in-run crouch on slope!
      // Takeoff lip highlight
      ctx.fillStyle = this.rampT > 0.82 ? '#edf171' : '#813338';
      ctx.fillRect(254, 144, 12, 4);
    } else if (this.phase === 'flight') {
      // Darken background slightly and draw snowy landing slope guide + real aerial pose!
      let pose = 3; // Ideal forward aerodynamic lean!
      if (this.lean < -0.55) pose = 10; // Leaning too far back
      else if (this.lean < -0.22) pose = 9;
      else if (this.lean > 0.55) pose = 5; // Nose-diving too far forward
      else if (this.lean > 0.22) pose = 6;
      if (this.telemarkPressed) pose = 8;
      this.drawJumperSprite(ctx, pose, this.x, this.y);

      // Authentic Balance Posture Gauge (top-right)
      ctx.fillStyle = 'rgba(0,0,0,0.78)';
      ctx.fillRect(194, 8, 118, 28);
      this.font.draw(ctx, 'BALANCE', 253, 11, '#75cec8', 1, 'center');
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(204, 23, 98, 8);
      // Sweet spot green center
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(241, 23, 24, 8);
      // Live jumper posture marker
      const markerX = Math.round(253 + (this.lean / 1.35) * 46);
      ctx.fillStyle = Math.abs(this.lean) < 0.35 ? '#edf171' : '#c46c71';
      ctx.fillRect(markerX - 2, 21, 5, 12);
    } else if (this.phase === 'result') {
      this.drawJumperSprite(ctx, this.crashed ? 7 : 1, 272, 162);
    }

    // 3. Top-Left Contestant Box
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(6, 6, 164, 22);
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 10, 10, 18, 9);
    this.font.draw(ctx, `${this.contestant.name.slice(0, 8)} #${this.jumpNum}/2`, 32, 12, '#edf171', 1, 'left');

    // 4. Authentic ROM Ski Jump Score Card (matches exact strings in winter1_SKI_JUMP $15A1!)
    if (this.phase === 'result') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(36, 40, 248, 112);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(37, 41, 246, 110);

      this.font.draw(ctx, this.crashed ? 'CRASH LANDING!' : 'SKI JUMP SCORE', 160, 49, this.crashed ? '#c46c71' : '#edf171', 1, 'center');
      this.font.draw(ctx, `DISTANCE - ${this.lastDistM.toFixed(1)} METERS`, 160, 68, '#ffffff', 1, 'center');
      this.font.draw(ctx, `DISTANCE POINTS: ${this.lastDistPts.toFixed(1)}`, 160, 84, '#75cec8', 1, 'center');
      this.font.draw(ctx, `STYLE POINTS:    ${this.lastStylePts.toFixed(1)}`, 160, 98, '#75cec8', 1, 'center');
      this.font.draw(ctx, `TOTAL POINTS:   ${this.totalPts.toFixed(1)}`, 160, 116, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE TO CONTINUE', 160, 136, '#edf171', 1, 'center');
    }

    // 5. Intro Overlay
    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(20, 38, 280, 122);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 39, 278, 120);
      this.font.draw(ctx, 'SKI JUMP (2 SPRUENGE)', 160, 48, '#edf171', 1, 'center');
      this.font.draw(ctx, `SPRINGER: ${this.contestant.name}`, 160, 64, '#75cec8', 1, 'center');
      this.font.draw(ctx, '1. FIRE AM ABSPRUNG-TISCH', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2. IM FLUG: LINKS/RECHTS BALANC.', 160, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, '3. VOR LANDUNG: FIRE (TELEMARK)', 160, 110, '#ffffff', 1, 'center');
      this.font.draw(ctx, `WR: ${this.worldRecordPts.toFixed(1)} PTS - PRESS FIRE`, 160, 134, '#edf171', 1, 'center');
    }

    // Bottom HUD
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 186, 320, 14);
    if (this.phase === 'gate') {
      this.font.draw(ctx, 'READY AT GATE - PRESS FIRE!', 160, 189, '#edf171', 1, 'center');
    } else if (this.phase === 'inrun') {
      this.font.draw(ctx, this.rampT > 0.8 ? 'JETZT ABSPRINGEN: FIRE!' : 'ANFAHRT -> KANTE: FIRE', 160, 189, this.rampT > 0.8 ? '#edf171' : '#ffffff', 1, 'center');
    } else if (this.phase === 'flight') {
      this.font.draw(ctx, this.flightT > 1.7 ? 'TELEMARK LANDUNG: FIRE!' : 'L/R = BALANCE IN DER MITTE!', 160, 189, '#a9ff9f', 1, 'center');
    } else {
      this.font.draw(ctx, `SKI JUMP - TOTAL: ${this.totalPts.toFixed(1)} PTS`, 160, 189, '#75cec8', 1, 'center');
    }
  }
}
