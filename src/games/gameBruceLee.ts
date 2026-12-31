import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Platform {
  x: number;
  y: number;
  w: number;
}
interface Ladder {
  x: number;
  y1: number;
  y2: number;
}
interface Lantern {
  x: number;
  y: number;
  taken: boolean;
}
interface Spark {
  x: number;
  y: number;
  minX: number;
  maxX: number;
  vx: number;
}
interface Foe {
  kind: 'ninja' | 'yamo';
  x: number;
  y: number;
  vx: number;
  hp: number;
  stun: number;
}

/**
 * BRUCE LEE (1984 Datasoft — Ron Fortier & Kelly Day).
 * Genuine 1984 Garden Pagoda ROM screen -> Underground Trap Chambers (moving electric floor sparks,
 * exploding mines, climbing vines/ladders, Yamo & Black Ninja) -> Evil Fire-Wizard Finale!
 */
export class GameBruceLee implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private room = 0; // 0..4 (Room 4 = Evil Sorcerer Boss Chamber!)
  private score = 0;
  private lives = 4;
  private px = 28;
  private py = 164;
  private vx = 0;
  private vy = 0;
  private onGround = false;
  private onLadder = false;
  private facing = 1;
  private attackTimer = 0;
  private isFlyingKick = false;
  private invuln = 0;
  private ducking = false;
  private doorOpen = false;

  private platforms: Platform[] = [];
  private ladders: Ladder[] = [];
  private lanterns: Lantern[] = [];
  private sparks: Spark[] = [];
  private mines: { x: number; y: number; active: boolean }[] = [];
  private wizardBalls: { x: number; y: number; vx: number }[] = [];
  private wizardCd = 1.4;
  private foes: Foe[] = [];
  private phase: 'intro' | 'playing' | 'gameover' = 'intro';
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
    this.room = 0;
    this.score = 0;
    this.lives = 4;
    this.phase = 'intro';
    this.timer = 0;
    this.loadRoom(0);
    this.audio.playLibrarySid('bruce_lee', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private loadRoom(r: number): void {
    this.room = r;
    this.px = 24;
    this.py = r === 0 ? 164 : 74;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.attackTimer = 0;
    this.invuln = 1.1;
    this.onLadder = false;
    this.doorOpen = false;
    this.sparks = [];
    this.mines = [];
    this.wizardBalls = [];

    if (r === 0) {
      // Room 1: Exact 1984 Garden Pagoda matching libBruceLeeBg! Collect lanterns -> secret trapdoor opens!
      this.platforms = [
        { x: 0, y: 184, w: 320 },
        { x: 0, y: 98, w: 230 },
        { x: 210, y: 132, w: 110 },
      ];
      this.ladders = [
        { x: 146, y1: 98, y2: 184 },
        { x: 236, y1: 132, y2: 184 },
      ];
      this.lanterns = [
        { x: 54, y: 80, taken: false },
        { x: 120, y: 80, taken: false },
        { x: 188, y: 80, taken: false },
        { x: 274, y: 114, taken: false },
        { x: 102, y: 164, taken: false },
      ];
    } else if (r === 1) {
      // Room 2: Underground Spark Caverns (jump moving floor sparks!)
      this.platforms = [
        { x: 0, y: 184, w: 320 },
        { x: 12, y: 138, w: 130 },
        { x: 178, y: 138, w: 130 },
        { x: 54, y: 92, w: 212 },
      ];
      this.ladders = [
        { x: 76, y1: 92, y2: 184 },
        { x: 242, y1: 92, y2: 184 },
      ];
      this.lanterns = [
        { x: 36, y: 120, taken: false },
        { x: 284, y: 120, taken: false },
        { x: 126, y: 74, taken: false },
        { x: 194, y: 74, taken: false },
        { x: 160, y: 166, taken: false },
      ];
      this.sparks = [
        { x: 90, y: 181, minX: 30, maxX: 290, vx: 78 },
        { x: 160, y: 89, minX: 64, maxX: 254, vx: -62 },
      ];
    } else if (r === 2) {
      // Room 3: Minefield Escalator Vault
      this.platforms = [
        { x: 0, y: 184, w: 320 },
        { x: 0, y: 140, w: 118 },
        { x: 202, y: 140, w: 118 },
        { x: 82, y: 94, w: 156 },
      ];
      this.ladders = [
        { x: 102, y1: 94, y2: 184 },
        { x: 218, y1: 94, y2: 184 },
      ];
      this.lanterns = [
        { x: 26, y: 122, taken: false },
        { x: 294, y: 122, taken: false },
        { x: 132, y: 76, taken: false },
        { x: 188, y: 76, taken: false },
        { x: 160, y: 166, taken: false },
      ];
      this.mines = [
        { x: 64, y: 181, active: true },
        { x: 252, y: 181, active: true },
        { x: 160, y: 91, active: true },
      ];
      this.sparks = [{ x: 140, y: 181, minX: 80, maxX: 240, vx: 86 }];
    } else if (r === 3) {
      // Room 4: Gauntlet Before the Wizard
      this.platforms = [
        { x: 0, y: 184, w: 320 },
        { x: 28, y: 144, w: 86 },
        { x: 122, y: 116, w: 76 },
        { x: 212, y: 144, w: 86 },
        { x: 16, y: 86, w: 96 },
      ];
      this.ladders = [{ x: 266, y1: 144, y2: 184 }];
      this.lanterns = [
        { x: 66, y: 126, taken: false },
        { x: 160, y: 98, taken: false },
        { x: 252, y: 126, taken: false },
        { x: 290, y: 166, taken: false },
      ];
      this.sparks = [
        { x: 60, y: 181, minX: 20, maxX: 300, vx: 96 },
        { x: 240, y: 181, minX: 20, maxX: 300, vx: -92 },
      ];
    } else {
      // Room 5: EVIL FIRE-SORCERER SANCTUM! Touch all 3 magic seals to destroy the Wizard!
      this.platforms = [
        { x: 0, y: 184, w: 320 },
        { x: 18, y: 136, w: 86 },
        { x: 122, y: 102, w: 78 },
        { x: 216, y: 136, w: 88 },
      ];
      this.ladders = [{ x: 52, y1: 136, y2: 184 }];
      this.lanterns = [
        { x: 160, y: 84, taken: false },
        { x: 244, y: 118, taken: false },
        { x: 292, y: 118, taken: false }, // Final kill-switch behind the Sorcerer!
      ];
    }

    this.foes =
      r === 4
        ? [{ kind: 'yamo', x: 190, y: 164, vx: -48, hp: 3, stun: 0 }]
        : [
            { kind: 'ninja', x: 254, y: 164, vx: -46 - r * 6, hp: 2, stun: 0 },
            { kind: 'yamo', x: 168, y: r === 0 ? 78 : 74, vx: 38 + r * 5, hp: 3, stun: 0 },
          ];
  }

  private loseLife(): void {
    if (this.invuln > 0) return;
    this.lives--;
    this.invuln = 1.6;
    this.audio.playSfx('fail');
    if (this.lives <= 0) {
      this.phase = 'gameover';
      this.timer = 0;
    } else {
      this.px = 24;
      this.py = this.room === 0 ? 164 : 70;
      this.vx = 0;
      this.vy = 0;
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

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.lives > 0 && this.room >= 4 });
      }
      return;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.attackTimer > 0) this.attackTimer -= dt;

    // Ladder / Vine climbing
    const nearLadder = this.ladders.find((l) => Math.abs(this.px - l.x) < 11 && this.py + 18 >= l.y1 && this.py <= l.y2 + 4);
    if (nearLadder && (input.up || input.down)) {
      this.onLadder = true;
      this.px = nearLadder.x;
      this.vy = 0;
    }
    if (!nearLadder) this.onLadder = false;

    this.ducking = !this.onLadder && this.onGround && input.down;

    if (this.onLadder) {
      this.vx = 0;
      if (input.up) this.py -= 66 * dt;
      if (input.down) this.py += 66 * dt;
      if (input.left) {
        this.px -= 68 * dt;
        this.facing = -1;
        this.onLadder = false;
      } else if (input.right) {
        this.px += 68 * dt;
        this.facing = 1;
        this.onLadder = false;
      }
    } else {
      const spd = this.ducking ? 0 : 82;
      if (input.left) {
        this.vx = -spd;
        this.facing = -1;
      } else if (input.right) {
        this.vx = spd;
        this.facing = 1;
      } else if (this.attackTimer <= 0) {
        this.vx = 0;
      }

      if (input.upPressed && this.onGround) {
        this.vy = -180;
        this.onGround = false;
        this.audio.playSfx('polePlant');
      }

      // Authentic C64 Bruce Lee attacks: Moving/Air + FIRE = Flying Kick; Standing + FIRE = Punch!
      if ((input.firePressed || input.pointerTap) && this.attackTimer <= 0 && !this.ducking) {
        this.isFlyingKick = !this.onGround || Math.abs(this.vx) > 10;
        this.attackTimer = this.isFlyingKick ? 0.34 : 0.22;
        if (this.isFlyingKick) {
          this.vx = this.facing * 125;
          if (this.onGround) {
            this.vy = -85;
            this.onGround = false;
          }
        }
        this.audio.playSfx('ski');
      }

      this.vy += 430 * dt;
      const prevBottom = this.py + 18;
      this.px = Math.max(10, Math.min(310, this.px + this.vx * dt));
      this.py += this.vy * dt;

      this.onGround = false;
      for (const pl of this.platforms) {
        if (this.px + 6 > pl.x && this.px - 6 < pl.x + pl.w && this.vy >= 0 && prevBottom <= pl.y + 6 && this.py + 18 >= pl.y) {
          this.py = pl.y - 18;
          this.vy = 0;
          this.onGround = true;
        }
      }
    }

    // Collect Lanterns -> open exit gate / trapdoor!
    for (const ln of this.lanterns) {
      if (!ln.taken && Math.hypot(this.px - ln.x, this.py + 8 - ln.y) < 15) {
        ln.taken = true;
        this.score += 125;
        this.audio.playSfx('clayHit');
      }
    }
    if (!this.doorOpen && this.lanterns.every((l) => l.taken)) {
      this.doorOpen = true;
      this.audio.playSfx('cheer');
      if (this.room === 4) {
        // Evil Wizard defeated!
        this.score += 3000;
        this.phase = 'gameover';
        this.timer = 0;
        return;
      }
    }

    // Enter open exit portal (bottom-right trapdoor)
    if (this.doorOpen && this.px > 282 && this.py > 148) {
      this.score += 500;
      this.loadRoom(this.room + 1);
      return;
    }

    // Electric floor sparks & landmines
    for (const sp of this.sparks) {
      sp.x += sp.vx * dt;
      if (sp.x < sp.minX || sp.x > sp.maxX) sp.vx = -sp.vx;
      if (Math.abs(this.px - sp.x) < 9 && Math.abs(this.py + 16 - sp.y) < 8) {
        this.loseLife();
        return;
      }
    }
    for (const m of this.mines) {
      if (m.active && Math.abs(this.px - m.x) < 10 && Math.abs(this.py + 16 - m.y) < 8) {
        m.active = false;
        this.audio.playSfx('shotgun');
        this.loseLife();
        return;
      }
    }

    // Evil Wizard Fireballs in Chamber 5
    if (this.room === 4) {
      this.wizardCd -= dt;
      if (this.wizardCd <= 0) {
        this.wizardCd = 1.35;
        this.wizardBalls.push({ x: 268, y: 122 + (Math.random() < 0.5 ? 0 : 44), vx: -135 });
        this.audio.playSfx('shotgun');
      }
      for (let i = this.wizardBalls.length - 1; i >= 0; i--) {
        const wb = this.wizardBalls[i];
        wb.x += wb.vx * dt;
        if (Math.hypot(this.px - wb.x, this.py + 8 - wb.y) < 11 && !this.ducking) {
          this.wizardBalls.splice(i, 1);
          this.loseLife();
          return;
        }
        if (wb.x < 0) this.wizardBalls.splice(i, 1);
      }
    }

    // Yamo & Black Ninja AI
    for (const f of this.foes) {
      if (f.stun > 0) {
        f.stun -= dt;
        continue;
      }
      f.x += f.vx * dt;
      if (f.x < 20 || f.x > 300) f.vx = -f.vx;
      const dist = Math.hypot(this.px - f.x, this.py - f.y);
      const reach = this.isFlyingKick ? 26 : 20;
      if (this.attackTimer > 0 && dist < reach && Math.sign(f.x - this.px) === this.facing) {
        f.hp -= this.isFlyingKick ? 2 : 1;
        f.stun = 0.6;
        f.x += this.facing * 20;
        this.score += this.isFlyingKick ? 200 : 100;
        this.audio.playSfx('polePlant');
        if (f.hp <= 0) {
          this.score += f.kind === 'yamo' ? 300 : 150;
          f.x = this.px < 160 ? 295 : 25;
          f.y = 164;
          f.hp = f.kind === 'yamo' ? 3 : 2;
          f.stun = 2.0;
        }
      } else if (dist < 12 && this.invuln <= 0 && !this.ducking) {
        this.loseLife();
        return;
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.room === 0) {
      ctx.drawImage(this.assets.images.libBruceLeeBg, 0, 0);
    } else {
      const bgCols = ['#1b1963', '#2b1218', '#112924', '#240b2e'];
      ctx.fillStyle = bgCols[(this.room - 1) % bgCols.length];
      ctx.fillRect(0, 0, 320, 200);
      for (const pl of this.platforms) {
        ctx.fillStyle = '#8e5029';
        ctx.fillRect(pl.x, pl.y, pl.w, 6);
        ctx.fillStyle = '#edf171';
        ctx.fillRect(pl.x, pl.y, pl.w, 2);
      }
      for (const l of this.ladders) {
        ctx.fillStyle = '#56ac4d';
        ctx.fillRect(l.x - 5, l.y1, 2, l.y2 - l.y1);
        ctx.fillRect(l.x + 5, l.y1, 2, l.y2 - l.y1);
        for (let ry = l.y1 + 4; ry < l.y2; ry += 7) ctx.fillRect(l.x - 5, ry, 12, 2);
      }
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.78)';
      ctx.fillRect(0, 174, 320, 26);
      this.font.draw(ctx, 'BRUCE LEE (1984 DATASOFT) - PRESS FIRE', 160, 182, '#edf171', 1, 'center');
      return;
    }

    // Top HUD
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `1UP ${String(this.score).padStart(6, '0')}`, 6, 4, '#edf171', 1, 'left');
    this.font.draw(ctx, `CHAMBER ${this.room + 1}/5`, 160, 4, '#75cec8', 1, 'center');
    this.font.draw(ctx, `FALLS ${this.lives}`, 314, 4, '#a9ff9f', 1, 'right');

    // Open Exit Portal (flashing golden doorway!)
    if (this.doorOpen && this.room < 4) {
      ctx.fillStyle = Math.floor(this.timer * 10) % 2 === 0 ? '#edf171' : '#56ac4d';
      ctx.fillRect(288, 152, 24, 32);
      this.font.draw(ctx, 'EXIT', 300, 164, '#000000', 1, 'center');
    }

    // Evil Fire Sorcerer in Chamber 5!
    if (this.room === 4) {
      ctx.fillStyle = '#813338';
      ctx.fillRect(264, 106, 20, 30);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(268, 110, 4, 4);
      ctx.fillRect(276, 110, 4, 4);
      for (const wb of this.wizardBalls) {
        ctx.fillStyle = Math.floor(this.timer * 16) % 2 === 0 ? '#ff5555' : '#edf171';
        ctx.fillRect(Math.round(wb.x - 5), Math.round(wb.y - 3), 10, 6);
      }
    }

    // Sparks & Mines
    for (const sp of this.sparks) {
      ctx.fillStyle = Math.floor(this.timer * 20) % 2 === 0 ? '#75cec8' : '#ffffff';
      ctx.fillRect(Math.round(sp.x - 5), sp.y - 3, 10, 5);
    }
    for (const m of this.mines) {
      if (!m.active) continue;
      ctx.fillStyle = '#c46c71';
      ctx.fillRect(m.x - 4, m.y - 2, 8, 4);
    }

    const atlas = this.assets.images.romBruceLeeAtlas;
    for (const ln of this.lanterns) {
      if (!ln.taken) ctx.drawImage(atlas, 4 * 16, 0, 16, 16, Math.round(ln.x - 8), Math.round(ln.y - 8), 16, 16);
    }

    for (const f of this.foes) {
      if (f.stun > 0 && Math.floor(this.timer * 14) % 2 === 0) continue;
      ctx.save();
      ctx.translate(Math.round(f.x), Math.round(f.y));
      if (f.vx < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, (f.kind === 'ninja' ? 2 : 3) * 16, 0, 16, 16, -9, -1, 18, 19);
      ctx.restore();
    }

    if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
      const slot = this.attackTimer > 0 ? 1 : 0;
      ctx.save();
      ctx.translate(Math.round(this.px), Math.round(this.py + (this.ducking ? 5 : 0)));
      if (this.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(atlas, slot * 16, 0, 16, 16, -9, -1, 18, this.ducking ? 14 : 19);
      ctx.restore();
    }

    if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(42, 64, 236, 70);
      ctx.strokeStyle = '#edf171';
      ctx.strokeRect(43, 65, 234, 68);
      this.font.draw(ctx, this.lives > 0 ? 'EVIL WIZARD DEFEATED!' : 'GAME OVER', 160, 80, '#edf171', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE', 160, 116, '#75cec8', 1, 'center');
    }
  }
}
