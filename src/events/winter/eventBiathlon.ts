import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { InputManager } from '../../engine/input';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

/**
 * BIATHLON (Winter Games Module 03: $1000-$CFFF).
 * Uses 100% genuine extracted winter/biathlon_bg.png WITH its authentic bottom HUD
 * (SPEED | TIME | HIT | MISS | SHOTS 20 | PULSE 60) populated live!
 * Cross-country skiing (LEFT/RIGHT stride raises PULSE) + 4 shooting stops x 5 targets = 20 shots!
 * High PULSE makes your rifle aim sway harder — authentic 1985 Epyx Biathlon!
 */
export class EventBiathlon implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private inputMgr: InputManager;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordSec = 135.0; // 2:15.0

  private phase: 'intro' | 'skiing' | 'shooting' | 'finished' = 'intro';
  private timer = 0;
  private courseTime = 0;

  // Course: 4 segments x 250m = 1000m (each 250m ends at a 5-target Shooting Range!)
  private distM = 0;
  private nextRangeAt = 250;
  private speed = 0; // 0..100 display
  private pulse = 60; // 60..180 BPM!
  private lastStride: 'L' | 'R' | null = null;
  private skiAnim = 0;

  // Shooting Range state (5 flip-down targets x 4 stops = 20 shots total)
  private totalHits = 0;
  private totalMisses = 0;
  private shotsLeft = 20;
  private rangeTargets = [false, false, false, false, false];
  private rangeShotIdx = 0; // 0..4
  private sightY = 0; // Sway amplitude driven by PULSE!
  private swayPhase = 0;
  private rangeMsg = '';
  private rangeMsgTimer = 0;

  private finalTime = 0;
  private isNewWR = false;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    inputMgr: InputManager,
    onFinish: (result: EventResult) => void,
    onAbort: () => void
  ) {
    this.assets = assets;
    this.font = font;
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
    this.timer = 0;
    this.courseTime = 0;
    this.distM = 0;
    this.nextRangeAt = 250;
    this.speed = 0;
    this.pulse = 60;
    this.lastStride = null;
    this.skiAnim = 0;
    this.totalHits = 0;
    this.totalMisses = 0;
    this.shotsLeft = 20;
    this.rangeTargets = [false, false, false, false, false];
    this.rangeShotIdx = 0;
    this.rangeMsg = '';
    this.rangeMsgTimer = 0;
    this.audio.stopMusic();
    this.console.showLoadWinterModule('03', 'BIATHLON ($1000)', '$1000-$A05F');
    this.inputMgr.setPadMode('waggle');
  }

  public exit(): void {
    this.inputMgr.setPadMode('stick');
  }

  public static formatTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
  }

  private terrainGrade(): 'FLAT' | 'UPHILL' | 'DOWNHILL' {
    const seg = Math.floor(this.distM / 62.5) % 4;
    if (seg === 1) return 'UPHILL';
    if (seg === 2) return 'DOWNHILL';
    return 'FLAT';
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (this.rangeMsgTimer > 0) this.rangeMsgTimer -= dt;

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    if (this.phase === 'intro') {
      if (this.timer > 0.25 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('gunshot');
        this.phase = 'skiing';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'skiing') {
      this.courseTime += dt * 1.45;
      const grade = this.terrainGrade();

      // Authentic diagonal ski stride: alternate LEFT <-> RIGHT (harder uphill, free speed downhill with DOWN tuck!)
      if ((input.leftPressed && this.lastStride !== 'L') || (input.rightPressed && this.lastStride !== 'R')) {
        this.lastStride = input.leftPressed ? 'L' : 'R';
        const gain = grade === 'UPHILL' ? 11 : 16;
        this.speed = Math.min(100, this.speed + gain);
        this.pulse = Math.min(180, this.pulse + (grade === 'UPHILL' ? 5.2 : 3.2));
        this.skiAnim += 0.6;
        this.audio.playSfx('ski');
      } else if (grade === 'DOWNHILL' && input.down) {
        this.speed = Math.min(95, this.speed + 26 * dt);
        this.pulse = Math.max(60, this.pulse - 14 * dt);
      }

      // Snow friction & heart rate recovery when gliding
      const drag = grade === 'UPHILL' ? 28 : grade === 'DOWNHILL' ? 6 : 18;
      this.speed = Math.max(8, this.speed - drag * dt);
      this.pulse = Math.max(60, this.pulse - 11 * dt);

      // Advance along trail (1000m total)
      const ms = (this.speed / 100) * 18.5;
      this.distM += ms * dt;
      this.skiAnim += ms * dt * 0.45;

      // Enter Shooting Range every 250m!
      if (this.distM >= this.nextRangeAt && this.shotsLeft > 0) {
        this.distM = this.nextRangeAt;
        this.speed = 0;
        this.phase = 'shooting';
        this.rangeTargets = [false, false, false, false, false];
        this.rangeShotIdx = 0;
        this.swayPhase = 0;
        this.rangeMsg = `RANGE ${this.nextRangeAt / 250}/4 - AIM & FIRE!`;
        this.rangeMsgTimer = 1.6;
        this.audio.playSfx('beep');
      }
      return;
    }

    if (this.phase === 'shooting') {
      this.courseTime += dt * 1.45;
      // Heartbeat gradually calms down while resting on the mat — waiting costs seconds, shooting fast is shaky!
      this.pulse = Math.max(60, this.pulse - 13 * dt);
      const bpmHz = this.pulse / 60;
      this.swayPhase += dt * bpmHz * Math.PI * 2;
      // Vertical rifle sway proportional to pulse above 60 BPM!
      const swayAmp = 4 + ((this.pulse - 60) / 120) * 26;
      this.sightY = Math.sin(this.swayPhase) * swayAmp;

      if (input.firePressed || input.pointerTap) {
        this.shotsLeft = Math.max(0, this.shotsLeft - 1);
        this.audio.playSfx('rifle');

        const hit = Math.abs(this.sightY) <= 8.5;
        if (hit) {
          this.rangeTargets[this.rangeShotIdx] = true;
          this.totalHits++;
          this.audio.playSfx('clayHit');
          this.rangeMsg = 'HIT!';
        } else {
          this.totalMisses++;
          this.courseTime += 5.0; // +5s Olympic Biathlon penalty!
          this.audio.playSfx('fail');
          this.rangeMsg = 'MISS! (+5.0S PENALTY)';
        }
        this.rangeMsgTimer = 0.85;
        this.rangeShotIdx++;

        if (this.rangeShotIdx >= 5) {
          this.nextRangeAt += 250;
          if (this.nextRangeAt > 1000) {
            this.finalTime = Math.round(this.courseTime * 10) / 10;
            this.isNewWR = this.finalTime < this.worldRecordSec;
            this.phase = 'finished';
            this.timer = 0;
            this.audio.playSfx('cheer');
          } else {
            this.phase = 'skiing';
          }
        }
      }
      return;
    }

    if (this.phase === 'finished') {
      if (this.timer > 1.0 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalTime,
          displayText: EventBiathlon.formatTime(this.finalTime),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Biathlon Forest & Authentic Bottom HUD Bitmap ($A000)
    ctx.drawImage(this.assets.images.winterBiathlonBg, 0, 0);

    // 2. Trail / Skier OR Shooting Range View inside the main viewport (y=0..164)
    if (this.phase === 'skiing' || this.phase === 'intro' || this.phase === 'finished') {
      const grade = this.terrainGrade();
      // Course progress mini-bar & grade indicator at top
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(6, 5, 308, 20);
      const country = this.assets.rom.countries[this.contestant.countryId];
      ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 10, 9, 18, 9);
      this.font.draw(ctx, `${Math.floor(this.distM)}/1000M`, 34, 11, '#edf171', 1, 'left');
      this.font.draw(ctx, `TERRAIN: ${grade}`, 308, 11, grade === 'UPHILL' ? '#c46c71' : '#a9ff9f', 1, 'right');

      // Animated real skier sprite skiing along the snowy trail!
      const strideIdx = [0, 3, 4, 8][Math.floor(this.skiAnim) % 4];
      const bobY = Math.sin(this.skiAnim * 2) * 2;
      ctx.drawImage(
        this.assets.images.winterSkiJumpSprites,
        strideIdx * 24,
        0,
        24,
        21,
        148,
        Math.round(130 + bobY),
        24,
        21
      );
    } else if (this.phase === 'shooting') {
      // Authentic 5-Target Biathlon Shooting Range Box!
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(24, 22, 272, 126);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(25, 23, 270, 124);

      this.font.draw(ctx, `SHOOTING RANGE ${this.nextRangeAt / 250}/4`, 160, 30, '#edf171', 1, 'center');
      this.font.draw(ctx, this.rangeMsg || 'FIRE WHEN CROSSHAIR CENTERED', 160, 44, '#75cec8', 1, 'center');

      // 5 Classic Biathlon Flip Targets (Black = Unhit, White = Hit!)
      for (let i = 0; i < 5; i++) {
        const tx = 66 + i * 47;
        const ty = 92;
        ctx.fillStyle = '#b2b2b2';
        ctx.fillRect(tx - 16, ty - 16, 32, 32);
        ctx.fillStyle = this.rangeTargets[i] ? '#ffffff' : '#000000';
        ctx.beginPath();
        ctx.arc(tx, ty, 11, 0, Math.PI * 2);
        ctx.fill();
        if (i === this.rangeShotIdx) {
          // Active target indicator + swaying rifle crosshair!
          ctx.strokeStyle = '#edf171';
          ctx.strokeRect(tx - 17, ty - 17, 34, 34);
          const cy = Math.round(ty + this.sightY);
          ctx.strokeStyle = '#c46c71';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(tx, cy, 8, 0, Math.PI * 2);
          ctx.moveTo(tx - 12, cy);
          ctx.lineTo(tx + 12, cy);
          ctx.moveTo(tx, cy - 12);
          ctx.lineTo(tx, cy + 12);
          ctx.stroke();
        }
      }

      this.font.draw(ctx, 'WARTE BIS PULS RUHIG -> FIRE!', 160, 134, '#a9ff9f', 1, 'center');
    }

    // 3. Populate the EXACT Original 1985 Biathlon Bottom HUD Boxes on winter_biathlon_bg.png!
    // Clear inner numeric cells cleanly (y=177..188) and draw crisp live C64 readouts!
    ctx.fillStyle = '#000000';
    ctx.fillRect(8, 177, 64, 10);   // SPEED
    ctx.fillRect(76, 177, 60, 10);  // TIME
    ctx.fillRect(140, 177, 28, 10); // HIT
    ctx.fillRect(172, 177, 32, 10); // MISS
    ctx.fillRect(212, 177, 36, 10); // SHOTS
    ctx.fillRect(254, 177, 36, 10); // PULSE

    // SPEED bar
    ctx.fillStyle = '#a9ff9f';
    ctx.fillRect(10, 179, Math.round((this.speed / 100) * 60), 6);
    // TIME
    this.font.draw(ctx, EventBiathlon.formatTime(this.courseTime), 106, 178, '#edf171', 1, 'center');
    // HIT / MISS / SHOTS / PULSE
    this.font.draw(ctx, String(this.totalHits).padStart(2, '0'), 154, 178, '#a9ff9f', 1, 'center');
    this.font.draw(ctx, String(this.totalMisses).padStart(2, '0'), 188, 178, '#c46c71', 1, 'center');
    this.font.draw(ctx, String(this.shotsLeft).padStart(2, '0'), 230, 178, '#edf171', 1, 'center');
    this.font.draw(ctx, String(Math.round(this.pulse)), 272, 178, this.pulse > 130 ? '#c46c71' : '#edf171', 1, 'center');

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(18, 34, 284, 122);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(19, 35, 282, 120);
      this.font.draw(ctx, 'BIATHLON (1000M + 20 SCHUSS)', 160, 44, '#edf171', 1, 'center');
      this.font.draw(ctx, 'LINKS/RECHTS = SKILANGLAUF', 160, 62, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'HOHER PULS = WAFFE WACKELT!', 160, 78, '#c46c71', 1, 'center');
      this.font.draw(ctx, 'SCHIESSSTAND: RUHIG ZIELEN + FIRE', 160, 94, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'FEHLSCHUSS = +5 SEK STRAFE', 160, 110, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE / KLICK TO START', 160, 134, '#edf171', 1, 'center');
    }

    if (this.phase === 'finished') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(42, 46, 236, 84);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(43, 47, 234, 82);
      this.font.draw(ctx, 'BIATHLON FINISH!', 160, 56, '#edf171', 1, 'center');
      this.font.draw(ctx, `TIME: ${EventBiathlon.formatTime(this.finalTime)}`, 160, 74, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, `HITS: ${this.totalHits}/20  MISS: ${this.totalMisses}`, 160, 90, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE TO CONTINUE', 160, 110, '#ffffff', 1, 'center');
    }
  }
}
