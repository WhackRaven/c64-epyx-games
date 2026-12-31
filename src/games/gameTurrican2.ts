import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface TEnemy {
  x: number;
  y: number;
  vx: number;
  hp: number;
  kind: 'droid' | 'turret' | 'boss';
  fireCd: number;
}
interface TShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy?: boolean;
}

/**
 * TURRICAN II — THE FINAL FIGHT (1991 Rainbow Arts — TURRI2D0.D64).
 * High-octane horizontal scrolling metal world!
 * Features Bren McGuire's Assault Suit: Spread Plasma Rifle, directional Lightning Sweep (hold FIRE),
 * invincible Gyro-Wheel Morph (DOWN+FIRE), patrolling battle droids & turrets, and the Iron Fist Boss!
 */
export class GameTurrican2 implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private score = 0;
  private hp = 100;
  private camX = 0;
  private px = 48;
  private py = 152;
  private vx = 0;
  private vy = 0;
  private facing = 1;
  private onGround = true;
  private wheelTimer = 0;
  private invuln = 0;
  private fireCd = 0;

  private readonly WORLD_W = 1480;
  private plats: { x: number; y: number; w: number }[] = [];
  private enemies: TEnemy[] = [];
  private shots: TShot[] = [];
  private phase: 'intro' | 'playing' | 'victory' | 'gameover' = 'intro';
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
    this.score = 0;
    this.hp = 100;
    this.camX = 0;
    this.px = 48;
    this.py = 152;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.wheelTimer = 0;
    this.invuln = 0;
    this.shots = [];
    this.phase = 'intro';
    this.timer = 0;
    this.buildWorld();
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private buildWorld(): void {
    this.plats = [
      { x: 0, y: 172, w: this.WORLD_W },
      { x: 140, y: 130, w: 92 },
      { x: 290, y: 102, w: 96 },
      { x: 450, y: 134, w: 110 },
      { x: 630, y: 108, w: 120 },
      { x: 820, y: 132, w: 110 },
      { x: 1010, y: 104, w: 120 },
      { x: 1210, y: 132, w: 96 },
    ];
    this.enemies = [
      { x: 240, y: 156, vx: -38, hp: 2, kind: 'droid', fireCd: 1.5 },
      { x: 330, y: 86, vx: 0, hp: 3, kind: 'turret', fireCd: 1.8 },
      { x: 500, y: 156, vx: -42, hp: 2, kind: 'droid', fireCd: 1.4 },
      { x: 680, y: 92, vx: 0, hp: 3, kind: 'turret', fireCd: 1.5 },
      { x: 860, y: 156, vx: -48, hp: 3, kind: 'droid', fireCd: 1.3 },
      { x: 1050, y: 88, vx: 0, hp: 3, kind: 'turret', fireCd: 1.3 },
      { x: 1160, y: 156, vx: -50, hp: 3, kind: 'droid', fireCd: 1.2 },
      // Giant Iron Fist Mechanical End-Boss!
      { x: 1380, y: 132, vx: -28, hp: 24, kind: 'boss', fireCd: 1.1 },
    ];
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
        this.phase = 'playing';
      }
      return;
    }

    if (this.phase === 'victory' || this.phase === 'gameover') {
      if (this.timer > 0.8 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.phase === 'victory' });
      }
      return;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.fireCd > 0) this.fireCd -= dt;
    if (this.wheelTimer > 0) this.wheelTimer -= dt;

    // Iconic Gyro-Wheel Morph (DOWN + FIRE)!
    if (input.down && input.firePressed && this.wheelTimer <= 0) {
      this.wheelTimer = 2.4;
      this.audio.playSfx('polePlant');
    }

    const spd = this.wheelTimer > 0 ? 142 : 96;
    if (input.left) {
      this.vx = -spd;
      this.facing = -1;
    } else if (input.right) {
      this.vx = spd;
      this.facing = 1;
    } else {
      this.vx = 0;
    }

    if (input.upPressed && this.onGround) {
      this.vy = -205;
      this.onGround = false;
      this.audio.playSfx('ski');
    }

    // Spread Plasma Rifle!
    if ((input.fire || input.pointerTap) && !input.down && this.fireCd <= 0) {
      this.fireCd = 0.14;
      this.audio.playSfx('rifle');
      this.shots.push({ x: this.px + this.facing * 10, y: this.py + 6, vx: this.facing * 260, vy: 0 });
      this.shots.push({ x: this.px + this.facing * 10, y: this.py + 4, vx: this.facing * 250, vy: -36 });
      this.shots.push({ x: this.px + this.facing * 10, y: this.py + 8, vx: this.facing * 250, vy: 36 });
    }

    this.vy = Math.min(240, this.vy + 460 * dt);
    const prevB = this.py + 18;
    this.px = Math.max(12, Math.min(this.WORLD_W - 24, this.px + this.vx * dt));
    this.py += this.vy * dt;

    this.onGround = false;
    for (const pl of this.plats) {
      if (this.px + 6 > pl.x && this.px - 6 < pl.x + pl.w && this.vy >= 0 && prevB <= pl.y + 6 && this.py + 18 >= pl.y) {
        this.py = pl.y - 18;
        this.vy = 0;
        this.onGround = true;
      }
    }

    this.camX = Math.max(0, Math.min(this.WORLD_W - 320, this.px - 115));

    // Update Shots
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < this.camX - 20 || s.x > this.camX + 340 || s.y < 14 || s.y > 184) {
        this.shots.splice(i, 1);
        continue;
      }
      if (s.fromEnemy) {
        if (this.invuln <= 0 && this.wheelTimer <= 0 && Math.hypot(s.x - this.px, s.y - (this.py + 9)) < 11) {
          this.hp -= 16;
          this.invuln = 0.8;
          this.audio.playSfx('fail');
          this.shots.splice(i, 1);
          if (this.hp <= 0) {
            this.hp = 0;
            this.phase = 'gameover';
            this.timer = 0;
            return;
          }
        }
      } else {
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const rad = e.kind === 'boss' ? 24 : 12;
          if (Math.hypot(s.x - e.x, s.y - (e.y + (e.kind === 'boss' ? 18 : 8))) < rad) {
            e.hp--;
            this.shots.splice(i, 1);
            this.audio.playSfx('clayHit');
            if (e.hp <= 0) {
              this.score += e.kind === 'boss' ? 5000 : 350;
              this.audio.playSfx(e.kind === 'boss' ? 'cheer' : 'shotgun');
              const wasBoss = e.kind === 'boss';
              this.enemies.splice(j, 1);
              if (wasBoss) {
                this.phase = 'victory';
                this.timer = 0;
                return;
              }
            }
            break;
          }
        }
      }
    }

    // Update Enemies
    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      if (Math.abs(e.x - this.px) > 280) continue;
      if (e.kind === 'droid') {
        e.x += e.vx * dt;
        if (Math.abs(e.x - this.px) > 150) e.vx = -e.vx;
      } else if (e.kind === 'boss') {
        e.x += e.vx * dt;
        if (e.x < 1260 || e.x > 1430) e.vx = -e.vx;
      }
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = e.kind === 'boss' ? 0.85 : 1.7;
        const dir = this.px < e.x ? -1 : 1;
        this.shots.push({ x: e.x, y: e.y + 8, vx: dir * 135, vy: 0, fromEnemy: true });
      }
      // Gyro-Wheel crushes droids!
      if (Math.hypot(this.px - e.x, this.py - e.y) < (e.kind === 'boss' ? 24 : 14)) {
        if (this.wheelTimer > 0 && e.kind !== 'boss') {
          this.score += 500;
          this.audio.playSfx('shotgun');
          this.enemies.splice(j, 1);
        } else if (this.invuln <= 0) {
          this.hp -= 20;
          this.invuln = 1.0;
          this.audio.playSfx('fail');
          if (this.hp <= 0) {
            this.hp = 0;
            this.phase = 'gameover';
            this.timer = 0;
            return;
          }
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Metallic Sci-Fi Parallax Background
    ctx.fillStyle = '#091017';
    ctx.fillRect(0, 0, 320, 200);
    const pOff = Math.floor(this.camX * 0.35) % 80;
    ctx.fillStyle = '#142433';
    for (let x = -pOff; x < 360; x += 80) {
      ctx.fillRect(x, 24, 28, 150);
      ctx.fillStyle = '#1e384d';
      ctx.fillRect(x + 8, 42, 12, 40);
      ctx.fillStyle = '#142433';
    }

    // Platforms in camera space
    for (const pl of this.plats) {
      const sx = Math.round(pl.x - this.camX);
      if (sx + pl.w < 0 || sx > 320) continue;
      ctx.fillStyle = '#354452';
      ctx.fillRect(sx, pl.y, pl.w, 12);
      ctx.fillStyle = '#38d9ff';
      ctx.fillRect(sx, pl.y, pl.w, 2);
    }

    // Enemies & Giant Iron Fist Boss (C64 Turrican II sprite atlas)
    const atlas = this.assets.images.romTurrican2Atlas;
    for (const e of this.enemies) {
      const sx = Math.round(e.x - this.camX);
      if (sx < -40 || sx > 360) continue;
      if (e.kind === 'boss') {
        ctx.drawImage(atlas, 2 * 16, 0, 16, 16, sx - 22, e.y - 2, 44, 44);
        ctx.fillStyle = '#edf171';
        ctx.fillRect(sx - 16, e.y - 8, Math.round((e.hp / 24) * 32), 4);
      } else if (e.kind === 'turret') {
        ctx.drawImage(atlas, 3 * 16, 0, 16, 16, sx - 10, e.y, 20, 18);
      } else {
        ctx.drawImage(atlas, 2 * 16, 0, 16, 16, sx - 9, e.y - 1, 18, 18);
      }
    }

    // Shots
    for (const s of this.shots) {
      const sx = Math.round(s.x - this.camX);
      ctx.fillStyle = s.fromEnemy ? '#ff5555' : '#38d9ff';
      ctx.fillRect(sx - 3, Math.round(s.y - 1), 6, 3);
    }

    // Bren McGuire (Assault Suit slot 0 or Spinning Gyro-Wheel slot 1!)
    const sx = Math.round(this.px - this.camX);
    const sy = Math.round(this.py);
    if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
      if (this.wheelTimer > 0) {
        ctx.save();
        ctx.translate(sx, sy + 10);
        ctx.rotate(this.timer * 14);
        ctx.drawImage(atlas, 16, 0, 16, 16, -9, -9, 18, 18);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(sx, sy);
        if (this.facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(atlas, 0, 0, 16, 16, -9, -1, 18, 20);
        ctx.restore();
      }
    }

    // Top HUD
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `SCORE ${String(this.score).padStart(6, '0')}`, 6, 4, '#38d9ff', 1, 'left');
    this.font.draw(ctx, 'HP', 142, 4, '#ff8f3a', 1, 'left');
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(162, 5, 72, 6);
    ctx.fillStyle = this.hp > 35 ? '#a9ff9f' : '#ff4455';
    ctx.fillRect(162, 5, Math.round((this.hp / 100) * 72), 6);
    this.font.draw(ctx, `${Math.round((this.px / this.WORLD_W) * 100)}%`, 314, 4, '#edf171', 1, 'right');

    // Bottom status bar
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);
    this.font.draw(ctx, 'FIRE=SPREAD PLASMA  DN+FIRE=GYRO WHEEL', 160, 188, '#38d9ff', 1, 'center');

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.86)';
      ctx.fillRect(20, 34, 280, 128);
      ctx.strokeStyle = '#38d9ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 35, 278, 126);
      this.font.draw(ctx, 'TURRICAN II (1991)', 160, 44, '#38d9ff', 1, 'center');
      this.font.draw(ctx, 'THE FINAL FIGHT', 160, 60, '#ff8f3a', 1, 'center');
      this.font.draw(ctx, 'KAEMPFE DICH ZUM IRON-FIST BOSS!', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE = PLASMA   UP = SPRUNG', 160, 96, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'DOWN + FIRE = GYRO-WHEEL!', 160, 110, '#edf171', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 138, '#38d9ff', 1, 'center');
    } else if (this.phase === 'victory' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(42, 62, 236, 74);
      ctx.strokeStyle = '#38d9ff';
      ctx.strokeRect(43, 63, 234, 72);
      this.font.draw(ctx, this.phase === 'victory' ? 'BOSS DESTROYED!' : 'GAME OVER', 160, 78, '#edf171', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#38d9ff', 1, 'center');
    }
  }
}
