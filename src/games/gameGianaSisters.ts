import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'ground' | 'brick' | 'bonus' | 'used' | 'pipe';
  reward?: 'power' | 'diamond' | 'clock';
  bump: number;
}
interface PowerItem {
  x: number;
  y: number;
  vy: number;
  kind: 'punk' | 'wheel' | 'bolt' | 'clock';
}
interface Diamond {
  x: number;
  y: number;
  taken: boolean;
}
interface Enemy {
  x: number;
  y: number;
  vx: number;
  vy?: number;
  kind: 'owl' | 'worm' | 'fireball' | 'dragon';
  hp: number;
  alive: boolean;
  anim: number;
}
interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  homing: boolean;
  life: number;
}

/**
 * THE GREAT GIANA SISTERS (1987 Rainbow Arts — Armin Gessert, Manfred Trenz, Chris Huelsbeck).
 * Unobstructed 1987 ROM Title Cover -> Handcrafted Stage 1 (Overworld), Stage 2 (Crystal Cavern),
 * Stage 3 (Castle & Fire-Breathing Dragon Boss!), authentic power-up progression
 * (Blonde Giana -> Punk Giana -> Dream Wheel -> Homing Lightning -> Stopwatch!) & 100-Diamond 1UP!
 */
export class GameGianaSisters implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private stage = 1;
  private score = 0;
  private diamonds = 0;
  private lives = 3;
  private stageTimer = 99;
  private time = 0;
  private phase: 'title' | 'play' | 'stage_clear' | 'over' = 'title';
  private phaseTimer = 0;

  private px = 28;
  private py = 148;
  private pvx = 0;
  private pvy = 0;
  private facing = 1;
  private onGround = false;
  // 0=Blonde, 1=Punk (breaks bricks!), 2=FireWheel (single shot), 3=Lightning (homing twin shots!)
  private powerTier = 0;
  private freezeTimer = 0;
  private invuln = 0;
  private fireCd = 0;
  private camX = 0;
  private worldW = 1360;
  private goalX = 1290;

  private blocks: Block[] = [];
  private items: PowerItem[] = [];
  private gems: Diamond[] = [];
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private dragonFlames: { x: number; y: number; vx: number }[] = [];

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
    this.diamonds = 0;
    this.lives = 3;
    this.powerTier = 0;
    this.time = 0;
    this.phase = 'title';
    this.phaseTimer = 0;
    this.loadStage(1);
    this.audio.playLibrarySid('giana_sisters', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private addRow(x: number, y: number, pattern: string): void {
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];
      if (ch === '.') continue;
      this.blocks.push({
        x: x + i * 16,
        y,
        w: 16,
        h: 15,
        kind: ch === 'B' ? 'brick' : 'bonus',
        reward: ch === 'P' ? 'power' : ch === 'C' ? 'clock' : 'diamond',
        bump: 0,
      });
    }
  }

  private loadStage(st: number): void {
    this.stage = st;
    this.stageTimer = 99;
    this.px = 24;
    this.py = 148;
    this.pvx = 0;
    this.pvy = 0;
    this.facing = 1;
    this.invuln = 1.0;
    this.freezeTimer = 0;
    this.camX = 0;
    this.worldW = 1360;
    this.goalX = 1286;
    this.blocks = [];
    this.items = [];
    this.gems = [];
    this.enemies = [];
    this.shots = [];
    this.dragonFlames = [];

    if (st === 1) {
      // Handcrafted Stage 1: Iconic 1987 Overworld Daylight Layout!
      this.blocks.push({ x: 0, y: 170, w: 460, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 504, y: 170, w: 340, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 890, y: 170, w: 470, h: 30, kind: 'ground', bump: 0 });

      // Famous opening Question Block + 5-brick cluster with first Red Punk Ball!
      this.addRow(96, 122, '?');
      this.addRow(160, 122, 'BPB?B');
      this.addRow(192, 78, '?');

      // Twin Green Pipes & Owl Patrols
      this.blocks.push({ x: 288, y: 142, w: 24, h: 28, kind: 'pipe', bump: 0 });
      this.blocks.push({ x: 384, y: 130, w: 24, h: 40, kind: 'pipe', bump: 0 });
      this.enemies.push({ x: 230, y: 154, vx: -36, kind: 'owl', hp: 1, alive: true, anim: 0 });
      this.enemies.push({ x: 346, y: 154, vx: -38, kind: 'owl', hp: 1, alive: true, anim: 1 });

      // Mid-level high diamond skywalk + Dream Wheel power block!
      this.addRow(540, 122, 'BPB');
      this.addRow(596, 82, 'BBBBBB');
      for (let i = 0; i < 6; i++) this.gems.push({ x: 604 + i * 16, y: 60, taken: false });
      this.enemies.push({ x: 640, y: 154, vx: -42, kind: 'worm', hp: 1, alive: true, anim: 2 });
      this.enemies.push({ x: 760, y: 154, vx: -42, kind: 'owl', hp: 1, alive: true, anim: 3 });
      this.addRow(740, 122, '?C?');

      // Pre-exit Brick Pyramid Staircase + Diamond Arc!
      for (let step = 0; step < 5; step++) {
        for (let h = 0; h <= step; h++) {
          this.blocks.push({ x: 1060 + step * 16, y: 155 - h * 15, w: 16, h: 15, kind: 'brick', bump: 0 });
        }
      }
      for (let i = 0; i < 8; i++) {
        this.gems.push({ x: 920 + i * 16, y: 136 - Math.sin((i / 7) * Math.PI) * 34, taken: false });
      }
      this.enemies.push({ x: 980, y: 154, vx: -46, kind: 'owl', hp: 1, alive: true, anim: 4 });
    } else if (st === 2) {
      // Handcrafted Stage 2: Underground Crystal Cavern (ceiling + lava gaps + leaping fireballs!)
      this.blocks.push({ x: 0, y: 16, w: 1240, h: 14, kind: 'brick', bump: 0 });
      this.blocks.push({ x: 0, y: 170, w: 320, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 376, y: 170, w: 290, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 726, y: 170, w: 634, h: 30, kind: 'ground', bump: 0 });

      this.addRow(120, 122, 'BP?B');
      this.addRow(330, 134, 'BBB'); // Stepping stones over first cavern pit
      this.addRow(450, 112, 'B?P?B');
      this.addRow(676, 130, 'BBB');
      this.addRow(820, 118, 'BBBB?BBBB');
      this.blocks.push({ x: 1010, y: 136, w: 24, h: 34, kind: 'pipe', bump: 0 });

      for (let i = 0; i < 14; i++) this.gems.push({ x: 140 + i * 72, y: 94 + (i % 2) * 44, taken: false });
      this.enemies.push({ x: 240, y: 154, vx: -46, kind: 'worm', hp: 1, alive: true, anim: 0 });
      this.enemies.push({ x: 348, y: 165, vx: 0, vy: -175, kind: 'fireball', hp: 99, alive: true, anim: 1 });
      this.enemies.push({ x: 540, y: 154, vx: -50, kind: 'owl', hp: 1, alive: true, anim: 2 });
      this.enemies.push({ x: 700, y: 165, vx: 0, vy: -185, kind: 'fireball', hp: 99, alive: true, anim: 3 });
      this.enemies.push({ x: 920, y: 154, vx: -52, kind: 'owl', hp: 1, alive: true, anim: 4 });
    } else {
      // Handcrafted Stage 3: Dragon Castle Keep + Giant Green Dragon Boss on the Bridge!
      this.blocks.push({ x: 0, y: 170, w: 290, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 346, y: 170, w: 340, h: 30, kind: 'ground', bump: 0 });
      this.blocks.push({ x: 744, y: 170, w: 616, h: 30, kind: 'ground', bump: 0 });

      this.addRow(110, 120, 'BP?C');
      this.addRow(304, 134, 'BB');
      this.addRow(430, 110, 'B?P?B');
      this.addRow(700, 134, 'BB');
      this.addRow(880, 102, 'BBBB');
      for (let i = 0; i < 10; i++) this.gems.push({ x: 160 + i * 86, y: 84, taken: false });

      this.enemies.push({ x: 220, y: 154, vx: -52, kind: 'owl', hp: 1, alive: true, anim: 0 });
      this.enemies.push({ x: 520, y: 154, vx: -54, kind: 'worm', hp: 1, alive: true, anim: 1 });
      this.enemies.push({ x: 840, y: 154, vx: -56, kind: 'owl', hp: 1, alive: true, anim: 2 });
      // Giant Fire-Breathing Dragon Boss guarding the exit gate!
      this.enemies.push({ x: 1180, y: 138, vx: -28, kind: 'dragon', hp: 6, alive: true, anim: 0 });
    }
  }

  private collectDiamond(): void {
    this.diamonds++;
    this.score += 50;
    if (this.diamonds >= 100) {
      this.diamonds -= 100;
      this.lives++;
      this.audio.playSfx('cheer');
    } else {
      this.audio.playSfx('clayHit');
    }
  }

  private hurtPlayer(): void {
    if (this.invuln > 0) return;
    this.audio.playSfx('fail');
    if (this.powerTier > 0) {
      this.powerTier = 0;
      this.invuln = 1.6;
      return;
    }
    this.lives--;
    if (this.lives <= 0) {
      this.phase = 'over';
      this.phaseTimer = 0;
      this.audio.stopMusic();
      return;
    }
    this.px = Math.max(20, this.camX + 24);
    this.py = 80;
    this.pvx = 0;
    this.pvy = 0;
    this.invuln = 2.0;
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    if (input.backPressed && !this.cfg.isOnlineRoom) {
      this.cfg.onExit();
      return;
    }

    if (this.phase === 'title') {
      this.phaseTimer += dt;
      if (this.phaseTimer > 0.3 && (input.firePressed || input.pointerTap || input.upPressed)) {
        this.audio.playSfx('beep');
        this.phase = 'play';
      }
      return;
    }

    if (this.phase === 'stage_clear') {
      this.phaseTimer += dt;
      if (this.phaseTimer > 1.6 || (this.phaseTimer > 0.5 && (input.firePressed || input.pointerTap))) {
        if (this.stage < 3) {
          this.phase = 'play';
          this.loadStage(this.stage + 1);
        } else {
          this.phase = 'over';
          this.phaseTimer = 0;
        }
      }
      return;
    }

    if (this.phase === 'over') {
      this.phaseTimer += dt;
      if (this.phaseTimer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.lives > 0 });
      }
      return;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.fireCd > 0) this.fireCd -= dt;
    if (this.freezeTimer > 0) this.freezeTimer -= dt;
    this.stageTimer -= dt * 0.65;
    if (this.stageTimer <= 0) {
      this.stageTimer = 99;
      this.hurtPlayer();
      return;
    }

    // Horizontal acceleration with authentic C64 momentum!
    if (input.left) {
      this.pvx = Math.max(-112, this.pvx - 420 * dt);
      this.facing = -1;
    } else if (input.right) {
      this.pvx = Math.min(112, this.pvx + 420 * dt);
      this.facing = 1;
    } else {
      this.pvx *= 1 - Math.min(1, dt * 10);
    }

    // Authentic C64 UP = Jump (and FIRE also jumps if unarmed, or shoots Dream Wheel / Lightning if armed!)
    const wantsJump = input.upPressed || (this.powerTier < 2 && (input.firePressed || input.pointerTap));
    if (wantsJump && this.onGround) {
      this.pvy = -214;
      this.onGround = false;
      this.audio.playSfx('polePlant');
    }

    // Shoot Dream Wheel / Homing Lightning Bolt!
    if (this.powerTier >= 2 && (input.firePressed || input.pointerTap) && this.fireCd <= 0) {
      this.fireCd = 0.25;
      this.audio.playSfx('rifle');
      this.shots.push({
        x: this.px + 8 + this.facing * 8,
        y: this.py + 6,
        vx: this.facing * 190,
        vy: 30,
        homing: this.powerTier >= 3,
        life: 2.2,
      });
    }

    this.pvy = Math.min(250, this.pvy + 500 * dt);
    this.px = Math.max(this.camX + 4, Math.min(this.worldW - 18, this.px + this.pvx * dt));

    // Horizontal block collision
    for (const b of this.blocks) {
      if (this.py + 15 > b.y + 2 && this.py + 1 < b.y + b.h - 2) {
        if (this.pvx > 0 && this.px + 13 > b.x && this.px < b.x) {
          this.px = b.x - 13;
          this.pvx = 0;
        } else if (this.pvx < 0 && this.px < b.x + b.w && this.px + 13 > b.x + b.w) {
          this.px = b.x + b.w;
          this.pvx = 0;
        }
      }
    }

    const prevY = this.py;
    this.py += this.pvy * dt;
    this.onGround = false;

    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      if (b.bump > 0) b.bump = Math.max(0, b.bump - dt * 30);
      if (this.px + 12 > b.x && this.px + 1 < b.x + b.w) {
        if (this.pvy >= 0 && prevY + 16 <= b.y + 6 && this.py + 16 >= b.y) {
          this.py = b.y - 16;
          this.pvy = 0;
          this.onGround = true;
        } else if (this.pvy < 0 && prevY >= b.y + b.h - 5 && this.py <= b.y + b.h) {
          this.py = b.y + b.h;
          this.pvy = 25;
          b.bump = 5;
          if (b.kind === 'bonus') {
            b.kind = 'used';
            if (b.reward === 'power') {
              const nextKind: PowerItem['kind'] = this.powerTier === 0 ? 'punk' : this.powerTier === 1 ? 'wheel' : 'bolt';
              this.items.push({ x: b.x + 4, y: b.y - 12, vy: -90, kind: nextKind });
              this.audio.playSfx('beep');
            } else if (b.reward === 'clock') {
              this.items.push({ x: b.x + 4, y: b.y - 12, vy: -90, kind: 'clock' });
              this.audio.playSfx('beep');
            } else {
              this.collectDiamond();
            }
          } else if (b.kind === 'brick' && b.y > 30) {
            if (this.powerTier >= 1) {
              // Punk Giana shatters solid rock bricks with her spiky head!
              this.score += 50;
              this.blocks.splice(i, 1);
              this.audio.playSfx('shotgun');
            } else {
              this.audio.playSfx('click');
            }
          }
        }
      }
    }

    if (this.py > 204) {
      this.hurtPlayer();
      return;
    }

    this.camX = Math.max(this.camX, Math.min(this.worldW - 320, this.px - 116));

    // Power-up items
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.vy = Math.min(140, it.vy + 320 * dt);
      it.y += it.vy * dt;
      for (const b of this.blocks) {
        if (it.x + 8 > b.x && it.x < b.x + b.w && it.vy > 0 && it.y + 10 >= b.y && it.y <= b.y + 8) {
          it.y = b.y - 10;
          it.vy = 0;
        }
      }
      if (Math.hypot(this.px + 6 - (it.x + 4), this.py + 8 - (it.y + 5)) < 15) {
        this.score += 500;
        if (it.kind === 'punk') this.powerTier = Math.max(this.powerTier, 1);
        else if (it.kind === 'wheel') this.powerTier = Math.max(this.powerTier, 2);
        else if (it.kind === 'bolt') this.powerTier = 3;
        else if (it.kind === 'clock') this.freezeTimer = 8;
        this.audio.playSfx('cheer');
        this.items.splice(i, 1);
      }
    }

    for (const g of this.gems) {
      if (!g.taken && Math.hypot(this.px + 6 - g.x, this.py + 8 - g.y) < 14) {
        g.taken = true;
        this.collectDiamond();
      }
    }

    // Update Homing Dream Shots
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      if (s.homing) {
        const target = this.enemies.find((e) => e.alive && Math.abs(e.x - s.x) < 160);
        if (target) s.vy += Math.sign(target.y - s.y) * 320 * dt;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y > 162) s.vy = -Math.abs(s.vy);
      let hit = false;
      for (const e of this.enemies) {
        if (!e.alive || e.kind === 'fireball') continue;
        if (Math.hypot(s.x - (e.x + 8), s.y - (e.y + 8)) < (e.kind === 'dragon' ? 20 : 13)) {
          e.hp--;
          hit = true;
          if (e.hp <= 0) {
            e.alive = false;
            this.score += e.kind === 'dragon' ? 3000 : 200;
            this.audio.playSfx('cheer');
          } else {
            this.audio.playSfx('clayHit');
          }
          break;
        }
      }
      if (hit || s.life <= 0) this.shots.splice(i, 1);
    }

    // Enemies & Dragon Boss
    for (const e of this.enemies) {
      if (!e.alive || Math.abs(e.x - this.px) > 260) continue;
      e.anim += dt * 6;
      if (this.freezeTimer <= 0) {
        if (e.kind === 'fireball') {
          e.vy = (e.vy ?? 0) + 280 * dt;
          e.y += e.vy * dt;
          if (e.y > 186) {
            e.y = 186;
            e.vy = -185;
          }
        } else {
          e.x += e.vx * dt;
          if (e.kind === 'dragon') {
            if (e.x < 1080 || e.x > 1250) e.vx = -e.vx;
            if (Math.random() < dt * 1.1) {
              this.dragonFlames.push({ x: e.x - 10, y: e.y + 8, vx: -135 });
              this.audio.playSfx('shotgun');
            }
          } else {
            for (const b of this.blocks) {
              if (b.kind === 'pipe' && Math.abs(e.x - b.x) < 14 && e.y + 14 > b.y) e.vx = -e.vx;
            }
          }
        }
      }

      const rad = e.kind === 'dragon' ? 20 : 12;
      if (Math.hypot(this.px + 6 - (e.x + 7), this.py + 8 - (e.y + 8)) < rad) {
        if (e.kind !== 'fireball' && this.pvy > 0 && this.py + 12 < e.y + 8) {
          this.pvy = -165;
          e.hp--;
          if (e.hp <= 0) {
            e.alive = false;
            this.score += e.kind === 'dragon' ? 3000 : 200;
          }
          this.audio.playSfx('polePlant');
        } else {
          this.hurtPlayer();
          return;
        }
      }
    }

    for (let i = this.dragonFlames.length - 1; i >= 0; i--) {
      const df = this.dragonFlames[i];
      df.x += df.vx * dt;
      if (Math.hypot(this.px + 6 - df.x, this.py + 8 - df.y) < 11) {
        this.dragonFlames.splice(i, 1);
        this.hurtPlayer();
        return;
      }
      if (df.x < this.camX - 20) this.dragonFlames.splice(i, 1);
    }

    if (this.px >= this.goalX) {
      this.score += 1000 + Math.ceil(this.stageTimer) * 10;
      this.audio.playSfx('cheer');
      this.phase = 'stage_clear';
      this.phaseTimer = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'title') {
      ctx.drawImage(this.assets.images.romGianaCover, 0, 0, 320, 200);
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(0, 182, 320, 18);
      if (Math.floor(this.time * 3) % 2 === 0) {
        this.font.draw(ctx, 'PRESS FIRE TO START DREAMLAND', 160, 187, '#edf171', 1, 'center');
      }
      return;
    }

    ctx.fillStyle = this.stage === 1 ? '#5c94fc' : this.stage === 2 ? '#0e0b24' : '#240b1c';
    ctx.fillRect(0, 0, 320, 200);

    // Lava / Water in pits
    ctx.fillStyle = this.stage === 1 ? '#2e2c9b' : '#c44536';
    ctx.fillRect(0, 182, 320, 18);

    ctx.save();
    ctx.translate(-Math.round(this.camX), 0);

    const atlas = this.assets.images.romGianaAtlas;
    for (const b of this.blocks) {
      if (b.x + b.w < this.camX - 10 || b.x > this.camX + 330) continue;
      const by = b.y - b.bump;
      if (b.kind === 'ground') {
        for (let gx = b.x; gx < b.x + b.w; gx += 16) {
          const gw = Math.min(16, b.x + b.w - gx);
          ctx.drawImage(atlas, 7 * 16, 0, gw, 16, gx, by, gw, 16);
          ctx.drawImage(atlas, 7 * 16, 6, gw, 10, gx, by + 16, gw, b.h - 16);
        }
      } else if (b.kind === 'brick') {
        for (let gx = b.x; gx < b.x + b.w; gx += 16) {
          ctx.drawImage(atlas, 5 * 16, 0, 16, 16, gx, by, Math.min(16, b.x + b.w - gx), b.h);
        }
      } else if (b.kind === 'bonus') {
        ctx.drawImage(atlas, 6 * 16, 0, 16, 16, b.x, by, b.w, b.h);
      } else if (b.kind === 'used') {
        ctx.fillStyle = '#5c4b42';
        ctx.fillRect(b.x, by, b.w, b.h);
      } else if (b.kind === 'pipe') {
        ctx.fillStyle = '#38b764';
        ctx.fillRect(b.x, by, b.w, b.h);
        ctx.fillStyle = '#a9ff9f';
        ctx.fillRect(b.x - 2, by, b.w + 4, 6);
      }
    }

    // Exit Castle
    for (let gy = 118; gy < 170; gy += 14) {
      for (let gx = this.goalX; gx < this.goalX + 44; gx += 15) {
        ctx.drawImage(atlas, 5 * 16, 0, 16, 16, gx, gy, 15, 14);
      }
    }
    ctx.fillStyle = '#000000';
    ctx.fillRect(this.goalX + 14, 140, 16, 30);

    for (const it of this.items) {
      ctx.fillStyle = it.kind === 'punk' ? '#ff3366' : it.kind === 'clock' ? '#edf171' : '#4de8ff';
      ctx.beginPath();
      ctx.arc(Math.round(it.x + 5), Math.round(it.y + 5), 5, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const g of this.gems) {
      if (!g.taken) ctx.drawImage(atlas, 4 * 16, 0, 16, 16, Math.round(g.x - 7), Math.round(g.y - 7), 14, 14);
    }

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'dragon') {
        ctx.fillStyle = '#56ac4d';
        ctx.fillRect(Math.round(e.x - 10), Math.round(e.y - 6), 30, 34);
        ctx.fillStyle = '#edf171';
        ctx.fillRect(Math.round(e.x - 6), Math.round(e.y), 5, 5);
        ctx.fillStyle = '#ff5555';
        ctx.fillRect(Math.round(e.x - 8), Math.round(e.y - 12), Math.round((e.hp / 6) * 26), 3);
      } else if (e.kind === 'fireball') {
        ctx.fillStyle = '#ff8f3a';
        ctx.beginPath();
        ctx.arc(Math.round(e.x), Math.round(e.y), 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(Math.round(e.x + 7), Math.round(e.y));
        if (e.vx < 0) ctx.scale(-1, 1);
        ctx.drawImage(atlas, (e.kind === 'owl' ? 2 : 3) * 16, 0, 16, 16, -8, -1, 16, 16);
        ctx.restore();
      }
    }

    for (const df of this.dragonFlames) {
      ctx.fillStyle = '#ff5555';
      ctx.fillRect(Math.round(df.x - 5), Math.round(df.y - 2), 10, 4);
    }
    for (const s of this.shots) {
      ctx.fillStyle = s.homing ? '#4de8ff' : '#edf171';
      ctx.fillRect(Math.round(s.x - 4), Math.round(s.y - 2), 8, 4);
    }

    if (this.invuln <= 0 || Math.floor(this.time * 16) % 2 === 0) {
      ctx.save();
      ctx.translate(Math.round(this.px + 6), Math.round(this.py));
      if (this.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, (this.powerTier >= 1 ? 1 : 0) * 16, 0, 16, 16, -8, 0, 16, 16);
      ctx.restore();
    }
    ctx.restore();

    // Top HUD
    ctx.fillStyle = '#120d2e';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `GIANA ${String(this.score).padStart(6, '0')}`, 6, 4, '#ffffff', 1, 'left');
    this.font.draw(ctx, `DIA:${String(this.diamonds).padStart(2, '0')}`, 124, 4, '#4de8ff', 1, 'left');
    this.font.draw(ctx, `W1-${this.stage}`, 188, 4, '#ff5eb8', 1, 'left');
    this.font.draw(ctx, `L:${this.lives}`, 236, 4, '#a9ff9f', 1, 'left');
    this.font.draw(ctx, `T:${String(Math.ceil(this.stageTimer)).padStart(2, '0')}`, 314, 4, '#edf171', 1, 'right');

    if (this.phase === 'stage_clear' || this.phase === 'over') {
      ctx.drawImage(this.assets.images.romGianaCover, 0, 16, 320, 184);
      ctx.fillStyle = 'rgba(12,8,28,0.84)';
      ctx.fillRect(42, 68, 236, 60);
      ctx.strokeStyle = '#ff5eb8';
      ctx.strokeRect(42, 68, 236, 60);
      this.font.draw(
        ctx,
        this.phase === 'stage_clear' ? `STAGE ${this.stage} CLEAR!` : this.lives > 0 ? 'MARIA RESCUED! VICTORY!' : 'GAME OVER',
        160,
        80,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 100, '#ffffff', 1, 'center');
    }
  }
}
