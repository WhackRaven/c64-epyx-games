import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { InputManager } from '../../engine/input';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

/**
 * SPEED SKATING — 500M SPLIT-SCREEN OVAL (Winter Games Module 06: $1000-$CFFF, Entry $9400).
 * Uses 100% genuine extracted winter/speed_bg.png (split-screen light-blue ice lanes)
 * and all 8 authentic 48x42 8-sprite composite skater stride frames from winter/speed_sprites.png!
 * Rhythmic LEFT / RIGHT push-strokes build top speed (mashing too fast breaks rhythm, just like 1985 Epyx!).
 * World Record: 0:27.3 (M. PLATE from WINTER GAMES-HI!).
 */
export class EventSpeedSkating implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private inputMgr: InputManager;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordSec = 27.3;

  private phase: 'intro' | 'ready' | 'set' | 'racing' | 'fault' | 'finished' = 'intro';
  private timer = 0;
  private gunDelay = 1.4;
  private raceTime = 0;

  // 500m race distance
  private readonly RACE_DIST = 500;
  private playerDist = 0;
  private playerSpeed = 0; // m/s (max ~21.0 m/s -> ~25.5s best possible!)
  private cpuDist = 0;
  private cpuSpeed = 0;
  private cpuTargetSpeed = 17.6;

  // Authentic rhythmic stride cadence (alternate LEFT / RIGHT on beat!)
  private expectedStroke: 'L' | 'R' = 'L';
  private timeSinceStroke = 0.5;
  private playerStride = 0;
  private cpuStride = 0;
  private rhythmFeedback = '';
  private rhythmTimer = 0;
  private falseStarts = 0;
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
    this.raceTime = 0;
    this.playerDist = 0;
    this.playerSpeed = 0;
    this.cpuDist = 0;
    this.cpuSpeed = 0;
    this.cpuTargetSpeed = 17.2 + Math.random() * 1.1;
    this.expectedStroke = 'L';
    this.timeSinceStroke = 0.5;
    this.playerStride = 0;
    this.cpuStride = 0;
    this.rhythmFeedback = '';
    this.rhythmTimer = 0;
    this.falseStarts = 0;
    this.finalTime = 0;
    this.isNewWR = false;

    this.inputMgr.setPadMode('waggle');
    this.console.showLoadWinterModule('06', 'SPEED SKATING (500M)', '$1000-$CFFF');
    this.audio.playSfx('beep');
  }

  public exit(): void {
    this.inputMgr.setPadMode('stick');
  }

  private fmtTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  }

  public update(dt: number, input: InputState): void {
    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    this.timer += dt;
    if (this.rhythmTimer > 0) this.rhythmTimer -= dt;

    if (this.phase === 'intro') {
      if (this.timer > 0.35 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'ready';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'ready') {
      if (this.timer >= 1.1) {
        this.phase = 'set';
        this.timer = 0;
        this.gunDelay = 0.9 + Math.random() * 1.1;
        this.audio.playSfx('beep');
      }
      return;
    }

    if (this.phase === 'set') {
      if (input.leftPressed || input.rightPressed || input.firePressed) {
        this.falseStarts++;
        this.audio.playSfx('falseStart');
        this.phase = 'fault';
        this.timer = 0;
        return;
      }
      if (this.timer >= this.gunDelay) {
        this.phase = 'racing';
        this.timer = 0;
        this.audio.playSfx('gunshot');
      }
      return;
    }

    if (this.phase === 'fault') {
      if (this.timer > 1.35) {
        if (this.falseStarts >= 2) {
          this.onFinish({
            contestantId: this.contestant.id,
            value: 999.9,
            displayText: 'FAULT',
            disqualified: true,
          });
          return;
        }
        this.phase = 'ready';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'racing') {
      this.raceTime += dt;
      this.timeSinceStroke += dt;

      // Rhythmic alternating LEFT / RIGHT skate strokes!
      // Optimal cadence is ~0.16s..0.38s per push; alternating cleanly builds speed up to 21.5 m/s!
      const pushedLeft = input.leftPressed;
      const pushedRight = input.rightPressed || (input.firePressed && this.expectedStroke === 'R');
      const pushed = pushedLeft ? 'L' : pushedRight ? 'R' : null;

      if (pushed) {
        if (pushed === this.expectedStroke) {
          this.expectedStroke = pushed === 'L' ? 'R' : 'L';
          let boost = 3.2;
          if (this.timeSinceStroke >= 0.14 && this.timeSinceStroke <= 0.40) {
            boost = 4.4; // Sweet-spot Olympic rhythm!
            this.rhythmFeedback = 'GOOD RHYTHM!';
          } else if (this.timeSinceStroke < 0.09) {
            boost = 1.6; // Slightly hurried
            this.rhythmFeedback = 'RHYTHM!';
          } else {
            this.rhythmFeedback = 'GLIDE';
          }
          this.rhythmTimer = 0.45;
          this.playerSpeed = Math.min(21.5, this.playerSpeed + boost);
          this.timeSinceStroke = 0;
          this.audio.playSfx('ice');
        } else {
          // Wrong foot slightly checks momentum
          this.playerSpeed = Math.max(0, this.playerSpeed - 0.6);
        }
      }

      // Ice glide friction (skates hold glide longer than running!)
      this.playerSpeed = Math.max(0, this.playerSpeed - (3.6 + this.playerSpeed * 0.18) * dt);
      this.playerDist += this.playerSpeed * dt;
      this.playerStride += this.playerSpeed * dt * 0.62;

      // CPU opponent smooth acceleration & glide
      const cpuAccel = this.cpuSpeed < this.cpuTargetSpeed ? 9.5 : 0;
      this.cpuSpeed = Math.min(this.cpuTargetSpeed, this.cpuSpeed + cpuAccel * dt);
      this.cpuDist = Math.min(this.RACE_DIST + 12, this.cpuDist + this.cpuSpeed * dt);
      this.cpuStride += this.cpuSpeed * dt * 0.58;

      if (this.playerDist >= this.RACE_DIST) {
        this.playerDist = this.RACE_DIST;
        this.finalTime = Math.round(this.raceTime * 10) / 10;
        this.isNewWR = this.finalTime < this.worldRecordSec;
        this.phase = 'finished';
        this.timer = 0;
        this.audio.playSfx('cheer');
      }
      return;
    }

    if (this.phase === 'finished') {
      // Let skater coast smoothly past finish
      this.playerSpeed = Math.max(0, this.playerSpeed - 12 * dt);
      this.playerStride += this.playerSpeed * dt * 0.4;
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalTime,
          displayText: this.fmtTime(this.finalTime),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  /**
   * Draws an authentic 8-sprite (2x2 x 2-layer) 48x42 Epyx Speed Skater from winter/speed_sprites.png!
   * Frame 0..7 -> base = frame * 8:
   *   ODD layer (white suit + ice shadow): TL=base+1, TR=base+5, BL=base+3, BR=base+7
   *   EVEN layer (red/blue detail/skates): TL=base+0, TR=base+4, BL=base+2, BR=base+6
   */
  private drawCompositeSkater(ctx: CanvasRenderingContext2D, frameIdx: number, x: number, y: number): void {
    const img = this.assets.images.winterSpeedSprites;
    const base = (((Math.floor(frameIdx) % 8) + 8) % 8) * 8;

    const drawPart = (spr: number, ox: number, oy: number) => {
      const col = spr % 16;
      const row = Math.floor(spr / 16);
      ctx.drawImage(img, col * 24, row * 21, 24, 21, Math.round(x + ox), Math.round(y + oy), 24, 21);
    };

    // Draw suit/shadow layer first, then color detail/outline layer seamlessly on top
    drawPart(base + 1, 0, 0);
    drawPart(base + 5, 24, 0);
    drawPart(base + 3, 0, 21);
    drawPart(base + 7, 24, 21);

    drawPart(base + 0, 0, 0);
    drawPart(base + 4, 24, 0);
    drawPart(base + 2, 0, 21);
    drawPart(base + 6, 24, 21);
  }

  private drawScrollingIceLane(
    ctx: CanvasRenderingContext2D,
    srcY: number,
    dstY: number,
    h: number,
    distM: number
  ): void {
    const bg = this.assets.images.winterSpeedBg;
    // Scroll extracted split-screen ice oval horizontally at 14px per meter!
    const scroll = Math.floor(distM * 14) % 320;
    const w1 = 320 - scroll;
    ctx.drawImage(bg, scroll, srcY, w1, h, 0, dstY, w1, h);
    if (scroll > 0) {
      ctx.drawImage(bg, 0, srcY, scroll, h, w1, dstY, scroll, h);
    }

    // Distance markers painted in the ice every 100m + red/white finish line at 500m!
    for (let m = 100; m <= 500; m += 100) {
      const screenX = 118 + (m - distM) * 14;
      if (screenX >= -20 && screenX <= 336) {
        ctx.fillStyle = m === 500 ? '#813338' : '#2e2c9b';
        ctx.fillRect(Math.round(screenX), dstY + 26, m === 500 ? 4 : 2, h - 28);
        this.font.draw(ctx, m === 500 ? 'FINISH' : `${m}M`, Math.round(screenX) + 5, dstY + 12, '#ffffff', 1, 'left');
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const bg = this.assets.images.winterSpeedBg;
    ctx.drawImage(bg, 0, 0);

    // Top half (y=8..95): CPU Rival Lane; Bottom half (y=104..191): Player Lane
    this.drawScrollingIceLane(ctx, 8, 8, 86, this.cpuDist);
    this.drawScrollingIceLane(ctx, 104, 104, 86, this.playerDist);

    // Center white divider bar (exact geometry of speed_bg.png y=94..104)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 94, 320, 10);
    this.font.draw(ctx, `500M  DIST:${Math.floor(this.playerDist)}M`, 6, 95, '#2e2c9b', 1, 'left');
    this.font.draw(
      ctx,
      this.rhythmTimer > 0 ? this.rhythmFeedback : `NEXT:${this.expectedStroke === 'L' ? '<L' : 'R>'}`,
      314,
      95,
      '#813338',
      1,
      'right'
    );

    // Top HUD strip (y=0..9)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 10);
    const country = this.assets.rom.countries[this.contestant.countryId];
    this.font.draw(ctx, `${this.contestant.name} (${country.code})`, 4, 1, '#edf171', 1, 'left');
    this.font.draw(ctx, `TIME ${this.fmtTime(this.raceTime)}`, 190, 1, '#ffffff', 1, 'center');
    this.font.draw(ctx, `WR ${this.fmtTime(this.worldRecordSec)}`, 316, 1, '#75cec8', 1, 'right');

    // Bottom status bar (y=190..200)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 190, 320, 10);
    // Speed meter bar
    const spdW = Math.round((this.playerSpeed / 21.5) * 120);
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(6, 193, 120, 5);
    ctx.fillStyle = this.playerSpeed > 16 ? '#a9ff9f' : '#edf171';
    ctx.fillRect(6, 193, spdW, 5);
    // Mini 500m race progress comparison (CPU vs Player)
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(140, 192, 172, 2);
    ctx.fillStyle = '#c46c71';
    ctx.fillRect(140 + Math.round((Math.min(500, this.cpuDist) / 500) * 168), 191, 4, 4);
    ctx.fillStyle = '#edf171';
    ctx.fillRect(140 + Math.round((Math.min(500, this.playerDist) / 500) * 168), 194, 4, 4);

    // Draw Top Rival Skater (genuine 8-sprite composite!)
    this.font.draw(ctx, 'CPU', 6, 14, '#ffffff', 1, 'left');
    this.drawCompositeSkater(ctx, this.phase === 'racing' || this.phase === 'finished' ? this.cpuStride : 0, 88, 46);

    // Draw Bottom Player Skater (genuine 8-sprite composite!)
    this.font.draw(ctx, this.contestant.name.slice(0, 8), 6, 110, '#edf171', 1, 'left');
    this.drawCompositeSkater(
      ctx,
      this.phase === 'racing' || this.phase === 'finished' ? this.playerStride : 0,
      88,
      142
    );

    if (this.phase === 'ready' || this.phase === 'set' || this.phase === 'fault') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(88, 72, 144, 24);
      ctx.strokeStyle = this.phase === 'fault' ? '#c46c71' : '#edf171';
      ctx.strokeRect(89, 73, 142, 22);
      const txt =
        this.phase === 'ready' ? 'READY...' : this.phase === 'set' ? 'SET...' : `FAULT! (${this.falseStarts}/2)`;
      this.font.draw(ctx, txt, 160, 80, this.phase === 'fault' ? '#c46c71' : '#edf171', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(20, 34, 280, 128);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 35, 278, 126);
      this.font.draw(ctx, 'SPEED SKATING (500M)', 160, 44, '#edf171', 1, 'center');
      this.font.draw(ctx, `${this.contestant.name} - ${country.name}`, 160, 58, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'LINKS / RECHTS IM RHYTHMUS', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'ABWECHSELND DRUECKEN!', 160, 96, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'NICHT ZU FRUEH STARTEN!', 160, 114, '#c46c71', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 140, '#a9ff9f', 1, 'center');
    }

    if (this.phase === 'finished') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(42, 46, 236, 98);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(43, 47, 234, 96);
      this.font.draw(ctx, 'FINISH! 500M TIME:', 160, 58, '#75cec8', 1, 'center');
      this.font.draw(ctx, this.fmtTime(this.finalTime), 160, 76, '#edf171', 2, 'center');
      this.font.draw(
        ctx,
        this.isNewWR ? 'NEW WORLD RECORD!' : this.playerDist >= this.cpuDist ? 'LANE WINNER!' : 'GOOD SKATE!',
        160,
        104,
        this.isNewWR ? '#a9ff9f' : '#ffffff',
        1,
        'center'
      );
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 126, '#75cec8', 1, 'center');
    }
  }
}
