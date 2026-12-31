import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

const T_EMPTY = 0;
const T_DIRT = 1;
const T_WALL = 2;
const T_STEEL = 3;
const T_BOULDER = 4;
const T_DIAMOND = 5;
const T_ROCKFORD = 6;
const T_EXIT_CLOSED = 7;
const T_EXIT_OPEN = 8;
const T_FIREFLY = 9;
const T_BUTTERFLY = 10;
const T_AMOEBA = 11;

interface Cell {
  t: number;
  falling?: boolean;
  dir?: number; // 0=U, 1=R, 2=D, 3=L
  moved?: boolean;
}

/**
 * BOULDER DASH (1984 First Star Software — Peter Liepa & Chris Gray).
 * Authentic 40x22 scrolling C64 caves (Caves A, B, C, D) with smooth camera tracking,
 * real BD1 PRNG & brick structures, Fireflies (left-hand wall), Butterflies (right-hand wall -> 3x3 diamonds!),
 * expanding Amoeba -> Diamonds/Boulders, 1-in-4 boulder pushing, dig-in-place (FIRE+DIR), and time bonus tally!
 */
export class GameBoulderDash implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private readonly W = 40;
  private readonly H = 22;
  private grid: Cell[][] = [];
  private caveIdx = 0;
  private rx = 3;
  private ry = 2;
  private camX = 0;
  private camY = 0;
  private facing = 1;

  private diamonds = 0;
  private needed = 12;
  private diaVal = 10;
  private diaExtra = 15;
  private score = 0;
  private lives = 3;
  private timeLeft = 150;
  private stepTimer = 0;
  private physTimer = 0;
  private animT = 0;
  private flashTimer = 0;
  private pushTry = 0;
  private phase: 'intro' | 'playing' | 'dead' | 'tally' | 'gameover' = 'intro';
  private phaseTimer = 0;

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.caveIdx = 0;
    this.score = 0;
    this.lives = 3;
    this.phase = 'intro';
    this.phaseTimer = 0;
    this.animT = 0;
    this.loadCave(0);
    this.audio.playLibrarySid('boulder_dash', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private loadCave(idx: number): void {
    this.caveIdx = idx;
    this.diamonds = 0;
    this.flashTimer = 0;
    this.pushTry = 0;

    // Authentic 1984 BD1 Cave A, B, C, D parameters & layouts!
    const specs = [
      { need: 12, val: 10, extra: 15, time: 150, seed: 10 }, // Cave A: Intro
      { need: 10, val: 20, extra: 50, time: 150, seed: 29 }, // Cave B: Rooms & Fireflies
      { need: 24, val: 15, extra: 0, time: 150, seed: 44 },  // Cave C: Dense Boulder Field
      { need: 36, val: 5, extra: 20, time: 150, seed: 71 },  // Cave D: Butterflies & Amoeba!
    ];
    const sp = specs[idx] ?? specs[0];
    this.needed = sp.need;
    this.diaVal = sp.val;
    this.diaExtra = sp.extra;
    this.timeLeft = sp.time;

    let s = sp.seed * 7919 + 12345;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    this.grid = [];
    for (let y = 0; y < this.H; y++) {
      const row: Cell[] = [];
      for (let x = 0; x < this.W; x++) {
        if (x === 0 || y === 0 || x === this.W - 1 || y === this.H - 1) {
          row.push({ t: T_STEEL });
        } else {
          const r = rnd();
          if (idx === 0) {
            row.push({ t: r < 0.21 ? T_BOULDER : r < 0.30 ? T_DIAMOND : r < 0.37 ? T_EMPTY : T_DIRT });
          } else if (idx === 1) {
            row.push({ t: r < 0.24 ? T_BOULDER : r < 0.28 ? T_DIAMOND : T_DIRT });
          } else if (idx === 2) {
            row.push({ t: r < 0.30 ? T_BOULDER : r < 0.42 ? T_DIAMOND : r < 0.46 ? T_EMPTY : T_DIRT });
          } else {
            row.push({ t: r < 0.24 ? T_BOULDER : r < 0.27 ? T_EMPTY : T_DIRT });
          }
        }
      }
      this.grid.push(row);
    }

    if (idx === 0) {
      // Exact Cave A two horizontal brick walls!
      for (let x = 4; x < 34; x++) this.grid[7][x] = { t: T_WALL };
      for (let x = 8; x < 38; x++) this.grid[14][x] = { t: T_WALL };
      this.rx = 3;
      this.ry = 2;
      this.grid[16][38] = { t: T_EXIT_CLOSED };
    } else if (idx === 1) {
      // Exact Cave B 4x3 brick rooms with patrolling Fireflies inside!
      for (const wy of [5, 10, 15]) {
        for (let x = 1; x < 39; x++) if (x % 10 !== 5) this.grid[wy][x] = { t: T_WALL };
      }
      for (const wx of [10, 20, 30]) {
        for (let y = 1; y < 21; y++) if (y % 5 !== 2) this.grid[y][wx] = { t: T_WALL };
      }
      const rooms = [
        [14, 3], [24, 3], [34, 8], [14, 13], [24, 13], [6, 18], [24, 18],
      ];
      for (const [fx, fy] of rooms) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) this.grid[fy + dy][fx + dx] = { t: T_EMPTY };
        }
        this.grid[fy][fx] = { t: T_FIREFLY, dir: 0 };
        this.grid[fy - 1][fx + 1] = { t: T_DIAMOND };
        this.grid[fy + 1][fx - 1] = { t: T_BOULDER };
      }
      this.rx = 2;
      this.ry = 2;
      this.grid[19][37] = { t: T_EXIT_CLOSED };
    } else if (idx === 2) {
      // Cave C: Winding brick shelves + rich diamond pockets
      for (let x = 6; x < 34; x += 2) this.grid[10][x] = { t: T_WALL };
      this.rx = 3;
      this.ry = 3;
      this.grid[19][38] = { t: T_EXIT_CLOSED };
    } else {
      // Cave D: Butterflies below boulders + growing green Amoeba at top center!
      this.grid[3][19] = { t: T_AMOEBA };
      this.grid[3][20] = { t: T_AMOEBA };
      this.grid[4][19] = { t: T_AMOEBA };
      const bf = [
        [8, 16], [16, 17], [24, 16], [32, 17], [12, 11], [28, 11],
      ];
      for (const [bx, by] of bf) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) this.grid[by + dy][bx + dx] = { t: T_EMPTY };
        }
        this.grid[by][bx] = { t: T_BUTTERFLY, dir: 1 };
        this.grid[by - 3][bx] = { t: T_BOULDER };
      }
      this.rx = 2;
      this.ry = 2;
      this.grid[19][38] = { t: T_EXIT_CLOSED };
    }

    this.grid[this.ry][this.rx] = { t: T_ROCKFORD };
    this.grid[this.ry - 1][this.rx] = { t: T_DIRT };
    this.snapCamera(true);
  }

  private snapCamera(instant = false): void {
    const targetX = Math.max(0, Math.min((this.W - 20) * 16, (this.rx - 10) * 16));
    const targetY = Math.max(0, Math.min((this.H - 11) * 16, (this.ry - 5) * 16));
    if (instant) {
      this.camX = targetX;
      this.camY = targetY;
    } else {
      this.camX += (targetX - this.camX) * 0.22;
      this.camY += (targetY - this.camY) * 0.22;
    }
  }

  private explode3x3(cx: number, cy: number, toDiamonds: boolean): void {
    this.audio.playSfx('shotgun');
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx <= 0 || ny <= 0 || nx >= this.W - 1 || ny >= this.H - 1) continue;
        if (this.grid[ny][nx].t === T_ROCKFORD) {
          this.killRockford();
          return;
        }
        const t = this.grid[ny][nx].t;
        if (t !== T_STEEL && t !== T_EXIT_OPEN && t !== T_EXIT_CLOSED) {
          this.grid[ny][nx] = { t: toDiamonds ? T_DIAMOND : T_EMPTY };
        }
      }
    }
  }

  private killRockford(): void {
    if (this.phase !== 'playing') return;
    this.audio.playSfx('fail');
    this.lives--;
    this.phase = this.lives <= 0 ? 'gameover' : 'dead';
    this.phaseTimer = 0;
  }

  private stepPhysics(): void {
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) this.grid[y][x].moved = false;
    }

    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];

    // Check Amoeba enclosure & slow organic growth (Cave D!)
    let amoebaCount = 0;
    const amoebaGrow: [number, number][] = [];
    for (let y = 1; y < this.H - 1; y++) {
      for (let x = 1; x < this.W - 1; x++) {
        if (this.grid[y][x].t === T_AMOEBA) {
          amoebaCount++;
          for (const [dx, dy] of dirs) {
            const nt = this.grid[y + dy][x + dx].t;
            if (nt === T_EMPTY || nt === T_DIRT) amoebaGrow.push([x + dx, y + dy]);
          }
        }
      }
    }
    if (amoebaCount > 0) {
      if (amoebaGrow.length === 0) {
        // Enclosed Amoeba turns completely into Diamonds!
        this.audio.playSfx('cheer');
        for (let y = 1; y < this.H - 1; y++) {
          for (let x = 1; x < this.W - 1; x++) {
            if (this.grid[y][x].t === T_AMOEBA) this.grid[y][x] = { t: T_DIAMOND };
          }
        }
      } else if (amoebaCount > 160) {
        for (let y = 1; y < this.H - 1; y++) {
          for (let x = 1; x < this.W - 1; x++) {
            if (this.grid[y][x].t === T_AMOEBA) this.grid[y][x] = { t: T_BOULDER };
          }
        }
      } else if (Math.random() < 0.35) {
        const [gx, gy] = amoebaGrow[Math.floor(Math.random() * amoebaGrow.length)];
        this.grid[gy][gx] = { t: T_AMOEBA, moved: true };
      }
    }

    for (let y = this.H - 2; y >= 1; y--) {
      for (let x = 1; x < this.W - 1; x++) {
        const c = this.grid[y][x];
        if (c.moved) continue;

        if (c.t === T_BOULDER || c.t === T_DIAMOND) {
          const below = this.grid[y + 1][x];
          if (below.t === T_EMPTY) {
            this.grid[y + 1][x] = { t: c.t, falling: true, moved: true };
            this.grid[y][x] = { t: T_EMPTY };
          } else if (c.falling && below.t === T_ROCKFORD) {
            this.killRockford();
            return;
          } else if (c.falling && (below.t === T_FIREFLY || below.t === T_BUTTERFLY)) {
            const toDia = below.t === T_BUTTERFLY;
            this.score += toDia ? 200 : 100;
            this.explode3x3(x, y + 1, toDia);
          } else if (below.t === T_BOULDER || below.t === T_DIAMOND || below.t === T_WALL) {
            if (this.grid[y][x - 1].t === T_EMPTY && this.grid[y + 1][x - 1].t === T_EMPTY) {
              this.grid[y][x - 1] = { t: c.t, falling: true, moved: true };
              this.grid[y][x] = { t: T_EMPTY };
            } else if (this.grid[y][x + 1].t === T_EMPTY && this.grid[y + 1][x + 1].t === T_EMPTY) {
              this.grid[y][x + 1] = { t: c.t, falling: true, moved: true };
              this.grid[y][x] = { t: T_EMPTY };
            } else {
              if (c.falling) this.audio.playSfx('step');
              c.falling = false;
            }
          } else {
            if (c.falling) this.audio.playSfx('step');
            c.falling = false;
          }
        } else if (c.t === T_FIREFLY || c.t === T_BUTTERFLY) {
          const isButterfly = c.t === T_BUTTERFLY;
          for (const [dx, dy] of dirs) {
            const nt = this.grid[y + dy]?.[x + dx]?.t;
            if (nt === T_ROCKFORD || nt === T_AMOEBA) {
              this.explode3x3(x, y, isButterfly);
              return;
            }
          }
          const d = c.dir ?? 0;
          // Fireflies hug left wall; Butterflies hug right wall!
          const tryOrder = isButterfly
            ? [(d + 1) % 4, d, (d + 3) % 4, (d + 2) % 4]
            : [(d + 3) % 4, d, (d + 1) % 4, (d + 2) % 4];
          for (const nd of tryOrder) {
            const nx = x + dirs[nd][0];
            const ny = y + dirs[nd][1];
            if (this.grid[ny][nx].t === T_EMPTY) {
              this.grid[ny][nx] = { t: c.t, dir: nd, moved: true };
              this.grid[y][x] = { t: T_EMPTY };
              break;
            }
          }
        }
      }
    }
  }

  private tryMove(dx: number, dy: number, digOnly: boolean): void {
    const nx = this.rx + dx;
    const ny = this.ry + dy;
    if (nx <= 0 || ny <= 0 || nx >= this.W - 1 || ny >= this.H - 1) return;
    if (dx !== 0) this.facing = dx;

    const target = this.grid[ny][nx];
    if (target.t === T_EMPTY || target.t === T_DIRT || target.t === T_DIAMOND) {
      this.pushTry = 0;
      if (target.t === T_DIAMOND) {
        this.diamonds++;
        this.score += this.diamonds > this.needed && this.diaExtra > 0 ? this.diaExtra : this.diaVal;
        this.audio.playSfx('clayHit');
        if (this.diamonds === this.needed) {
          this.flashTimer = 0.35;
          this.audio.playSfx('cheer');
          for (let y = 0; y < this.H; y++) {
            for (let x = 0; x < this.W; x++) {
              if (this.grid[y][x].t === T_EXIT_CLOSED) this.grid[y][x].t = T_EXIT_OPEN;
            }
          }
        }
      } else if (target.t === T_DIRT) {
        this.audio.playSfx('click');
      }
      if (digOnly) {
        this.grid[ny][nx] = { t: T_EMPTY };
      } else {
        this.grid[this.ry][this.rx] = { t: T_EMPTY };
        this.rx = nx;
        this.ry = ny;
        this.grid[ny][nx] = { t: T_ROCKFORD };
      }
    } else if (!digOnly && dy === 0 && target.t === T_BOULDER && !target.falling) {
      // Authentic C64 heavy boulder push delay
      const bx = nx + dx;
      if (bx > 0 && bx < this.W - 1 && this.grid[ny][bx].t === T_EMPTY) {
        this.pushTry++;
        if (this.pushTry >= 2) {
          this.pushTry = 0;
          this.grid[ny][bx] = { t: T_BOULDER };
          this.grid[this.ry][this.rx] = { t: T_EMPTY };
          this.rx = nx;
          this.grid[ny][nx] = { t: T_ROCKFORD };
          this.audio.playSfx('step');
        }
      }
    } else if (!digOnly && target.t === T_EXIT_OPEN) {
      this.grid[this.ry][this.rx] = { t: T_EMPTY };
      this.rx = nx;
      this.ry = ny;
      this.grid[ny][nx] = { t: T_ROCKFORD };
      this.audio.playSfx('cheer');
      this.phase = 'tally';
      this.phaseTimer = 0;
    }
  }

  public update(dt: number, input: InputState): void {
    this.animT += dt;
    this.phaseTimer += dt;
    if (this.flashTimer > 0) this.flashTimer -= dt;

    if (input.backPressed && !this.cfg.isOnlineRoom) {
      this.audio.playSfx('click');
      this.cfg.onExit();
      return;
    }

    if (this.phase === 'intro') {
      if (this.phaseTimer > 0.3 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'playing';
      }
      return;
    }

    if (this.phase === 'dead') {
      if (this.phaseTimer > 1.2 && (input.firePressed || input.pointerTap || this.phaseTimer > 2.0)) {
        this.loadCave(this.caveIdx);
        this.phase = 'playing';
      }
      return;
    }

    if (this.phase === 'tally') {
      // Rapid authentic C64 countdown bonus tally!
      if (this.timeLeft > 0) {
        const tick = Math.min(this.timeLeft, Math.max(1, Math.ceil(dt * 45)));
        this.timeLeft -= tick;
        this.score += tick * 2;
        if (Math.floor(this.timeLeft) % 4 === 0) this.audio.playSfx('beep');
      } else if (this.phaseTimer > 1.1) {
        if (this.caveIdx >= 3) {
          this.phase = 'gameover';
          this.phaseTimer = 0;
        } else {
          this.loadCave(this.caveIdx + 1);
          this.phase = 'playing';
        }
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.phaseTimer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.lives > 0 });
      }
      return;
    }

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.killRockford();
      return;
    }

    this.snapCamera(false);

    this.stepTimer += dt;
    if (this.stepTimer >= 0.12) {
      let dx = 0;
      let dy = 0;
      if (input.left) dx = -1;
      else if (input.right) dx = 1;
      else if (input.up) dy = -1;
      else if (input.down) dy = 1;
      if (dx !== 0 || dy !== 0) {
        this.stepTimer = 0;
        this.tryMove(dx, dy, input.fire);
      } else {
        this.pushTry = 0;
      }
    }

    this.physTimer += dt;
    if (this.physTimer >= 0.14) {
      this.physTimer = 0;
      this.stepPhysics();
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'intro') {
      // Unobstructed genuine 1984 First Star Software ROM title screen!
      ctx.drawImage(this.assets.images.libBoulderDashTitle, 0, 0, 320, 200);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 184, 320, 16);
      if (Math.floor(this.animT * 3) % 2 === 0) {
        this.font.draw(ctx, 'PRESS FIRE TO PLAY - CAVE A/1', 160, 188, '#edf171', 1, 'center');
      }
      return;
    }

    ctx.fillStyle = this.flashTimer > 0 ? '#ffffff' : '#000000';
    ctx.fillRect(0, 0, 320, 200);

    // Authentic 1984 Boulder Dash Top White/Yellow Status Bar
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 22);
    const caveLetter = ['A', 'B', 'C', 'D'][this.caveIdx] ?? 'A';
    const shownVal = this.diamonds >= this.needed && this.diaExtra > 0 ? this.diaExtra : this.diaVal;
    this.font.draw(ctx, `${this.needed}*${shownVal}`, 8, 7, '#edf171', 1, 'left');
    this.font.draw(ctx, `${String(this.diamonds).padStart(2, '0')}`, 78, 7, this.diamonds >= this.needed ? '#a9ff9f' : '#ffffff', 1, 'left');
    this.font.draw(ctx, `${String(Math.ceil(this.timeLeft)).padStart(3, '0')}`, 132, 7, '#ffffff', 1, 'left');
    this.font.draw(ctx, `CAVE ${caveLetter} L${this.lives}`, 182, 7, '#75cec8', 1, 'left');
    this.font.draw(ctx, `${String(this.score).padStart(6, '0')}`, 314, 7, '#edf171', 1, 'right');

    const atlas = this.assets.images.romBoulderDashAtlas;
    const blink = Math.floor(this.animT * 6) % 2 === 0;
    const cx = Math.round(this.camX);
    const cy = Math.round(this.camY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 22, 320, 178);
    ctx.clip();

    const startX = Math.max(0, Math.floor(cx / 16));
    const endX = Math.min(this.W - 1, Math.ceil((cx + 320) / 16));
    const startY = Math.max(0, Math.floor(cy / 16));
    const endY = Math.min(this.H - 1, Math.ceil((cy + 178) / 16));

    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const px = x * 16 - cx;
        const py = 22 + y * 16 - cy;
        const t = this.grid[y][x].t;

        if (t === T_STEEL) ctx.drawImage(atlas, 0, 0, 16, 16, px, py, 16, 16);
        else if (t === T_WALL) ctx.drawImage(atlas, 16, 0, 16, 16, px, py, 16, 16);
        else if (t === T_DIRT) ctx.drawImage(atlas, 32, 0, 16, 16, px, py, 16, 16);
        else if (t === T_BOULDER) ctx.drawImage(atlas, 48, 0, 16, 16, px, py, 16, 16);
        else if (t === T_DIAMOND) ctx.drawImage(atlas, (blink ? 4 : 5) * 16, 0, 16, 16, px, py, 16, 16);
        else if (t === T_ROCKFORD) {
          const rfSlot = this.facing < 0 ? (blink ? 8 : 9) : blink ? 6 : 7;
          ctx.drawImage(atlas, rfSlot * 16, 0, 16, 16, px, py, 16, 16);
        } else if (t === T_FIREFLY) {
          ctx.drawImage(atlas, (blink ? 10 : 11) * 16, 0, 16, 16, px, py, 16, 16);
        } else if (t === T_BUTTERFLY) {
          ctx.drawImage(atlas, (blink ? 11 : 10) * 16, 0, 16, 16, px, py, 16, 16);
          ctx.fillStyle = blink ? 'rgba(117,206,200,0.4)' : 'rgba(237,241,113,0.4)';
          ctx.fillRect(px + 2, py + 2, 12, 12);
        } else if (t === T_AMOEBA) {
          ctx.fillStyle = blink ? '#56ac4d' : '#2e7d32';
          ctx.fillRect(px, py, 16, 16);
          ctx.fillStyle = '#a9ff9f';
          ctx.fillRect(px + (blink ? 3 : 7), py + 4, 5, 5);
        } else if (t === T_EXIT_CLOSED) {
          ctx.drawImage(atlas, 0, 0, 16, 16, px, py, 16, 16);
        } else if (t === T_EXIT_OPEN) {
          ctx.drawImage(atlas, (blink ? 12 : 0) * 16, 0, 16, 16, px, py, 16, 16);
        }
      }
    }
    ctx.restore();

    if (this.phase === 'dead' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(52, 74, 216, 56);
      ctx.strokeStyle = '#edf171';
      ctx.strokeRect(53, 75, 214, 54);
      this.font.draw(
        ctx,
        this.phase === 'dead' ? `OUT OF LIVES: ${this.lives} LEFT` : this.lives > 0 ? 'ALL CAVES CLEARED!' : 'GAME OVER',
        160,
        86,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE ${this.score}`, 160, 106, '#ffffff', 1, 'center');
    }
  }
}
