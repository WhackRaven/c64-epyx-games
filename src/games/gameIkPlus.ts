import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

type MoveKind = 'idle' | 'punch' | 'high_kick' | 'sweep' | 'flying_kick' | 'roundhouse' | 'duck' | 'hit';

interface Fighter {
  id: number;
  name: string;
  giColor: string;
  beltColor: string;
  x: number;
  y: number;
  facing: 1 | -1;
  move: MoveKind;
  moveTimer: number;
  points: number;
  aiTimer: number;
}

/**
 * IK+ — INTERNATIONAL KARATE PLUS (1987 System 3 — IKPLUS.D64).
 * Iconic 3-fighter simultaneous sunset dojo tournament (White vs Red vs Blue)!
 * Full directional joystick+FIRE move repertoire (high kick, flying kick, low sweep,
 * roundhouse, punch, duck), 30-second rounds, belt ranks, plus the iconic Bouncing Shield Bonus!
 */
export class GameIkPlus implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private round = 1;
  private score = 0;
  private roundTime = 30;
  private fighters: Fighter[] = [];
  private phase: 'intro' | 'fight' | 'bonus' | 'round_end' | 'gameover' = 'intro';
  private timer = 0;
  private banner = '';

  // Bonus round: deflect bouncing metallic spheres with your shield!
  private shieldAngle = 0; // -1..+1 (up/mid/down)
  private balls: { x: number; y: number; vx: number; vy: number }[] = [];
  private bonusTime = 12;

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.round = 1;
    this.score = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.setupRound();
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private setupRound(): void {
    this.roundTime = 30;
    this.banner = '';
    this.fighters = [
      { id: 0, name: this.cfg.playerName.slice(0, 6), giColor: '#ffffff', beltColor: '#edf171', x: 160, y: 148, facing: 1, move: 'idle', moveTimer: 0, points: 0, aiTimer: 0 },
      { id: 1, name: 'RED', giColor: '#c46c71', beltColor: '#2e2c9b', x: 76, y: 148, facing: 1, move: 'idle', moveTimer: 0, points: 0, aiTimer: 0.7 },
      { id: 2, name: 'BLUE', giColor: '#706deb', beltColor: '#813338', x: 244, y: 148, facing: -1, move: 'idle', moveTimer: 0, points: 0, aiTimer: 0.9 },
    ];
  }

  private triggerMove(f: Fighter, move: MoveKind): void {
    if (f.moveTimer > 0 && f.move !== 'duck') return;
    f.move = move;
    f.moveTimer = move === 'flying_kick' ? 0.36 : move === 'roundhouse' ? 0.32 : 0.25;
    this.audio.playSfx('ski');

    // Immediate forward momentum for flying kick!
    if (move === 'flying_kick') {
      f.x = Math.max(36, Math.min(284, f.x + f.facing * 20));
    }

    // Check hit against the other 2 fighters!
    const reach = move === 'flying_kick' ? 36 : move === 'high_kick' || move === 'roundhouse' ? 30 : 25;
    for (const other of this.fighters) {
      if (other.id === f.id || other.move === 'hit') continue;
      const dx = other.x - f.x;
      if (Math.sign(dx) === f.facing && Math.abs(dx) <= reach) {
        // Duck dodges high kicks & punches; low sweep hits ducking fighters!
        if (other.move === 'duck' && move !== 'sweep') continue;
        const pts = move === 'flying_kick' || move === 'roundhouse' ? 2 : 1;
        f.points += pts;
        if (f.id === 0) {
          this.score += pts * 400;
          this.banner = pts === 2 ? 'FULL POINT! (800)' : 'HALF POINT! (400)';
        }
        other.move = 'hit';
        other.moveTimer = 0.55;
        other.x = Math.max(32, Math.min(288, other.x + f.facing * 22));
        this.audio.playSfx(pts === 2 ? 'cheer' : 'polePlant');
      }
    }
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (input.backPressed && !this.cfg.isOnlineRoom) {
      this.audio.playSfx('click');
      this.cfg.onExit();
      return;
    }

    if (this.phase === 'intro') {
      if (this.timer > 0.35 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'fight';
      }
      return;
    }

    if (this.phase === 'round_end') {
      if (this.timer > 1.8) {
        if (this.round === 1 || this.round === 2) {
          this.phase = 'bonus';
          this.bonusTime = 10;
          this.balls = [];
          this.shieldAngle = 0;
          this.timer = 0;
        } else {
          this.phase = 'gameover';
          this.timer = 0;
        }
      }
      return;
    }

    if (this.phase === 'bonus') {
      this.bonusTime -= dt;
      if (input.up) this.shieldAngle = -1;
      else if (input.down) this.shieldAngle = 1;
      else this.shieldAngle = 0;

      if (Math.random() < dt * 2.1 && this.balls.length < 4) {
        const fromL = Math.random() < 0.5;
        const lane = Math.floor(Math.random() * 3) - 1;
        this.balls.push({
          x: fromL ? 10 : 310,
          y: 132 + lane * 18,
          vx: (fromL ? 1 : -1) * 125,
          vy: 0,
        });
      }
      const p = this.fighters[0];
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        b.x += b.vx * dt;
        if (Math.abs(b.x - 160) < 16) {
          const expectedY = 132 + this.shieldAngle * 18;
          if (Math.abs(b.y - expectedY) < 14 || input.fire) {
            this.score += 300;
            this.audio.playSfx('clayHit');
            this.balls.splice(i, 1);
            continue;
          } else {
            this.audio.playSfx('fail');
            this.balls.splice(i, 1);
            continue;
          }
        }
        if (b.x < -10 || b.x > 330) this.balls.splice(i, 1);
      }
      void p;

      if (this.bonusTime <= 0) {
        this.round++;
        this.setupRound();
        this.phase = 'fight';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: true });
      }
      return;
    }

    // Active 3-Fighter Fight!
    this.roundTime -= dt;
    const p = this.fighters[0];

    for (const f of this.fighters) {
      if (f.moveTimer > 0) {
        f.moveTimer -= dt;
        if (f.moveTimer <= 0) f.move = 'idle';
      }
    }

    // Player controls (White Gi)
    if (p.move !== 'hit') {
      if (input.firePressed || input.pointerTap) {
        if (input.up) this.triggerMove(p, 'flying_kick');
        else if (input.down) this.triggerMove(p, 'sweep');
        else if ((input.left && p.facing === 1) || (input.right && p.facing === -1)) this.triggerMove(p, 'roundhouse');
        else if (input.left || input.right) this.triggerMove(p, 'punch');
        else this.triggerMove(p, 'high_kick');
      } else if (p.moveTimer <= 0) {
        if (input.down) {
          p.move = 'duck';
        } else {
          p.move = 'idle';
          if (input.left) {
            p.x = Math.max(32, p.x - 86 * dt);
            p.facing = -1;
          } else if (input.right) {
            p.x = Math.min(288, p.x + 86 * dt);
            p.facing = 1;
          }
        }
      }
    }

    // Red & Blue CPU fighters fight BOTH you and each other!
    for (let i = 1; i <= 2; i++) {
      const cpu = this.fighters[i];
      if (cpu.move === 'hit' || cpu.moveTimer > 0) continue;
      const target = this.fighters[(i === 1 ? 0 : Math.random() < 0.7 ? 0 : 1)];
      const dx = target.x - cpu.x;
      cpu.facing = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) > 30) {
        cpu.x += cpu.facing * (48 + this.round * 8) * dt;
      }
      cpu.aiTimer -= dt;
      if (cpu.aiTimer <= 0 && Math.abs(dx) <= 34) {
        cpu.aiTimer = Math.max(0.45, 1.05 - this.round * 0.16);
        const moves: MoveKind[] = ['punch', 'high_kick', 'sweep', 'flying_kick'];
        this.triggerMove(cpu, moves[Math.floor(Math.random() * moves.length)]);
      }
    }

    if (this.roundTime <= 0 || this.fighters.some((f) => f.points >= 6)) {
      const winner = [...this.fighters].sort((a, b) => b.points - a.points)[0];
      if (winner.id === 0) {
        this.score += 1000;
        this.banner = 'ROUND WINNER! +1000';
        this.audio.playSfx('cheer');
      } else {
        this.banner = `${winner.name} WINS ROUND`;
        this.audio.playSfx('fail');
      }
      this.phase = 'round_end';
      this.timer = 0;
    }
  }

  private drawFighter(ctx: CanvasRenderingContext2D, f: Fighter): void {
    const x = Math.round(f.x);
    const y = Math.round(f.y);
    const duckY = f.move === 'duck' ? 8 : f.move === 'flying_kick' ? -12 : 0;
    const atlas = this.assets.images.romIkPlusAtlas;

    // Shadow on dojo mat
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x - 10, 174, 20, 4);

    const baseSlot = f.id === 0 ? 0 : f.id === 1 ? 3 : 6;
    const poseOff =
      f.move === 'punch'
        ? 2
        : f.move === 'high_kick' || f.move === 'roundhouse' || f.move === 'flying_kick' || f.move === 'sweep'
          ? 1
          : 0;

    ctx.save();
    ctx.translate(x, y + 12 + duckY);
    if (f.move === 'hit') {
      ctx.rotate(f.facing > 0 ? -Math.PI / 2 : Math.PI / 2);
      ctx.drawImage(atlas, baseSlot * 16, 0, 16, 18, -12, -10, 24, 28);
    } else {
      if (f.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, (baseSlot + poseOff) * 16, 0, 16, 18, -12, -16, 24, f.move === 'duck' ? 22 : 28);
    }
    ctx.restore();
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Iconic 1987 IK+ Sunset Harbour Dojo backdrop!
    ctx.fillStyle = '#813338';
    ctx.fillRect(0, 18, 320, 38);
    ctx.fillStyle = '#8e5029';
    ctx.fillRect(0, 56, 320, 34);
    // Glowing yellow sunset sun over ocean
    ctx.fillStyle = '#edf171';
    ctx.beginPath();
    ctx.arc(160, 88, 22, Math.PI, 0);
    ctx.fill();
    // Harbour water
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(0, 90, 320, 34);
    ctx.fillStyle = '#edf171';
    ctx.fillRect(142, 96, 36, 2);
    ctx.fillRect(148, 104, 24, 2);
    // Pagoda railing + wooden dojo platform
    ctx.fillStyle = '#553800';
    ctx.fillRect(0, 122, 320, 6);
    ctx.fillStyle = '#b2b2b2';
    ctx.fillRect(0, 128, 320, 56);
    ctx.fillStyle = '#8e5029';
    ctx.fillRect(0, 178, 320, 22);

    // Top Scoreboard
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 18);
    const [w, r, b] = this.fighters;
    this.font.draw(ctx, `W:${w.points}`, 8, 5, '#ffffff', 1, 'left');
    this.font.draw(ctx, `R:${r.points}`, 56, 5, '#c46c71', 1, 'left');
    this.font.draw(ctx, `B:${b.points}`, 104, 5, '#706deb', 1, 'left');
    this.font.draw(ctx, `RND ${this.round}/3`, 172, 5, '#edf171', 1, 'center');
    this.font.draw(ctx, `T:${Math.max(0, Math.ceil(this.roundTime))}`, 248, 5, '#75cec8', 1, 'center');
    this.font.draw(ctx, `${this.score}`, 314, 5, '#a9ff9f', 1, 'right');

    if (this.phase === 'bonus') {
      this.font.draw(ctx, `BONUS: BALLS ABWEHREN! (${Math.ceil(this.bonusTime)}S)`, 160, 30, '#edf171', 1, 'center');
      // Center defender + deflecting shield
      this.drawFighter(ctx, this.fighters[0]);
      const sy = 132 + this.shieldAngle * 18;
      ctx.fillStyle = '#75cec8';
      ctx.fillRect(146, sy - 8, 4, 16);
      ctx.fillRect(170, sy - 8, 4, 16);
      for (const ball of this.balls) {
        ctx.fillStyle = '#edf171';
        ctx.beginPath();
        ctx.arc(Math.round(ball.x), Math.round(ball.y), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    for (const f of this.fighters) this.drawFighter(ctx, f);

    if (this.banner) {
      this.font.draw(ctx, this.banner, 160, 185, '#edf171', 1, 'center');
    } else {
      this.font.draw(ctx, 'UP+FIRE=FLY  DN+FIRE=SWEEP  FIRE=KICK', 160, 185, '#ffffff', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(20, 34, 280, 128);
      ctx.strokeStyle = '#ff9447';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 35, 278, 126);
      this.font.draw(ctx, 'IK+ KARATE (1987)', 160, 44, '#ffd86b', 1, 'center');
      this.font.draw(ctx, '3 KAEMPFER GLEICHZEITIG!', 160, 60, '#ff9447', 1, 'center');
      this.font.draw(ctx, 'DU BIST WEISS VS ROT & BLAU', 160, 80, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'UP+FIRE = FLYING KICK (2 PKT)', 160, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'DN+FIRE = SWEEP  FIRE = KICK', 160, 110, '#75cec8', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 138, '#edf171', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.86)';
      ctx.fillRect(44, 64, 232, 74);
      ctx.strokeStyle = '#ffd86b';
      ctx.strokeRect(45, 65, 230, 72);
      this.font.draw(ctx, 'TURNIER BEENDET!', 160, 78, '#ffd86b', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#a9ff9f', 1, 'center');
    }
  }
}
