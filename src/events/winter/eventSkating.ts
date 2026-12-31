import type { GameAssets } from '../../engine/assets';
import type { BitmapFont } from '../../engine/bitmapFont';
import type { CommandConsole } from '../../engine/commandConsole';
import type { SidAudioEngine } from '../../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../../types';

interface SkateMove {
  id: number;
  name: string;
  shortName: string;
  difficulty: number; // max score contribution
  keyHint: string;
  type: 'spin' | 'jump';
  duration: number;
}

/**
 * Exact 7 official Epyx Winter Games (1985 Module 04) Skating Figures:
 * 1. Sit Spin, 2. Camel Spin, 3. Double Axel, 4. Triple Lutz,
 * 5. Camel into Sit Spin, 6. Double Lutz, 7. Triple Axel.
 */
const SKATE_MOVES: SkateMove[] = [
  { id: 0, name: 'SIT SPIN', shortName: 'SIT', difficulty: 0.72, keyHint: 'DOWN+FIRE', type: 'spin', duration: 1.0 },
  { id: 1, name: 'CAMEL SPIN', shortName: 'CAMEL', difficulty: 0.78, keyHint: 'UP+FIRE', type: 'spin', duration: 1.05 },
  { id: 2, name: 'DOUBLE AXEL', shortName: '2-AXEL', difficulty: 0.85, keyHint: 'LEFT+FIRE', type: 'jump', duration: 0.88 },
  { id: 3, name: 'DOUBLE LUTZ', shortName: '2-LUTZ', difficulty: 0.88, keyHint: 'RIGHT+FIRE', type: 'jump', duration: 0.90 },
  { id: 4, name: 'CAMEL-SIT SPIN', shortName: 'C-SIT', difficulty: 0.94, keyHint: 'UP->DOWN', type: 'spin', duration: 1.25 },
  { id: 5, name: 'TRIPLE LUTZ', shortName: '3-LUTZ', difficulty: 0.98, keyHint: 'RIGHT+FIRE', type: 'jump', duration: 0.96 },
  { id: 6, name: 'TRIPLE AXEL', shortName: '3-AXEL', difficulty: 1.00, keyHint: 'FIRE (HIGH)', type: 'jump', duration: 1.00 },
];

/**
 * FIGURE SKATING & FREE SKATING (Winter Games Module 04: $1000 Figure / $1005 Free).
 * Note: In the original C64 ROM, Module 04 draws its indoor ice rink in VIC-II character mode
 * (white ice oval, red/blue arena boards, crowd stands, and 5-judge scoring table up to 6.0).
 * - FIGURE SKATING (1:00): Complete all 7 compulsory moves cleanly in sequence!
 * - FREE SKATING (2:00): Perform any combination (max 3x per move) for maximum Technical + Artistic Merit!
 * World Records: Figure Skating 5.6 (U.S.S.R.), Free Skating 5.8 (CANADA).
 */
export class EventSkating implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private isFreeSkating = false;
  private worldRecordScore = 5.6;

  private phase: 'intro' | 'skating' | 'judges' = 'intro';
  private timer = 0;
  private timeLeft = 60;

  // Skater position & motion on the indoor ice arena (x: 34..286, y: 74..152)
  private x = 160;
  private y = 114;
  private vx = 42;
  private vy = 0;
  private facing = 1; // +1 right, -1 left
  private glideTrail: { x: number; y: number }[] = [];

  // Active trick state
  private activeMove: SkateMove | null = null;
  private moveTime = 0;
  private moveWindowHit = false;
  private fellTimer = 0;
  private fallCount = 0;

  // Figure Skating tracks compulsory index 0..6; Free Skating tracks counts per move (max 3 each)
  private figureIdx = 0;
  private moveCounts: number[] = [0, 0, 0, 0, 0, 0, 0];
  private moveScores: number[] = [];
  private statusBanner = '';
  private statusColor = '#edf171';
  private statusTimer = 0;

  // Final 5-judge Olympic 0.0-6.0 scoring
  private techScores: number[] = [];
  private artScores: number[] = [];
  private finalAvg = 0;
  private isNewWR = false;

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

  public configure(contestant: Contestant, isFreeSkating: boolean, worldRecordScore: number): void {
    this.contestant = contestant;
    this.isFreeSkating = isFreeSkating;
    this.worldRecordScore = worldRecordScore;
  }

  public enter(): void {
    this.phase = 'intro';
    this.timer = 0;
    this.timeLeft = this.isFreeSkating ? 90 : 60; // Snappy 1:00 Figure / 1:30 Free program
    this.x = 74;
    this.y = 116;
    this.vx = 48;
    this.vy = 0;
    this.facing = 1;
    this.glideTrail = [];
    this.activeMove = null;
    this.moveTime = 0;
    this.moveWindowHit = false;
    this.fellTimer = 0;
    this.fallCount = 0;
    this.figureIdx = 0;
    this.moveCounts = [0, 0, 0, 0, 0, 0, 0];
    this.moveScores = [];
    this.statusBanner = '';
    this.statusTimer = 0;
    this.techScores = [];
    this.artScores = [];
    this.finalAvg = 0;
    this.isNewWR = false;

    this.console.showLoadWinterModule(
      '04',
      this.isFreeSkating ? 'FREE SKATING ($1005)' : 'FIGURE SKATING ($1000)',
      '$1000-$BFFF'
    );
    this.audio.playSfx('beep');
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private setBanner(msg: string, col: string): void {
    this.statusBanner = msg;
    this.statusColor = col;
    this.statusTimer = 1.4;
  }

  private pickMoveForInput(input: InputState): SkateMove {
    if (!this.isFreeSkating) {
      return SKATE_MOVES[Math.min(SKATE_MOVES.length - 1, this.figureIdx)];
    }
    // Free Skating: joystick direction chooses the trick!
    if (input.down) return SKATE_MOVES[0]; // Sit Spin
    if (input.up && input.right) return SKATE_MOVES[4]; // Camel-Sit Spin
    if (input.up) return SKATE_MOVES[1]; // Camel Spin
    if (input.left) return SKATE_MOVES[2]; // Double Axel
    if (input.right) return SKATE_MOVES[5]; // Triple Lutz
    return SKATE_MOVES[6]; // Triple Axel (neutral FIRE!)
  }

  private finishProgram(): void {
    this.phase = 'judges';
    this.timer = 0;
    this.audio.stopMusic();

    const completed = this.moveScores.length;
    const sumQuality = this.moveScores.reduce((a, b) => a + b, 0);
    const targetMoves = this.isFreeSkating ? 9 : 7;
    const varietyBonus = this.moveCounts.filter((c) => c > 0).length * 0.16;

    // Authentic 0.0 - 6.0 Olympic Figure Skating scale
    const baseTech = Math.min(
      6.0,
      Math.max(1.8, 2.2 + (sumQuality / targetMoves) * 3.6 - this.fallCount * 0.35)
    );
    const baseArt = Math.min(
      6.0,
      Math.max(2.0, 2.5 + (completed / targetMoves) * 2.4 + varietyBonus - this.fallCount * 0.25)
    );

    this.techScores = Array.from({ length: 5 }, () => {
      const jitter = (Math.random() - 0.5) * 0.4;
      return Math.round(Math.min(6.0, Math.max(1.5, baseTech + jitter)) * 10) / 10;
    });
    this.artScores = Array.from({ length: 5 }, () => {
      const jitter = (Math.random() - 0.5) * 0.4;
      return Math.round(Math.min(6.0, Math.max(1.5, baseArt + jitter)) * 10) / 10;
    });

    const all10 = [...this.techScores, ...this.artScores];
    this.finalAvg = Math.round((all10.reduce((a, b) => a + b, 0) / all10.length) * 10) / 10;
    this.isNewWR = this.finalAvg > this.worldRecordScore;
    this.audio.playSfx(this.finalAvg >= 4.5 ? 'cheer' : 'beep');
  }

  public update(dt: number, input: InputState): void {
    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    this.timer += dt;
    if (this.statusTimer > 0) this.statusTimer -= dt;

    if (this.phase === 'intro') {
      if (this.timer > 0.35 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        // Play graceful C64 SID accompaniment during the routine!
        this.audio.playWinterOpeningSong(1);
        this.phase = 'skating';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'skating') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finishProgram();
        return;
      }

      if (this.fellTimer > 0) {
        this.fellTimer -= dt;
        this.vx *= 1 - dt * 3;
        this.vy *= 1 - dt * 3;
        this.x = Math.max(28, Math.min(292, this.x + this.vx * dt));
        this.y = Math.max(78, Math.min(152, this.y + this.vy * dt));
        return;
      }

      // Active Trick Execution (press FIRE again cleanly inside the landing sweet spot!)
      if (this.activeMove) {
        this.moveTime += dt;
        const prog = this.moveTime / this.activeMove.duration;

        // Glide smoothly during move
        this.x += this.vx * (this.activeMove.type === 'spin' ? 0.15 : 0.72) * dt;
        this.y += this.vy * 0.25 * dt;
        this.x = Math.max(28, Math.min(292, this.x));
        this.y = Math.max(78, Math.min(152, this.y));

        // Sweet-spot landing / exit tap window: 62%..96% of move duration
        if (!this.moveWindowHit && (input.firePressed || input.pointerTap)) {
          if (prog >= 0.56 && prog <= 0.98) {
            this.moveWindowHit = true;
            const precision = 1 - Math.abs(prog - 0.78) / 0.28;
            const q = this.activeMove.difficulty * (0.76 + Math.max(0, precision) * 0.24);
            this.moveScores.push(q);
            this.moveCounts[this.activeMove.id]++;
            this.audio.playSfx('cheer');
            this.setBanner(
              precision > 0.7 ? `PERFECT ${this.activeMove.shortName}!` : `CLEAN ${this.activeMove.shortName}`,
              '#a9ff9f'
            );
            this.activeMove = null;
            if (!this.isFreeSkating) {
              this.figureIdx++;
              if (this.figureIdx >= SKATE_MOVES.length) {
                this.finishProgram();
                return;
              }
            }
            return;
          } else {
            // Early mistimed exit -> slip / fall!
            this.fallCount++;
            this.fellTimer = 1.05;
            this.activeMove = null;
            this.audio.playSfx('fail');
            this.setBanner('FALL! TIMING VERPASST', '#c46c71');
            return;
          }
        }

        // Timed out past landing window -> stumble or low score
        if (this.moveTime >= this.activeMove.duration + 0.12) {
          this.fallCount++;
          this.fellTimer = 1.0;
          this.activeMove = null;
          this.audio.playSfx('fail');
          this.setBanner('STUMBLE! LANDUNG VERPASST', '#c46c71');
        }
        return;
      }

      // Free skating steering across the ice oval
      const accel = 135;
      if (input.left) {
        this.vx -= accel * dt;
        this.facing = -1;
      }
      if (input.right) {
        this.vx += accel * dt;
        this.facing = 1;
      }
      if (input.up) this.vy -= accel * 0.7 * dt;
      if (input.down) this.vy += accel * 0.7 * dt;

      // Natural ice glide damping
      this.vx *= 1 - dt * 0.85;
      this.vy *= 1 - dt * 1.25;
      const spd = Math.hypot(this.vx, this.vy);
      if (spd > 92) {
        this.vx = (this.vx / spd) * 92;
        this.vy = (this.vy / spd) * 92;
      }
      // Keep skater moving gracefully if idle
      if (spd < 24) {
        this.vx += this.facing * 40 * dt;
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Soft bounce off arena boards
      if (this.x < 28) {
        this.x = 28;
        this.vx = Math.abs(this.vx) * 0.7;
        this.facing = 1;
      } else if (this.x > 292) {
        this.x = 292;
        this.vx = -Math.abs(this.vx) * 0.7;
        this.facing = -1;
      }
      if (this.y < 78) {
        this.y = 78;
        this.vy = Math.abs(this.vy) * 0.6;
      } else if (this.y > 152) {
        this.y = 152;
        this.vy = -Math.abs(this.vy) * 0.6;
      }

      // Record subtle skate carvings on the ice
      if (this.glideTrail.length === 0 || Math.hypot(this.x - this.glideTrail[this.glideTrail.length - 1].x, this.y - this.glideTrail[this.glideTrail.length - 1].y) > 4) {
        this.glideTrail.push({ x: this.x, y: this.y });
        if (this.glideTrail.length > 48) this.glideTrail.shift();
      }

      // Trigger figure/trick with FIRE or canvas tap!
      if (input.firePressed || input.pointerTap) {
        const chosen = this.pickMoveForInput(input);
        if (this.isFreeSkating && this.moveCounts[chosen.id] >= 3) {
          this.audio.playSfx('click');
          this.setBanner(`${chosen.shortName} MAX 3X! ANDERE RICHTUNG`, '#edf171');
        } else {
          this.activeMove = chosen;
          this.moveTime = 0;
          this.moveWindowHit = false;
          this.audio.playSfx('ice');
          this.setBanner(`${chosen.name} — FIRE ZUM LANDEN!`, '#75cec8');
        }
      }
      return;
    }

    if (this.phase === 'judges') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.finalAvg,
          displayText: this.finalAvg.toFixed(1),
          newWorldRecord: this.isNewWR,
        });
      }
    }
  }

  private drawSkater(ctx: CanvasRenderingContext2D): void {
    const sx = Math.round(this.x);
    let sy = Math.round(this.y);
    let lift = 0;
    let spinPhase = 0;

    if (this.activeMove) {
      const p = Math.min(1, this.moveTime / this.activeMove.duration);
      if (this.activeMove.type === 'jump') {
        lift = Math.sin(p * Math.PI) * 26;
      }
      spinPhase = p * Math.PI * 10;
    }

    // Shadow on white ice
    ctx.fillStyle = '#b2b2b2';
    ctx.fillRect(sx - 7, sy + 2, 14, 3);

    const drawY = Math.round(sy - lift);

    if (this.fellTimer > 0) {
      // Skater sitting on ice after a fall
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(sx - 8, drawY - 4, 16, 5);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(sx - 5, drawY - 9, 5, 5);
      ctx.fillStyle = '#c46c71';
      ctx.fillRect(sx + 6, drawY - 3, 5, 3);
      return;
    }

    const dir = this.activeMove ? (Math.cos(spinPhase) >= 0 ? 1 : -1) : this.facing;
    const isSit = this.activeMove?.id === 0 || (this.activeMove?.id === 4 && this.moveTime > 0.55);
    const isCamel = this.activeMove?.id === 1 || (this.activeMove?.id === 4 && this.moveTime <= 0.55);

    if (isSit) {
      // Low sit spin pose
      ctx.fillStyle = '#edf171';
      ctx.fillRect(sx - 2, drawY - 14, 5, 5); // Head
      ctx.fillStyle = '#813338';
      ctx.fillRect(sx - 4, drawY - 9, 8, 5); // Suit
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(sx - 2, drawY - 4, 4, 5); // Standing leg
      ctx.fillRect(sx + dir * 2, drawY - 5, dir * 8, 2); // Extended leg
    } else if (isCamel) {
      // Horizontal T-pose camel spin
      ctx.fillStyle = '#edf171';
      ctx.fillRect(sx + dir * 5, drawY - 16, 4, 4);
      ctx.fillStyle = '#813338';
      ctx.fillRect(sx - 6, drawY - 13, 12, 4);
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(sx - 1, drawY - 9, 3, 10); // Pivot skate leg
      ctx.fillRect(sx - dir * 10, drawY - 12, 6, 2); // Trail leg
    } else {
      // Classic upright gliding / jumping C64 skater
      const stride = Math.sin(this.timer * 10) * 3;
      ctx.fillStyle = '#edf171';
      ctx.fillRect(sx - 2, drawY - 22, 5, 5); // Head
      ctx.fillStyle = '#813338';
      ctx.fillRect(sx - 4, drawY - 17, 8, 8); // Tunic / costume
      // Arms
      ctx.fillStyle = '#c46c71';
      ctx.fillRect(sx - 9, drawY - 16, 5, 2);
      ctx.fillRect(sx + 4, drawY - 16, 5, 2);
      // Legs & skates
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(sx - 3 + Math.round(stride * 0.4), drawY - 9, 3, 9);
      ctx.fillRect(sx + 1 - Math.round(stride * 0.4), drawY - 9, 3, 9);
      ctx.fillStyle = '#000000';
      ctx.fillRect(sx - 4 + Math.round(stride * 0.4), drawY, 6, 2);
      ctx.fillRect(sx + 1 - Math.round(stride * 0.4), drawY, 6, 2);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Authentic C64 Indoor Ice Arena (Module 04 VIC-II char-mode palette: dark blue roof, stands, red/blue boards, white ice)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);

    // Upper spectator grandstands (y=12..54)
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(0, 12, 320, 40);
    // Pixel crowd rows
    const crowdCols = ['#c46c71', '#edf171', '#75cec8', '#ffffff', '#a9ff9f', '#8e5029'];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 40; c++) {
        ctx.fillStyle = crowdCols[(r * 7 + c * 3) % crowdCols.length];
        ctx.fillRect(c * 8 + 2, 16 + r * 7, 4, 4);
      }
    }

    // Arena perimeter boards (white with red & blue Olympic stripes)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 52, 320, 14);
    ctx.fillStyle = '#813338';
    ctx.fillRect(0, 52, 320, 3);
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(0, 63, 320, 3);
    this.font.draw(ctx, 'EPYX WINTER GAMES   ICE ARENA', 160, 56, '#2e2c9b', 1, 'center');

    // Crisp White Ice Rink surface (y=66..162)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 66, 320, 96);
    // Subtle cyan rink center lines & faceoff circle
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(159, 66, 2, 96);
    ctx.strokeStyle = '#75cec8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(160, 114, 48, 22, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Skate blade carvings on ice
    ctx.fillStyle = '#d0d0d0';
    for (const pt of this.glideTrail) {
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y + 1), 2, 1);
    }

    // Draw Skater
    this.drawSkater(ctx);

    // Top HUD (y=0..12)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 12);
    const country = this.assets.rom.countries[this.contestant.countryId];
    this.font.draw(ctx, `${this.contestant.name} (${country.code})`, 4, 2, '#edf171', 1, 'left');
    const mins = Math.floor(this.timeLeft / 60);
    const secs = Math.floor(this.timeLeft % 60);
    this.font.draw(ctx, `TIME ${mins}:${secs < 10 ? '0' : ''}${secs}`, 172, 2, '#ffffff', 1, 'center');
    this.font.draw(ctx, `WR ${this.worldRecordScore.toFixed(1)}`, 316, 2, '#75cec8', 1, 'right');

    // Bottom Routine Panel (y=162..200)
    ctx.fillStyle = '#1b1963';
    ctx.fillRect(0, 162, 320, 38);
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(0, 162, 320, 2);

    if (this.activeMove) {
      // Timing bar for clean landing!
      const prog = Math.min(1, this.moveTime / this.activeMove.duration);
      this.font.draw(ctx, `${this.activeMove.name}: FIRE IN GRUEN!`, 160, 167, '#edf171', 1, 'center');
      ctx.fillStyle = '#000000';
      ctx.fillRect(40, 179, 240, 12);
      // Green landing sweet spot (56%..96%)
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(40 + Math.round(240 * 0.56), 180, Math.round(240 * 0.40), 10);
      // Moving indicator
      ctx.fillStyle = '#edf171';
      ctx.fillRect(40 + Math.round(236 * prog), 178, 4, 14);
    } else if (!this.isFreeSkating) {
      const next = SKATE_MOVES[Math.min(6, this.figureIdx)];
      this.font.draw(
        ctx,
        `PFLICHT ${this.figureIdx + 1}/7: ${next.name} (FIRE)`,
        160,
        168,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(
        ctx,
        this.statusTimer > 0 ? this.statusBanner : 'FAHR AUF EIS -> FIRE START -> FIRE LANDUNG',
        160,
        184,
        this.statusTimer > 0 ? this.statusColor : '#75cec8',
        1,
        'center'
      );
    } else {
      this.font.draw(
        ctx,
        this.statusTimer > 0 ? this.statusBanner : 'RICHTUNG + FIRE = KUER-FIGUR (MAX 3X)',
        160,
        168,
        this.statusTimer > 0 ? this.statusColor : '#edf171',
        1,
        'center'
      );
      this.font.draw(
        ctx,
        `FIGUREN: ${this.moveScores.length}   STUERZE: ${this.fallCount}`,
        160,
        184,
        '#75cec8',
        1,
        'center'
      );
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(16, 26, 288, 142);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(17, 27, 286, 140);
      this.font.draw(
        ctx,
        this.isFreeSkating ? 'FREE SKATING (KUER)' : 'FIGURE SKATING (PFLICHT)',
        160,
        36,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `${this.contestant.name} - ${country.name}`, 160, 50, '#75cec8', 1, 'center');
      if (!this.isFreeSkating) {
        this.font.draw(ctx, '7 PFLICHTFIGUREN IN 1:00:', 160, 70, '#ffffff', 1, 'center');
        this.font.draw(ctx, 'SIT, CAMEL, AXEL, LUTZ, TRIPLE', 160, 84, '#a9ff9f', 1, 'center');
      } else {
        this.font.draw(ctx, 'FREIE KUER: RICHTUNG + FIRE', 160, 70, '#ffffff', 1, 'center');
        this.font.draw(ctx, 'UP/DN=SPINS  L/R/FIRE=SPRUENGE', 160, 84, '#a9ff9f', 1, 'center');
      }
      this.font.draw(ctx, '1X FIRE = FIGUR STARTEN', 160, 106, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2X FIRE IM GRUENEN = LANDUNG!', 160, 120, '#edf171', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 144, '#a9ff9f', 1, 'center');
    }

    if (this.phase === 'judges') {
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillRect(20, 24, 280, 148);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 25, 278, 146);

      this.font.draw(ctx, 'JUDGES SCORES (MAX 6.0)', 160, 34, '#edf171', 1, 'center');
      this.font.draw(ctx, 'TECHNICAL MERIT:', 32, 54, '#75cec8', 1, 'left');
      this.font.draw(ctx, this.techScores.map((s) => s.toFixed(1)).join('  '), 160, 68, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'ARTISTIC IMPRESSION:', 32, 86, '#75cec8', 1, 'left');
      this.font.draw(ctx, this.artScores.map((s) => s.toFixed(1)).join('  '), 160, 100, '#ffffff', 1, 'center');

      this.font.draw(ctx, `AVERAGE: ${this.finalAvg.toFixed(1)}`, 160, 122, '#edf171', 1, 'center');
      if (this.isNewWR) {
        this.font.draw(ctx, 'NEW WORLD RECORD!', 160, 136, '#a9ff9f', 1, 'center');
      }
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 154, '#75cec8', 1, 'center');
    }
  }
}
