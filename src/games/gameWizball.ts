import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Drop {
  x: number;
  y: number;
  vy: number;
  color: 0 | 1 | 2; // 0=R, 1=G, 2=B
}
interface OrbEnemy {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: 0 | 1 | 2;
  hp: number;
}
interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * WIZBALL (1987 Sensible Software / Mindscape — WIZBALL.T64).
 * Surreal horizontal-scrolling paint-restoration shooter!
 * Start in a monochrome grey world; control bouncing/hovering Wizball + Catellite turret,
 * blast colour orbs into RED / GREEN / BLUE paint droplets and literally paint the landscape back to full colour!
 */
export class GameWizball implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private level = 1;
  private score = 0;
  private lives = 3;
  private wx = 86;
  private wy = 110;
  private vx = 0;
  private vy = 0;
  private scrollX = 0;
  private fireCd = 0;
  private invuln = 0;

  // Real-time RGB restoration cauldrons (0..100 each!)
  private rgb = [0, 0, 0];
  private targetRgb = [60, 60, 60];
  private enemies: OrbEnemy[] = [];
  private drops: Drop[] = [];
  private shots: Shot[] = [];
  private spawnTimer = 0;
  private phase: 'intro' | 'playing' | 'level_clear' | 'gameover' = 'intro';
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
    this.level = 1;
    this.score = 0;
    this.lives = 3;
    this.phase = 'intro';
    this.timer = 0;
    this.setupLevel(1);
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private setupLevel(lv: number): void {
    this.level = lv;
    this.wx = 86;
    this.wy = 100;
    this.vx = 0;
    this.vy = 0;
    this.invuln = 1.2;
    this.rgb = [0, 0, 0];
    this.targetRgb = [50 + lv * 15, 50 + lv * 15, 50 + lv * 15];
    this.enemies = [];
    this.drops = [];
    this.shots = [];
    this.spawnTimer = 0.5;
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

    if (this.phase === 'level_clear') {
      if (this.timer > 1.8) {
        if (this.level >= 3) {
          this.phase = 'gameover';
          this.timer = 0;
        } else {
          this.setupLevel(this.level + 1);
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

    if (this.invuln > 0) this.invuln -= dt;
    if (this.fireCd > 0) this.fireCd -= dt;

    // Classic Wizball springy bounce + hover steering!
    if (input.left) this.vx -= 240 * dt;
    if (input.right) this.vx += 240 * dt;
    if (input.up) this.vy -= 260 * dt;
    if (input.down) this.vy += 200 * dt;

    this.vx *= 1 - dt * 2.2;
    this.vy += 120 * dt; // gentle wizball bounce gravity
    this.vy *= 1 - dt * 1.4;

    this.wx = Math.max(22, Math.min(298, this.wx + this.vx * dt));
    this.wy += this.vy * dt;
    if (this.wy < 28) {
      this.wy = 28;
      this.vy = Math.abs(this.vy) * 0.6;
    } else if (this.wy > 162) {
      this.wy = 162;
      this.vy = -Math.max(85, Math.abs(this.vy) * 0.85);
      this.audio.playSfx('click');
    }
    this.scrollX += (42 + this.vx * 0.4) * dt;

    // Dual shot (Wizball + Catellite satellite!)
    if ((input.fire || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.2;
      this.audio.playSfx('rifle');
      const dir = this.vx < -15 ? -1 : 1;
      this.shots.push({ x: this.wx + dir * 10, y: this.wy, vx: dir * 210, vy: 0 });
      // Catellite orbits cleanly above-behind Wizball
      const cx = this.wx + Math.cos(this.timer * 4) * 18;
      const cy = this.wy - 14 + Math.sin(this.timer * 4) * 8;
      this.shots.push({ x: cx, y: cy, vx: dir * 195, vy: -22 });
    }

    // Spawn colour orbs (prioritizing missing RGB channels!)
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < 7) {
      this.spawnTimer = Math.max(0.55, 1.15 - this.level * 0.12);
      const neededCols: (0 | 1 | 2)[] = [];
      for (let c = 0; c < 3; c++) {
        if (this.rgb[c] < this.targetRgb[c]) neededCols.push(c as 0 | 1 | 2);
      }
      const color = neededCols.length > 0 ? neededCols[Math.floor(Math.random() * neededCols.length)] : 0;
      const fromRight = Math.random() < 0.75;
      this.enemies.push({
        x: fromRight ? 324 : -4,
        y: 34 + Math.random() * 116,
        vx: (fromRight ? -1 : 1) * (44 + this.level * 12),
        vy: (Math.random() - 0.5) * 45,
        color,
        hp: 1,
      });
    }

    // Shots vs Enemies
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 0 || s.x > 320 || s.y < 16 || s.y > 180) {
        this.shots.splice(i, 1);
        continue;
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (Math.hypot(s.x - e.x, s.y - e.y) < 11) {
          this.score += 120;
          this.audio.playSfx('clayHit');
          this.drops.push({ x: e.x, y: e.y, vy: 36, color: e.color });
          this.enemies.splice(j, 1);
          this.shots.splice(i, 1);
          break;
        }
      }
    }

    // Enemies movement & collision
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y < 28 || e.y > 158) e.vy = -e.vy;
      if (e.x < -16 || e.x > 336) {
        this.enemies.splice(i, 1);
        continue;
      }
      if (this.invuln <= 0 && Math.hypot(this.wx - e.x, this.wy - e.y) < 13) {
        this.lives--;
        this.invuln = 1.5;
        this.audio.playSfx('fail');
        this.enemies.splice(i, 1);
        if (this.lives <= 0) {
          this.phase = 'gameover';
          this.timer = 0;
        }
      }
    }

    // Collect glowing paint droplets -> fill R / G / B cauldrons!
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += d.vy * dt;
      const cx = this.wx + Math.cos(this.timer * 4) * 18;
      const cy = this.wy - 14 + Math.sin(this.timer * 4) * 8;
      if (Math.hypot(this.wx - d.x, this.wy - d.y) < 16 || Math.hypot(cx - d.x, cy - d.y) < 16) {
        this.rgb[d.color] = Math.min(this.targetRgb[d.color], this.rgb[d.color] + 15);
        this.score += 250;
        this.audio.playSfx('beep');
        this.drops.splice(i, 1);
      } else if (d.y > 176) {
        this.drops.splice(i, 1);
      }
    }

    if (this.rgb[0] >= this.targetRgb[0] && this.rgb[1] >= this.targetRgb[1] && this.rgb[2] >= this.targetRgb[2]) {
      this.score += 1500;
      this.audio.playSfx('cheer');
      this.phase = 'level_clear';
      this.timer = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Dynamic monochrome -> full-colour landscape transformation as you collect R, G, B droplets!
    const rPct = this.rgb[0] / this.targetRgb[0];
    const gPct = this.rgb[1] / this.targetRgb[1];
    const bPct = this.rgb[2] / this.targetRgb[2];

    const skyR = Math.round(28 + rPct * 40);
    const skyG = Math.round(28 + gPct * 25);
    const skyB = Math.round(32 + bPct * 115);
    ctx.fillStyle = `rgb(${skyR},${skyG},${skyB})`;
    ctx.fillRect(0, 16, 320, 156);

    // Surreal scrolling C64 arches & pyramids gaining colour!
    const archR = Math.round(90 + rPct * 145);
    const archG = Math.round(90 + gPct * 110);
    const archB = Math.round(95 + bPct * 120);
    const offset = ((Math.floor(this.scrollX) % 64) + 64) % 64;
    ctx.fillStyle = `rgb(${archR},${archG},${archB})`;
    for (let x = -offset; x < 340; x += 64) {
      ctx.fillRect(x, 128, 32, 44);
      ctx.fillStyle = `rgb(${skyR},${skyG},${skyB})`;
      ctx.fillRect(x + 8, 140, 16, 32);
      ctx.fillStyle = `rgb(${archR},${archG},${archB})`;
    }
    // Ground floor
    ctx.fillStyle = `rgb(${Math.round(65 + rPct * 60)},${Math.round(65 + gPct * 130)},${Math.round(65 + bPct * 40)})`;
    ctx.fillRect(0, 170, 320, 12);

    // Top HUD
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `SCORE ${String(this.score).padStart(6, '0')}`, 6, 4, '#ffffff', 1, 'left');
    this.font.draw(ctx, `LAND ${this.level}/3`, 160, 4, '#4dffb8', 1, 'center');
    this.font.draw(ctx, `LIVES ${this.lives}`, 314, 4, '#ff66cc', 1, 'right');

    // Bottom RGB Paint Cauldron Gauges
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 182, 320, 18);
    const cols = ['#ff4455', '#56ac4d', '#42a5ff'];
    const labels = ['R', 'G', 'B'];
    for (let c = 0; c < 3; c++) {
      const bx = 14 + c * 102;
      this.font.draw(ctx, labels[c], bx, 187, cols[c], 1, 'left');
      ctx.fillStyle = '#2a2a2a';
      ctx.fillRect(bx + 12, 187, 78, 8);
      ctx.fillStyle = cols[c];
      ctx.fillRect(bx + 12, 187, Math.round((this.rgb[c] / this.targetRgb[c]) * 78), 8);
    }

    // Droplets & Enemies (C64 Wizball sprite atlas)
    const atlas = this.assets.images.romWizballAtlas;
    for (const d of this.drops) {
      ctx.drawImage(atlas, 2 * 16, 0, 16, 16, Math.round(d.x - 6), Math.round(d.y - 7), 12, 14);
      ctx.fillStyle = cols[d.color];
      ctx.fillRect(Math.round(d.x - 2), Math.round(d.y - 1), 4, 4);
    }
    for (const e of this.enemies) {
      ctx.drawImage(atlas, 3 * 16, 0, 16, 16, Math.round(e.x - 8), Math.round(e.y - 8), 16, 16);
    }

    // Shots
    ctx.fillStyle = '#edf171';
    for (const s of this.shots) ctx.fillRect(Math.round(s.x - 2), Math.round(s.y - 1), 5, 2);

    // Wizball (slot 0) + Orbiting Catellite (slot 1)
    if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
      const wx = Math.round(this.wx);
      const wy = Math.round(this.wy);
      ctx.drawImage(atlas, 0, 0, 16, 16, wx - 9, wy - 9, 18, 18);
      const cx = Math.round(this.wx + Math.cos(this.timer * 4) * 18);
      const cy = Math.round(this.wy - 14 + Math.sin(this.timer * 4) * 8);
      ctx.drawImage(atlas, 16, 0, 16, 16, cx - 7, cy - 7, 14, 14);
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(22, 36, 276, 126);
      ctx.strokeStyle = '#4dffb8';
      ctx.lineWidth = 2;
      ctx.strokeRect(23, 37, 274, 124);
      this.font.draw(ctx, 'WIZBALL (1987)', 160, 46, '#ff66cc', 1, 'center');
      this.font.draw(ctx, `${this.cfg.playerName} - FARB-MISSION`, 160, 62, '#4dffb8', 1, 'center');
      this.font.draw(ctx, 'SCHIESSE FARB-KUGELN AB!', 160, 84, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'SAMMLE R, G, B TROPFEN EIN', 160, 98, '#edf171', 1, 'center');
      this.font.draw(ctx, 'UND FAERBE DIE WELT ZURUECK!', 160, 112, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 138, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'level_clear' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.86)';
      ctx.fillRect(42, 64, 236, 72);
      ctx.strokeStyle = '#4dffb8';
      ctx.strokeRect(43, 65, 234, 70);
      this.font.draw(
        ctx,
        this.phase === 'level_clear' ? `LAND ${this.level} VOLL FARBE!` : this.lives > 0 ? 'WELT GERETTET!' : 'GAME OVER',
        160,
        82,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 102, '#ffffff', 1, 'center');
      if (this.phase === 'gameover') this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#4dffb8', 1, 'center');
    }
  }
}
