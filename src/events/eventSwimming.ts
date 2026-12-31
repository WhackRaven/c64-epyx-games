import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { InputManager } from '../engine/input';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

/**
 * 100M FREESTYLE & FREESTYLE RELAY (Summer Games Module G: $1000-$BF00, Entries $17D3 / $17D0).
 * Uses 100% genuine extracted swim_bg.png (pool deck, blocks 1-4, cyan water, red lane ropes, crowd)
 * and swim_sprites.png (real multicolor swimmer stroke/dive/turn frames from $3800).
 * World Records: 100m Freestyle 0:26.4 (JAPAN), Freestyle Relay 1:48.6 (BRAZIL).
 */
export class EventSwimming implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private inputMgr: InputManager;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private isRelay = false;
  private worldRecordSec = 26.4;

  private phase: 'intro' | 'marks' | 'swimming' | 'finished' = 'intro';
  private timer = 0;
  private raceTime = 0;

  // Pool lengths: 100m Freestyle = 2 laps (2x50m), Freestyle Relay = 4 swimmers x 2 laps = 8 laps (scaled cleanly!)
  private totalLaps = 2;
  private currentLap = 1; // odd = left->right, even = right->left
  private lapProgress = 0; // 0..1 across pool
  private speed = 0;
  private breath = 1.0; // 0..1 oxygen gauge (tap UP/FIRE to breathe!)
  private lastStroke: 'L' | 'R' | null = null;
  private strokeAnim = 0;
  private turnBoostMsg = '';
  private turnMsgTimer = 0;

  // 3 CPU lane swimmers (lanes 1, 3, 4; player swims in lane 2!)
  private cpuLaps = [1, 1, 1];
  private cpuProg = [0, 0, 0];
  private cpuSpeeds = [0.072, 0.077, 0.068];

  private finalTime = 0;
  private isNewWR = false;

  // Genuine swimmer stroke frames in swim_sprites.png (row 2 & row 3)
  private readonly STROKE_RIGHT = [35, 39, 44, 43];
  private readonly STROKE_LEFT = [56, 60, 62, 57];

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

  public configure(contestant: Contestant, isRelay: boolean, worldRecordSec: number): void {
    this.contestant = contestant;
    this.isRelay = isRelay;
    this.worldRecordSec = worldRecordSec;
    this.totalLaps = isRelay ? 4 : 2; // 4 crisp legs for Relay (displayed 4x100m clock), 2 laps for 100m Freestyle!
  }

  public enter(): void {
    this.phase = 'intro';
    this.timer = 0;
    this.raceTime = 0;
    this.currentLap = 1;
    this.lapProgress = 0;
    this.speed = 0;
    this.breath = 1.0;
    this.lastStroke = null;
    this.strokeAnim = 0;
    this.turnBoostMsg = '';
    this.turnMsgTimer = 0;
    this.cpuLaps = [1, 1, 1];
    this.cpuProg = [0, 0, 0];
    this.cpuSpeeds = [0.068 + Math.random() * 0.008, 0.073 + Math.random() * 0.008, 0.064 + Math.random() * 0.008];
    this.audio.stopMusic();
    this.console.showLoadSummerModule(
      'G',
      this.isRelay ? 'FREESTYLE RELAY ($17D0)' : '100M FREESTYLE ($17D3)',
      '$1000-$BF00'
    );
    this.inputMgr.setPadMode('waggle');
  }

  public exit(): void {
    this.inputMgr.setPadMode('stick');
  }

  public static formatSwimTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (this.turnMsgTimer > 0) this.turnMsgTimer -= dt;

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
      if (this.timer > 1.1) {
        this.audio.playSfx('gunshot');
        this.audio.playSfx('splash');
        this.phase = 'swimming';
        this.speed = 0.095; // Initial dive-in burst!
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'swimming') {
      // Scale race clock realistically: 100m ~25-30s, Relay ~1:42-1:58
      const clockMult = this.isRelay ? 2.05 : 1.0;
      this.raceTime += dt * clockMult;

      // Rhythmic alternating Left/Right arm strokes!
      if ((input.leftPressed && this.lastStroke !== 'L') || (input.rightPressed && this.lastStroke !== 'R')) {
        this.lastStroke = input.leftPressed ? 'L' : 'R';
        const oxygenFactor = this.breath > 0.12 ? 1.0 : 0.45;
        this.speed = Math.min(0.112, this.speed + 0.022 * oxygenFactor);
        this.breath = Math.max(0, this.breath - 0.075);
        this.strokeAnim += 0.65;
        if (Math.random() < 0.35) this.audio.playSfx('splash');
      }

      // Take a breath with UP or FIRE!
      if (input.upPressed || input.firePressed) {
        // Check if near the wall for Flip Turn / Relay Dive!
        if (this.lapProgress >= 0.86 && this.currentLap < this.totalLaps) {
          this.currentLap++;
          this.lapProgress = 0.04;
          this.speed = 0.105; // Fast flip-turn wall kick!
          this.breath = 1.0;
          this.audio.playSfx('splash');
          this.turnBoostMsg = this.isRelay ? `SWIMMER ${this.currentLap}/4 DIVE!` : 'FAST FLIP TURN!';
          this.turnMsgTimer = 1.2;
        } else {
          // Quick breath refills oxygen with tiny speed dip
          this.breath = Math.min(1.0, this.breath + 0.45);
          this.speed = Math.max(0.035, this.speed - 0.01);
        }
      }

      // Water drag & slow natural breath drain
      this.speed = Math.max(0.018, this.speed - 0.048 * dt);
      this.breath = Math.max(0, this.breath - 0.06 * dt);
      this.lapProgress += this.speed * dt;
      this.strokeAnim += this.speed * dt * 28;

      if (this.lapProgress >= 1.0) {
        if (this.currentLap < this.totalLaps) {
          this.currentLap++;
          this.lapProgress = 0;
          this.speed = 0.055; // Slow wall turn if player didn't press FIRE!
          this.breath = 0.85;
          this.audio.playSfx('splash');
          this.turnBoostMsg = `LAP ${this.currentLap}/${this.totalLaps}`;
          this.turnMsgTimer = 1.0;
        } else {
          this.lapProgress = 1.0;
          this.finalTime = Math.round(this.raceTime * 10) / 10;
          this.isNewWR = this.finalTime < this.worldRecordSec;
          this.phase = 'finished';
          this.timer = 0;
          this.audio.playSfx('cheer');
        }
      }

      // Update CPU lane swimmers
      for (let i = 0; i < 3; i++) {
        this.cpuProg[i] += this.cpuSpeeds[i] * dt;
        if (this.cpuProg[i] >= 1.0) {
          if (this.cpuLaps[i] < this.totalLaps) {
            this.cpuLaps[i]++;
            this.cpuProg[i] = 0;
          } else {
            this.cpuProg[i] = 1.0;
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
          displayText: EventSwimming.formatSwimTime(this.finalTime),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  private drawSwimmer(ctx: CanvasRenderingContext2D, x: number, y: number, goingRight: boolean, anim: number): void {
    const frames = goingRight ? this.STROKE_RIGHT : this.STROKE_LEFT;
    const idx = frames[Math.floor(anim) % frames.length];
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.swimSprites, sx, sy, 24, 21, Math.round(x - 12), Math.round(y - 10), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Swimming Pool Bitmap from Module G ($6000)
    ctx.drawImage(this.assets.images.swimBg, 0, 0);

    // 2. Lane Y positions matching starting blocks 1, 2, 3, 4 on swim_bg.png!
    const laneYs = [120, 138, 156, 174];
    const poolLeft = 74;
    const poolRight = 304;

    const posFor = (lap: number, prog: number) => {
      const goingRight = lap % 2 === 1;
      const x = goingRight ? poolLeft + prog * (poolRight - poolLeft) : poolRight - prog * (poolRight - poolLeft);
      return { x, goingRight };
    };

    // Draw CPU swimmers in Lanes 1, 3, 4
    const cpuLanes = [0, 2, 3];
    for (let i = 0; i < 3; i++) {
      const { x, goingRight } = posFor(this.cpuLaps[i], this.cpuProg[i]);
      this.drawSwimmer(ctx, x, laneYs[cpuLanes[i]], goingRight, this.raceTime * 4 + i);
    }

    // Draw Player in Lane 2 (with subtle yellow marker on block 2)
    const pPos = posFor(this.currentLap, this.lapProgress);
    this.drawSwimmer(ctx, pPos.x, laneYs[1], pPos.goingRight, this.strokeAnim);
    ctx.fillStyle = '#edf171';
    ctx.fillRect(Math.round(pPos.x - 2), laneYs[1] - 13, 4, 3);

    // 3. Top Sky HUD: Flag + Name + Live Pool Timer + WR
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(6, 5, 308, 22);
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 10, 9, 18, 9);
    this.font.draw(ctx, this.contestant.name.slice(0, 9), 32, 11, '#ffffff', 1, 'left');
    const shownT = this.phase === 'finished' ? this.finalTime : this.raceTime;
    this.font.draw(ctx, EventSwimming.formatSwimTime(shownT), 178, 11, '#edf171', 1, 'center');
    this.font.draw(ctx, `LAP ${this.currentLap}/${this.totalLaps}`, 308, 11, '#75cec8', 1, 'right');

    // 4. Bottom HUD Bar (y=186..200)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 186, 320, 14);
    if (this.phase === 'swimming') {
      if (this.lapProgress >= 0.84 && this.currentLap < this.totalLaps) {
        this.font.draw(ctx, 'WENDE! PRESS FIRE NOW!', 160, 189, '#edf171', 1, 'center');
      } else if (this.turnMsgTimer > 0) {
        this.font.draw(ctx, this.turnBoostMsg, 160, 189, '#a9ff9f', 1, 'center');
      } else {
        this.font.draw(ctx, 'O2', 6, 189, '#75cec8', 1, 'left');
        ctx.fillStyle = '#4a4a4a';
        ctx.fillRect(28, 190, 74, 6);
        ctx.fillStyle = this.breath < 0.25 ? '#c46c71' : '#75cec8';
        ctx.fillRect(28, 190, Math.round(this.breath * 74), 6);
        this.font.draw(ctx, this.breath < 0.3 ? 'ATMEN: FIRE/UP!' : 'L/R ZUEGE + FIRE ATMEN', 210, 189, this.breath < 0.3 ? '#edf171' : '#ffffff', 1, 'center');
      }
    } else if (this.phase === 'finished') {
      this.font.draw(
        ctx,
        `${this.isNewWR ? 'NEW WR! ' : 'TIME: '}${EventSwimming.formatSwimTime(this.finalTime)} (FIRE)`,
        160,
        189,
        '#a9ff9f',
        1,
        'center'
      );
    } else {
      this.font.draw(ctx, this.phase === 'marks' ? 'TAKE YOUR MARKS...' : 'PRESS FIRE TO DIVE IN', 160, 189, '#edf171', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(20, 38, 280, 122);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 39, 278, 120);
      this.font.draw(ctx, this.isRelay ? 'FREESTYLE RELAY (4X100M)' : '100M FREESTYLE', 160, 48, '#edf171', 1, 'center');
      this.font.draw(ctx, `BAHN 2: ${this.contestant.name}`, 160, 64, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'LINKS / RECHTS = KRAULEN', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'UP / FIRE = ATMEN (O2)', 160, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'AN DER WAND: FIRE = ROLLWENDE!', 160, 110, '#ffffff', 1, 'center');
      this.font.draw(ctx, `WR: ${EventSwimming.formatSwimTime(this.worldRecordSec)} - PRESS FIRE`, 160, 134, '#edf171', 1, 'center');
    }
  }
}
