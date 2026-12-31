import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface NinjaFoe {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  attackCd: number;
  name: string;
}

/**
 * LAST NINJA II — BACK WITH A VENGEANCE (1988 System 3 — LNINJA2A.D64).
 * Uses the GENUINE extracted 1988 Statue of Liberty + Ninja Eyes HUD strip (`libLastNinja2Hud`)
 * AND the GENUINE extracted 50Hz C64 ROM SID theme!
 * Isometric NYC Central Park -> Manhattan Streets -> Shogun's Mansion with katana slashes,
 * shuriken throws, pickups, and martial-arts duels!
 */
export class GameLastNinja2 implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private stage = 0; // 0=Central Park, 1=The Street, 2=The Sewers, 3=The Mansion
  private readonly STAGE_NAMES = ['CENTRAL PARK', 'NYC STREETS', 'THE SEWERS', 'SHOGUN MANSION'];
  private score = 0;
  private hp = 100;
  private shurikens = 8;
  private hasKatana = false;

  // Isometric playfield x: 24..204, y: 34..132 (leaving right/bottom cleanly for the real 1988 ROM HUD!)
  private px = 46;
  private py = 104;
  private facing = 1;
  private slashTimer = 0;
  private invuln = 0;

  private foes: NinjaFoe[] = [];
  private stars: { x: number; y: number; vx: number }[] = [];
  private pickup: { x: number; y: number; label: string; taken: boolean } | null = null;
  private phase: 'intro' | 'playing' | 'stage_clear' | 'gameover' = 'intro';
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
    this.stage = 0;
    this.score = 0;
    this.hp = 100;
    this.shurikens = 8;
    this.hasKatana = false;
    this.phase = 'intro';
    this.timer = 0;
    this.loadStage(0);
    this.audio.playLibrarySid('last_ninja_2', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private loadStage(s: number): void {
    this.stage = s;
    this.px = 42;
    this.py = 106;
    this.facing = 1;
    this.stars = [];
    this.pickup =
      s === 0
        ? { x: 112, y: 68, label: 'KATANA', taken: false }
        : { x: 120, y: 74, label: '+SHURIKEN', taken: false };
    this.foes =
      s < 3
        ? [
            { x: 158, y: 82, hp: 3 + s, maxHp: 3 + s, attackCd: 1.2, name: 'THUG' },
            { x: 186, y: 116, hp: 3 + s, maxHp: 3 + s, attackCd: 1.6, name: 'GUARD' },
          ]
        : [{ x: 170, y: 92, hp: 10, maxHp: 10, attackCd: 0.9, name: 'KUNITOKI' }];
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

    if (this.phase === 'stage_clear') {
      if (this.timer > 1.4) {
        if (this.stage >= 3) {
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
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won: this.hp > 0 });
      }
      return;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.slashTimer > 0) this.slashTimer -= dt;

    // Smooth isometric 8-way movement
    const spd = 68;
    if (input.left) {
      this.px -= spd * dt;
      this.facing = -1;
    }
    if (input.right) {
      this.px += spd * dt;
      this.facing = 1;
    }
    if (input.up) this.py -= spd * 0.72 * dt;
    if (input.down) this.py += spd * 0.72 * dt;
    this.px = Math.max(20, Math.min(206, this.px));
    this.py = Math.max(38, Math.min(132, this.py));

    // Pickup sword / shurikens
    if (this.pickup && !this.pickup.taken && Math.hypot(this.px - this.pickup.x, this.py - this.pickup.y) < 16) {
      this.pickup.taken = true;
      this.score += 400;
      if (this.pickup.label === 'KATANA') this.hasKatana = true;
      else this.shurikens += 6;
      this.audio.playSfx('cheer');
    }

    // Attack: FIRE = Katana / Fist slash; DOWN+FIRE = Shuriken throw!
    if ((input.firePressed || input.pointerTap) && this.slashTimer <= 0) {
      if (input.down && this.shurikens > 0) {
        this.shurikens--;
        this.stars.push({ x: this.px + this.facing * 10, y: this.py - 4, vx: this.facing * 185 });
        this.audio.playSfx('ski');
      } else {
        this.slashTimer = 0.24;
        this.audio.playSfx('polePlant');
        const dmg = this.hasKatana ? 2 : 1;
        for (let i = this.foes.length - 1; i >= 0; i--) {
          const f = this.foes[i];
          if (Math.hypot(this.px - f.x, this.py - f.y) < 28) {
            f.hp -= dmg;
            f.x += this.facing * 14;
            this.score += 150;
            this.audio.playSfx('clayHit');
            if (f.hp <= 0) {
              this.score += f.name === 'KUNITOKI' ? 2500 : 500;
              this.foes.splice(i, 1);
            }
          }
        }
      }
    }

    // Shurikens
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i];
      s.x += s.vx * dt;
      if (s.x < 10 || s.x > 218) {
        this.stars.splice(i, 1);
        continue;
      }
      for (let j = this.foes.length - 1; j >= 0; j--) {
        const f = this.foes[j];
        if (Math.hypot(s.x - f.x, s.y - (f.y - 4)) < 14) {
          f.hp -= 2;
          this.score += 200;
          this.audio.playSfx('clayHit');
          this.stars.splice(i, 1);
          if (f.hp <= 0) {
            this.score += f.name === 'KUNITOKI' ? 2500 : 500;
            this.foes.splice(j, 1);
          }
          break;
        }
      }
    }

    // Foe AI
    for (const f of this.foes) {
      const dx = this.px - f.x;
      const dy = this.py - f.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 18) {
        f.x += (dx / dist) * (32 + this.stage * 5) * dt;
        f.y += (dy / dist) * (24 + this.stage * 4) * dt;
      } else {
        f.attackCd -= dt;
        if (f.attackCd <= 0 && this.invuln <= 0) {
          f.attackCd = 1.0;
          this.hp -= 14;
          this.invuln = 0.7;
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

    if (this.foes.length === 0) {
      this.score += 800;
      this.hp = Math.min(100, this.hp + 25);
      this.audio.playSfx('cheer');
      this.phase = 'stage_clear';
      this.timer = 0;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1) Draw the GENUINE 1988 System 3 Last Ninja 2 HUD frame (Statue of Liberty + Ninja Eyes + Power Scrolls!)
    ctx.drawImage(this.assets.images.libLastNinja2Hud, 0, 0);

    // 2) Render crisp Isometric NYC Stage in the upper-left playfield (0..218, 0..140)
    const groundCols = ['#2e5c2b', '#4a4a4a', '#243a40', '#3d1c24'];
    const pathCols = ['#8e5029', '#7b7b7b', '#4a6b6e', '#6b2c36'];
    ctx.fillStyle = groundCols[this.stage];
    ctx.fillRect(0, 0, 218, 140);
    // Isometric diagonal avenue
    ctx.fillStyle = pathCols[this.stage];
    ctx.beginPath();
    ctx.moveTo(0, 86);
    ctx.lineTo(132, 18);
    ctx.lineTo(218, 56);
    ctx.lineTo(86, 138);
    ctx.closePath();
    ctx.fill();

    // Stage banner at top
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, 218, 14);
    this.font.draw(ctx, this.STAGE_NAMES[this.stage], 6, 3, '#edf171', 1, 'left');
    this.font.draw(ctx, `STARS:${this.shurikens}`, 214, 3, '#75cec8', 1, 'right');

    // Pickup
    if (this.pickup && !this.pickup.taken) {
      ctx.fillStyle = '#edf171';
      ctx.fillRect(this.pickup.x - 5, this.pickup.y - 3, 10, 6);
      this.font.draw(ctx, this.pickup.label, this.pickup.x, this.pickup.y - 12, '#a9ff9f', 1, 'center');
    }

    const lnAtlas = this.assets.images.romLn2Atlas;
    // Foes (NYC Thug / Kunitoki sprites)
    for (const f of this.foes) {
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x - 6, y, 12, 4);
      ctx.drawImage(lnAtlas, 16, 0, 16, 16, x - 9, y - 19, 18, 19);
      if (f.name === 'KUNITOKI') {
        ctx.fillStyle = '#e63946';
        ctx.fillRect(x - 6, y - 20, 12, 2);
      }
      ctx.fillStyle = '#edf171';
      ctx.fillRect(x - 6, y - 24, Math.round((f.hp / f.maxHp) * 12), 2);
    }

    // Shuriken stars
    for (const s of this.stars) {
      ctx.drawImage(lnAtlas, 32, 0, 16, 16, Math.round(s.x - 6), Math.round(s.y - 6), 12, 12);
    }

    // Armakuni the Last Ninja!
    if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
      const x = Math.round(this.px);
      const y = Math.round(this.py);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - 6, y, 12, 4);
      ctx.save();
      ctx.translate(x, y - 19);
      if (this.facing < 0) {
        ctx.scale(-1, 1);
      }
      ctx.drawImage(lnAtlas, 0, 0, 16, 16, -9, 0, 18, 19);
      ctx.restore();
      if (this.slashTimer > 0) {
        ctx.fillStyle = this.hasKatana ? '#ffffff' : '#edf171';
        ctx.fillRect(this.facing > 0 ? x + 6 : x - 20, y - 12, 14, 3);
      }
    }

    // Live overlay numbers right inside the genuine 1988 HUD score box!
    ctx.fillStyle = '#151357';
    ctx.fillRect(156, 152, 54, 14);
    this.font.draw(ctx, String(this.score).padStart(6, '0'), 183, 155, '#edf171', 1, 'center');
    // Live Power bar over bottom-left scroll
    ctx.fillStyle = '#000000';
    ctx.fillRect(14, 189, 70, 5);
    ctx.fillStyle = this.hp > 35 ? '#a9ff9f' : '#e63946';
    ctx.fillRect(14, 189, Math.round((this.hp / 100) * 70), 5);

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(12, 22, 296, 122);
      ctx.strokeStyle = '#e63946';
      ctx.lineWidth = 2;
      ctx.strokeRect(13, 23, 294, 120);
      this.font.draw(ctx, 'LAST NINJA II (1988)', 160, 32, '#e63946', 1, 'center');
      this.font.draw(ctx, 'ORIGINAL ROM HUD + SID AUDIO', 160, 46, '#8fa0ff', 1, 'center');
      this.font.draw(ctx, 'BESIEGE SHOGUN KUNITOKI IN NYC!', 160, 68, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE = KATANA  DN+FIRE = SHURIKEN', 160, 84, '#edf171', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 114, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'stage_clear' || this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(26, 44, 268, 76);
      ctx.strokeStyle = '#e63946';
      ctx.strokeRect(27, 45, 266, 74);
      this.font.draw(
        ctx,
        this.phase === 'stage_clear' ? `${this.STAGE_NAMES[this.stage]} CLEAR!` : this.hp > 0 ? 'KUNITOKI DEFEATED!' : 'DEFEATED!',
        160,
        58,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 78, '#ffffff', 1, 'center');
      if (this.phase === 'gameover') this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 98, '#8fa0ff', 1, 'center');
    }
  }
}
