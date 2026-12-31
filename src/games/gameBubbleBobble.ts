import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Plat {
  x: number;
  y: number;
  w: number;
}
interface Bubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  trapped: boolean;
  lightning?: boolean;
  letter?: string;
}
interface Monster {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angry: boolean;
  jumpCd: number;
}
interface Fruit {
  x: number;
  y: number;
  vy: number;
  pts: number;
}

/**
 * BUBBLE BOBBLE (1987 Taito / Firebird C64).
 * Authentic Bubble-Riding (hold UP while landing on floating bubbles to bounce high!),
 * Chain-Pop Multipliers (1000 -> 2000 -> 4000 -> 8000!), Lightning Bubbles, E-X-T-E-N-D letters,
 * "HURRY UP!" Angry Red Monsters, and 5 distinct Taito arcade cave layouts!
 */
export class GameBubbleBobble implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private round = 1;
  private score = 0;
  private lives = 3;
  private px = 34;
  private py = 172;
  private vx = 0;
  private vy = 0;
  private facing = 1;
  private onGround = false;
  private invuln = 0;
  private fireCd = 0;
  private roundTimer = 0;
  private hurry = false;
  private extendMask = [false, false, false, false, false, false];

  private plats: Plat[] = [];
  private bubbles: Bubble[] = [];
  private bolts: { x: number; y: number; vx: number }[] = [];
  private monsters: Monster[] = [];
  private fruits: Fruit[] = [];
  private popTexts: { x: number; y: number; txt: string; life: number }[] = [];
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
    this.round = 1;
    this.score = 0;
    this.lives = 3;
    this.extendMask = [false, false, false, false, false, false];
    this.phase = 'intro';
    this.timer = 0;
    this.loadRound(1);
    this.audio.playLibrarySid('bubble_bobble', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private loadRound(r: number): void {
    this.round = r;
    this.px = 32;
    this.py = 170;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.invuln = 1.2;
    this.roundTimer = 0;
    this.hurry = false;
    this.bubbles = [];
    this.bolts = [];
    this.fruits = [];
    this.popTexts = [];

    // 5 authentic Taito Bubble Bobble C64 Cave Layouts!
    if (r === 1) {
      // Cave 1: Classic 3-tier center + side ledges
      this.plats = [
        { x: 12, y: 186, w: 296 },
        { x: 12, y: 146, w: 48 }, { x: 84, y: 146, w: 152 }, { x: 260, y: 146, w: 48 },
        { x: 12, y: 106, w: 48 }, { x: 84, y: 106, w: 152 }, { x: 260, y: 106, w: 48 },
        { x: 12, y: 66, w: 48 },  { x: 84, y: 66, w: 152 },  { x: 260, y: 66, w: 48 },
      ];
    } else if (r === 2) {
      // Cave 2: Stepped Pyramid
      this.plats = [
        { x: 12, y: 186, w: 296 },
        { x: 42, y: 150, w: 236 },
        { x: 74, y: 114, w: 172 },
        { x: 108, y: 78, w: 104 },
        { x: 136, y: 46, w: 48 },
      ];
    } else if (r === 3) {
      // Cave 3: Twin Towers + Top Tunnel Drop
      this.plats = [
        { x: 12, y: 186, w: 116 }, { x: 192, y: 186, w: 116 },
        { x: 24, y: 144, w: 96 },  { x: 200, y: 144, w: 96 },
        { x: 24, y: 102, w: 96 },  { x: 200, y: 102, w: 96 },
        { x: 84, y: 62, w: 152 },
      ];
    } else if (r === 4) {
      // Cave 4: Alternating Zig-Zag Chutes
      this.plats = [
        { x: 12, y: 186, w: 296 },
        { x: 12, y: 148, w: 210 },
        { x: 98, y: 110, w: 210 },
        { x: 12, y: 72, w: 210 },
      ];
    } else {
      // Cave 5: High Vault (must ride bubbles with UP to reach upper chamber!)
      this.plats = [
        { x: 12, y: 186, w: 296 },
        { x: 56, y: 126, w: 208 },
        { x: 56, y: 68, w: 208 },
      ];
    }

    const mCount = 3 + r;
    this.monsters = Array.from({ length: mCount }, (_, i) => ({
      x: 92 + ((i * 44) % 160),
      y: 34 + (i % 3) * 32,
      vx: (i % 2 === 0 ? 1 : -1) * (40 + r * 5),
      vy: 0,
      angry: false,
      jumpCd: 1.5 + i * 0.6,
    }));

    // Spawn 1 ambient Lightning Bubble per round!
    this.bubbles.push({ x: 160, y: 180, vx: 0, vy: -22, life: 14, trapped: false, lightning: true });
  }

  private popBubbleChain(startIdx: number): void {
    // Authentic Bubble Bobble chain-pop: all touching bubbles burst together for exponential score!
    const queue = [this.bubbles[startIdx]];
    this.bubbles.splice(startIdx, 1);
    let trappedPopped = 0;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.lightning) {
        this.bolts.push({ x: cur.x, y: cur.y, vx: -this.facing * 195 });
        this.audio.playSfx('shotgun');
      }
      if (cur.letter) {
        const idx = 'EXTEND'.indexOf(cur.letter);
        if (idx >= 0) this.extendMask[idx] = true;
        if (this.extendMask.every(Boolean)) {
          this.lives++;
          this.extendMask = [false, false, false, false, false, false];
          this.popTexts.push({ x: 160, y: 90, txt: 'EXTEND 1UP!', life: 1.6 });
        }
      }
      if (cur.trapped) {
        trappedPopped++;
        const pts = 1000 * (1 << Math.min(3, trappedPopped - 1));
        this.score += pts;
        this.popTexts.push({ x: cur.x, y: cur.y, txt: `${pts}`, life: 0.9 });
        this.fruits.push({ x: cur.x, y: cur.y, vy: -95, pts: 500 * trappedPopped });
      } else {
        this.score += 10;
      }

      for (let j = this.bubbles.length - 1; j >= 0; j--) {
        if (Math.hypot(this.bubbles[j].x - cur.x, this.bubbles[j].y - cur.y) < 22) {
          queue.push(this.bubbles[j]);
          this.bubbles.splice(j, 1);
        }
      }
    }
    this.audio.playSfx(trappedPopped > 0 ? 'cheer' : 'click');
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
      if (this.timer > 1.4) {
        if (this.round >= 5) {
          this.phase = 'gameover';
          this.timer = 0;
        } else {
          this.loadRound(this.round + 1);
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
    this.roundTimer += dt;
    if (!this.hurry && this.roundTimer > 22) {
      this.hurry = true;
      for (const m of this.monsters) {
        m.angry = true;
        m.vx *= 1.45;
      }
      this.popTexts.push({ x: 160, y: 80, txt: 'HURRY UP!!', life: 1.8 });
      this.audio.playSfx('beep');
    }

    for (let i = this.popTexts.length - 1; i >= 0; i--) {
      this.popTexts[i].y -= 18 * dt;
      this.popTexts[i].life -= dt;
      if (this.popTexts[i].life <= 0) this.popTexts.splice(i, 1);
    }

    if (input.left) {
      this.vx = -88;
      this.facing = -1;
    } else if (input.right) {
      this.vx = 88;
      this.facing = 1;
    } else {
      this.vx = 0;
    }

    if (input.upPressed && this.onGround) {
      this.vy = -202;
      this.onGround = false;
      this.audio.playSfx('polePlant');
    }

    if ((input.firePressed || input.pointerTap) && this.fireCd <= 0 && this.bubbles.length < 16) {
      this.fireCd = 0.2;
      this.audio.playSfx('click');
      const giveLetter = Math.random() < 0.14 ? 'EXTEND'[Math.floor(Math.random() * 6)] : undefined;
      this.bubbles.push({
        x: this.px + this.facing * 12,
        y: this.py + 5,
        vx: this.facing * 155,
        vy: 0,
        life: 7.5,
        trapped: false,
        letter: giveLetter,
      });
    }

    this.vy = Math.min(220, this.vy + 440 * dt);
    const prevB = this.py + 14;
    this.px = Math.max(18, Math.min(302, this.px + this.vx * dt));
    this.py += this.vy * dt;
    if (this.py > 198) this.py = 18;

    this.onGround = false;
    for (const pl of this.plats) {
      if (this.px + 6 > pl.x && this.px - 6 < pl.x + pl.w && this.vy >= 0 && prevB <= pl.y + 6 && this.py + 14 >= pl.y) {
        this.py = pl.y - 14;
        this.vy = 0;
        this.onGround = true;
      }
    }

    // Update Lightning Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bt = this.bolts[i];
      bt.x += bt.vx * dt;
      for (let j = this.monsters.length - 1; j >= 0; j--) {
        const m = this.monsters[j];
        if (Math.hypot(bt.x - m.x, bt.y - m.y) < 15) {
          this.score += 2000;
          this.fruits.push({ x: m.x, y: m.y, vy: -100, pts: 1000 });
          this.monsters.splice(j, 1);
          this.audio.playSfx('cheer');
        }
      }
      if (bt.x < 8 || bt.x > 312) this.bolts.splice(i, 1);
    }

    // Update Bubbles (including BUBBLE-RIDING when holding UP while falling!)
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;
      if (Math.abs(b.vx) > 10) {
        b.x += b.vx * dt;
        b.vx *= 1 - dt * 4.2;
      } else {
        b.vx = (160 - b.x) * 0.25;
        b.vy = b.y > 30 ? -24 : Math.sin(this.timer * 3 + i) * 6;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      b.x = Math.max(20, Math.min(300, b.x));

      if (b.life < 7.25 && Math.hypot(this.px - b.x, this.py + 7 - b.y) < 14) {
        if (!b.trapped && input.up && this.vy > 0 && this.py + 8 <= b.y) {
          // Authentic Bubble Bounce!
          this.vy = -205;
          this.audio.playSfx('polePlant');
          continue;
        }
        this.popBubbleChain(i);
        break;
      }

      if (b.life <= 0) {
        if (b.trapped) {
          this.monsters.push({ x: b.x, y: b.y, vx: 72, vy: 0, angry: true, jumpCd: 1.0 });
        }
        this.bubbles.splice(i, 1);
      }
    }

    // Update Monsters
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      m.jumpCd -= dt;
      m.vy = Math.min(200, m.vy + 390 * dt);
      const pB = m.y + 13;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 18 || m.x > 302) m.vx = -m.vx;
      if (m.y > 198) m.y = 18;

      for (const pl of this.plats) {
        if (m.x + 5 > pl.x && m.x - 5 < pl.x + pl.w && m.vy >= 0 && pB <= pl.y + 6 && m.y + 13 >= pl.y) {
          m.y = pl.y - 13;
          m.vy = 0;
          if (m.jumpCd <= 0 && this.py < m.y - 16) {
            m.vy = -175;
            m.jumpCd = 2.1;
          }
        }
      }

      let caught = false;
      for (const b of this.bubbles) {
        if (!b.trapped && !b.lightning && Math.abs(b.vx) > 22 && Math.hypot(b.x - m.x, b.y - (m.y + 5)) < 14) {
          b.trapped = true;
          b.vx = 0;
          b.life = 7.0;
          this.monsters.splice(i, 1);
          this.audio.playSfx('ice');
          caught = true;
          break;
        }
      }
      if (caught) continue;

      if (this.invuln <= 0 && Math.hypot(this.px - m.x, this.py - m.y) < 12) {
        this.lives--;
        this.invuln = 1.8;
        this.px = 32;
        this.py = 170;
        this.audio.playSfx('fail');
        if (this.lives <= 0) {
          this.phase = 'gameover';
          this.timer = 0;
          return;
        }
      }
    }

    // Fruits
    for (let i = this.fruits.length - 1; i >= 0; i--) {
      const f = this.fruits[i];
      f.vy += 320 * dt;
      f.y += f.vy * dt;
      for (const pl of this.plats) {
        if (f.x >= pl.x && f.x <= pl.x + pl.w && f.vy > 0 && f.y + 6 >= pl.y && f.y <= pl.y + 10) {
          f.y = pl.y - 6;
          f.vy = 0;
        }
      }
      if (Math.hypot(this.px - f.x, this.py + 6 - f.y) < 15) {
        this.score += f.pts;
        this.popTexts.push({ x: f.x, y: f.y, txt: `${f.pts}`, life: 0.7 });
        this.audio.playSfx('beep');
        this.fruits.splice(i, 1);
      }
    }

    if (this.monsters.length === 0 && !this.bubbles.some((b) => b.trapped)) {
      this.score += 1000;
      this.audio.playSfx('cheer');
      this.phase = 'clear';
      this.timer = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);

    const atlas = this.assets.images.romBubbleBobbleAtlas;
    for (let wy = 16; wy < 200; wy += 12) {
      ctx.drawImage(atlas, 6 * 16, 0, 16, 16, 0, wy, 12, 12);
      ctx.drawImage(atlas, 6 * 16, 0, 16, 16, 308, wy, 12, 12);
    }

    this.font.draw(ctx, `1UP ${String(this.score).padStart(6, '0')}`, 6, 4, '#5ce1ff', 1, 'left');
    this.font.draw(ctx, `RND ${this.round}`, 136, 4, this.hurry ? '#ff5555' : '#edf171', 1, 'center');
    const ext = 'EXTEND';
    for (let i = 0; i < 6; i++) {
      this.font.draw(ctx, ext[i], 184 + i * 8, 4, this.extendMask[i] ? '#edf171' : '#3a3a3a', 1, 'left');
    }
    this.font.draw(ctx, `L${this.lives}`, 314, 4, '#a9ff9f', 1, 'right');

    for (const pl of this.plats) {
      for (let tx = pl.x; tx < pl.x + pl.w; tx += 12) {
        const tw = Math.min(12, pl.x + pl.w - tx);
        ctx.drawImage(atlas, 6 * 16, 0, 16, 8, tx, pl.y, tw, 7);
      }
    }

    for (const f of this.fruits) {
      ctx.drawImage(atlas, 5 * 16, 0, 16, 16, Math.round(f.x - 8), Math.round(f.y - 6), 16, 16);
    }

    for (const b of this.bubbles) {
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      ctx.drawImage(atlas, (b.trapped ? 4 : 3) * 16, 0, 16, 16, bx - 8, by - 8, 16, 16);
      if (b.lightning) this.font.draw(ctx, 'Z', bx, by - 4, '#edf171', 1, 'center');
      else if (b.letter) this.font.draw(ctx, b.letter, bx, by - 4, '#ff77c8', 1, 'center');
    }

    for (const bt of this.bolts) {
      ctx.fillStyle = '#edf171';
      ctx.fillRect(Math.round(bt.x - 6), Math.round(bt.y - 2), 12, 4);
    }

    for (const m of this.monsters) {
      ctx.save();
      ctx.translate(Math.round(m.x), Math.round(m.y));
      if (m.vx < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, 2 * 16, 0, 16, 16, -8, -2, 16, 16);
      if (m.angry) {
        ctx.fillStyle = 'rgba(255,40,40,0.45)';
        ctx.fillRect(-7, -1, 14, 14);
      }
      ctx.restore();
    }

    if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
      const dragonSlot = this.cfg.playerIndex % 2 === 1 ? 1 : 0;
      ctx.save();
      ctx.translate(Math.round(this.px), Math.round(this.py));
      if (this.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, dragonSlot * 16, 0, 16, 16, -8, -2, 16, 16);
      ctx.restore();
    }

    for (const pt of this.popTexts) {
      this.font.draw(ctx, pt.txt, Math.round(pt.x), Math.round(pt.y), '#edf171', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(26, 44, 268, 108);
      ctx.strokeStyle = '#5ce1ff';
      ctx.strokeRect(27, 45, 266, 106);
      this.font.draw(ctx, 'BUBBLE BOBBLE (1987 TAITO)', 160, 56, '#5ce1ff', 1, 'center');
      this.font.draw(ctx, 'NOW IT IS BEGINNING OF A', 160, 74, '#ff77c8', 1, 'center');
      this.font.draw(ctx, 'FANTASTIC STORY! LET US MAKE', 160, 88, '#ff77c8', 1, 'center');
      this.font.draw(ctx, 'HOLD UP ON BUBBLES = BOUNCE!', 160, 108, '#edf171', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE TO START', 160, 130, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'clear' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.86)';
      ctx.fillRect(46, 66, 228, 68);
      ctx.strokeStyle = '#5ce1ff';
      ctx.strokeRect(47, 67, 226, 66);
      this.font.draw(
        ctx,
        this.phase === 'clear' ? `ROUND ${this.round} CLEAR!` : this.lives > 0 ? 'HAPPY END!' : 'GAME OVER',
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
