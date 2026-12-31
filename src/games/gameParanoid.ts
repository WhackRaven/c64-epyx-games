import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number; // 99 = indestructible gold brick!
  col: string;
}
interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stuck: boolean;
  stickOff: number;
}
interface Capsule {
  x: number;
  y: number;
  kind: 'E' | 'L' | 'C' | 'D' | 'S' | 'B';
}
interface Drone {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * PARANOID (1991 C64 — PARANOID.D64).
 * Authentic C64 Arkanoid/Paranoid gameplay: Indestructible Gold Bricks, Multi-hit Silver Bricks,
 * Top-Hatch Geometric Alien Drones, Catch/Magnet ('C'), Disruption 3-Ball ('D'), Laser ('L'),
 * Enlarge ('E'), Slow ('S'), and Break Warp Gate ('B') with real 1991 ROM SID & Screen Art!
 */
export class GameParanoid implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private stage = 1;
  private score = 0;
  private lives = 3;
  private paddleX = 160;
  private paddleW = 44;
  private mode: 'normal' | 'laser' | 'catch' = 'normal';
  private warpOpen = false;
  private laserCd = 0;
  private droneTimer = 3.5;

  private bricks: Brick[] = [];
  private balls: Ball[] = [];
  private capsules: Capsule[] = [];
  private drones: Drone[] = [];
  private lasers: { x: number; y: number }[] = [];
  private phase: 'intro' | 'playing' | 'clear' | 'gameover' = 'intro';
  private timer = 0;

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.stage = 1;
    this.score = 0;
    this.lives = 3;
    this.phase = 'intro';
    this.timer = 0;
    this.loadStage(1);
    this.audio.playLibrarySid('paranoid', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private resetBall(): void {
    this.paddleX = 160;
    this.paddleW = 44;
    this.mode = 'normal';
    this.warpOpen = false;
    this.lasers = [];
    this.balls = [{ x: 160, y: 175, vx: 78, vy: -128, stuck: true, stickOff: 4 }];
  }

  private loadStage(s: number): void {
    this.stage = s;
    this.capsules = [];
    this.drones = [];
    this.bricks = [];
    const cols = ['#b2b2b2', '#ff4fd8', '#42e8ff', '#edf171', '#56ac4d', '#706deb'];

    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 11; c++) {
        // Authentic Arkanoid/Paranoid formations with Silver & Indestructible Gold channels!
        if (s === 2 && c > r + 3) continue;
        if (s === 3 && r === 3 && c !== 0 && c !== 5 && c !== 10) {
          this.bricks.push({ x: 17 + c * 26, y: 28 + r * 10, w: 24, h: 8, hp: 99, col: '#f4b942' });
          continue;
        }
        if (s >= 4 && (c === 2 || c === 8) && r >= 2 && r <= 5) {
          this.bricks.push({ x: 17 + c * 26, y: 28 + r * 10, w: 24, h: 8, hp: 99, col: '#f4b942' });
          continue;
        }
        const isSilver = r === 0 || (s >= 2 && r === 6);
        this.bricks.push({
          x: 17 + c * 26,
          y: 28 + r * 10,
          w: 24,
          h: 8,
          hp: isSilver ? 2 + Math.floor(s / 3) : 1,
          col: isSilver ? '#b2b2b2' : cols[(r + s) % cols.length],
        });
      }
    }
    this.resetBall();
  }

  private hitBrick(idx: number): void {
    const br = this.bricks[idx];
    if (br.hp >= 99) {
      this.audio.playSfx('ice');
      return;
    }
    br.hp--;
    if (br.hp <= 0) {
      this.score += 70 + this.stage * 20;
      this.audio.playSfx('clayHit');
      if (Math.random() < 0.24) {
        const kinds: Capsule['kind'][] = ['E', 'L', 'C', 'D', 'S', 'B'];
        this.capsules.push({
          x: br.x + br.w / 2,
          y: br.y + 4,
          kind: kinds[Math.floor(Math.random() * kinds.length)],
        });
      }
      this.bricks.splice(idx, 1);
    } else {
      br.col = '#ffffff';
      this.audio.playSfx('beep');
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
      if (this.timer > 0.3 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'playing';
      }
      return;
    }

    if (this.phase === 'clear') {
      if (this.timer > 1.3) {
        if (this.stage >= 5) {
          this.phase = 'gameover';
          this.timer = 0;
        } else {
          this.loadStage(this.stage + 1);
          this.phase = 'playing';
        }
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.lives > 0 });
      }
      return;
    }

    if (this.laserCd > 0) this.laserCd -= dt;

    if (input.left) this.paddleX -= 195 * dt;
    if (input.right) this.paddleX += 195 * dt;
    if (input.pointerTap) this.paddleX += (input.pointerTap.x - this.paddleX) * 0.5;
    const half = this.paddleW / 2;
    this.paddleX = Math.max(12 + half, Math.min((this.warpOpen ? 316 : 308) - half, this.paddleX));

    // Break Warp Gate exit on right wall!
    if (this.warpOpen && this.paddleX + half >= 312) {
      this.score += 2000;
      this.audio.playSfx('cheer');
      this.phase = 'clear';
      this.timer = 0;
      return;
    }

    // Spawn Top-Hatch Geometric Alien Drones!
    this.droneTimer -= dt;
    if (this.droneTimer <= 0 && this.drones.length < 3) {
      this.droneTimer = 4.2;
      this.drones.push({ x: Math.random() < 0.5 ? 88 : 232, y: 20, vx: (Math.random() - 0.5) * 55, vy: 28 });
    }
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const dr = this.drones[i];
      dr.x += dr.vx * dt;
      dr.y += dr.vy * dt;
      if (dr.x < 20 || dr.x > 300) dr.vx = -dr.vx;
      if (Math.random() < dt * 1.4) dr.vx = (Math.random() - 0.5) * 65;
      if (dr.y > 196) this.drones.splice(i, 1);
      else if (Math.abs(dr.x - this.paddleX) < half + 5 && Math.abs(dr.y - 182) < 8) {
        this.score += 250;
        this.audio.playSfx('shotgun');
        this.drones.splice(i, 1);
      }
    }

    // Fire stuck balls or dual Vaus lasers!
    if (input.firePressed || input.pointerTap) {
      let released = false;
      for (const b of this.balls) {
        if (b.stuck) {
          b.stuck = false;
          const ang = (b.stickOff / half) * 1.05;
          b.vx = Math.sin(ang) * 155;
          b.vy = -Math.cos(ang) * 155;
          released = true;
          this.audio.playSfx('beep');
        }
      }
      if (!released && this.mode === 'laser' && this.laserCd <= 0) {
        this.laserCd = 0.22;
        this.audio.playSfx('rifle');
        this.lasers.push({ x: this.paddleX - half + 4, y: 178 });
        this.lasers.push({ x: this.paddleX + half - 4, y: 178 });
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.y -= 270 * dt;
      if (l.y < 18) {
        this.lasers.splice(i, 1);
        continue;
      }
      for (let j = this.bricks.length - 1; j >= 0; j--) {
        const br = this.bricks[j];
        if (l.x >= br.x && l.x <= br.x + br.w && l.y >= br.y && l.y <= br.y + br.h) {
          this.hitBrick(j);
          this.lasers.splice(i, 1);
          break;
        }
      }
    }

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.stuck) {
        b.x = this.paddleX + b.stickOff;
        b.y = 175;
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < 13) {
        b.x = 13;
        b.vx = Math.abs(b.vx);
        this.audio.playSfx('click');
      } else if (b.x > 307) {
        b.x = 307;
        b.vx = -Math.abs(b.vx);
        this.audio.playSfx('click');
      }
      if (b.y < 19) {
        b.y = 19;
        b.vy = Math.abs(b.vy);
        this.audio.playSfx('click');
      }

      if (b.vy > 0 && b.y >= 177 && b.y <= 186 && Math.abs(b.x - this.paddleX) <= half + 4) {
        if (this.mode === 'catch') {
          b.stuck = true;
          b.stickOff = Math.max(-half + 3, Math.min(half - 3, b.x - this.paddleX));
          this.audio.playSfx('click');
        } else {
          const hitNorm = (b.x - this.paddleX) / half;
          const spd = Math.min(215, Math.hypot(b.vx, b.vy) + 3);
          const angle = hitNorm * 1.15;
          b.vx = Math.sin(angle) * spd;
          b.vy = -Math.cos(angle) * spd;
          b.y = 176;
          this.audio.playSfx('polePlant');
        }
      }

      // Ball vs Drones
      for (let d = this.drones.length - 1; d >= 0; d--) {
        if (Math.hypot(b.x - this.drones[d].x, b.y - this.drones[d].y) < 9) {
          this.score += 300;
          b.vy = -b.vy;
          this.audio.playSfx('shotgun');
          this.drones.splice(d, 1);
          break;
        }
      }

      for (let j = this.bricks.length - 1; j >= 0; j--) {
        const br = this.bricks[j];
        if (b.x + 3 >= br.x && b.x - 3 <= br.x + br.w && b.y + 3 >= br.y && b.y - 3 <= br.y + br.h) {
          const overlapX = Math.min(b.x + 3 - br.x, br.x + br.w - (b.x - 3));
          const overlapY = Math.min(b.y + 3 - br.y, br.y + br.h - (b.y - 3));
          if (overlapX < overlapY) b.vx = -b.vx;
          else b.vy = -b.vy;
          this.hitBrick(j);
          break;
        }
      }

      if (b.y > 202) this.balls.splice(i, 1);
    }

    // Capsules
    for (let i = this.capsules.length - 1; i >= 0; i--) {
      const c = this.capsules[i];
      c.y += 66 * dt;
      if (c.y >= 176 && c.y <= 190 && Math.abs(c.x - this.paddleX) <= half + 8) {
        this.score += 250;
        this.audio.playSfx('cheer');
        if (c.kind === 'E') {
          this.paddleW = 68;
          this.mode = 'normal';
        } else if (c.kind === 'L') {
          this.paddleW = 44;
          this.mode = 'laser';
        } else if (c.kind === 'C') {
          this.paddleW = 44;
          this.mode = 'catch';
        } else if (c.kind === 'S') {
          for (const b of this.balls) {
            b.vx *= 0.72;
            b.vy *= 0.72;
          }
        } else if (c.kind === 'B') {
          this.warpOpen = true;
        } else if (c.kind === 'D' && this.balls.length > 0) {
          const ref = this.balls[0];
          this.balls.push({ x: ref.x, y: ref.y, vx: -85, vy: -135, stuck: false, stickOff: 0 });
          this.balls.push({ x: ref.x, y: ref.y, vx: 85, vy: -135, stuck: false, stickOff: 0 });
        }
        this.capsules.splice(i, 1);
      } else if (c.y > 202) {
        this.capsules.splice(i, 1);
      }
    }

    if (this.balls.length === 0) {
      this.lives--;
      this.audio.playSfx('fail');
      if (this.lives <= 0) {
        this.phase = 'gameover';
        this.timer = 0;
      } else {
        this.resetBall();
      }
      return;
    }

    // Stage cleared when all non-gold bricks are gone!
    if (!this.bricks.some((b) => b.hp < 99)) {
      this.score += 1000;
      this.audio.playSfx('cheer');
      this.phase = 'clear';
      this.timer = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#090510';
    ctx.fillRect(0, 0, 320, 200);
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.drawImage(this.assets.images.libParanoidBg, 0, 0, 320, 200);
    ctx.restore();

    ctx.fillStyle = '#41154a';
    ctx.fillRect(0, 16, 10, 184);
    ctx.fillRect(310, 16, 10, this.warpOpen ? 154 : 184);
    if (this.warpOpen) {
      ctx.fillStyle = Math.floor(this.timer * 10) % 2 === 0 ? '#a9ff9f' : '#42e8ff';
      ctx.fillRect(310, 170, 10, 24);
    }

    this.font.draw(ctx, `1UP ${String(this.score).padStart(6, '0')}`, 6, 4, '#ff4fd8', 1, 'left');
    this.font.draw(ctx, `ROUND ${this.stage}`, 160, 4, '#42e8ff', 1, 'center');
    this.font.draw(ctx, `VAUS ${this.lives}`, 314, 4, '#edf171', 1, 'right');

    for (const br of this.bricks) {
      ctx.fillStyle = br.col;
      ctx.fillRect(br.x, br.y, br.w, br.h);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fillRect(br.x, br.y, br.w, 2);
    }

    for (const dr of this.drones) {
      ctx.strokeStyle = '#42e8ff';
      ctx.save();
      ctx.translate(Math.round(dr.x), Math.round(dr.y));
      ctx.rotate(this.timer * 5);
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }

    const capCol: Record<Capsule['kind'], string> = {
      E: '#42a5ff', L: '#ff4455', C: '#56ac4d', D: '#42e8ff', S: '#ff8f3a', B: '#ff4fd8',
    };
    for (const c of this.capsules) {
      ctx.fillStyle = capCol[c.kind];
      ctx.fillRect(Math.round(c.x - 8), Math.round(c.y - 4), 16, 9);
      this.font.draw(ctx, c.kind, Math.round(c.x), Math.round(c.y - 3), '#ffffff', 1, 'center');
    }

    ctx.fillStyle = '#edf171';
    for (const l of this.lasers) ctx.fillRect(Math.round(l.x - 1), Math.round(l.y), 2, 7);

    const px = Math.round(this.paddleX - this.paddleW / 2);
    ctx.fillStyle = this.mode === 'laser' ? '#ff4455' : this.mode === 'catch' ? '#56ac4d' : '#42e8ff';
    ctx.fillRect(px, 180, this.paddleW, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px + 4, 181, this.paddleW - 8, 2);

    ctx.fillStyle = '#ffffff';
    for (const b of this.balls) ctx.fillRect(Math.round(b.x - 2), Math.round(b.y - 2), 5, 5);

    if (this.phase === 'intro') {
      ctx.drawImage(this.assets.images.libParanoidBg, 0, 16, 320, 184);
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(0, 178, 320, 22);
      this.font.draw(ctx, 'PARANOID (1991) - PRESS FIRE', 160, 185, '#edf171', 1, 'center');
    } else if (this.phase === 'clear' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(46, 66, 228, 68);
      ctx.strokeStyle = '#ff4fd8';
      ctx.strokeRect(47, 67, 226, 66);
      this.font.draw(
        ctx,
        this.phase === 'clear' ? `ROUND ${this.stage} CLEAR!` : this.lives > 0 ? 'DOH DEFEATED!' : 'GAME OVER',
        160,
        82,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 102, '#ffffff', 1, 'center');
    }
  }
}
