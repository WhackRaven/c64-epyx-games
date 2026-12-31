import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

/**
 * DEFENDER OF THE CROWN (1987 Cinemaware — DOTC-E.D64).
 * Plays the REAL extracted 289-event 50Hz C64 ROM SID fanfare!
 * Medieval England Saxon vs Norman campaign featuring Cinemaware's 3 signature playable events:
 *  1) England Territory Map: pick a Norman shire to conquer or enter a Royal Tournament!
 *  2) 1st-Person Lance Jousting: aim your tilting lance squarely on the oncoming Norman Knight's shield!
 *  3) Catapult Castle Siege: adjust elevation & hurl Greek Fire boulders to breach the Norman castle wall!
 */
export class GameDefenderOfTheCrown implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private phase: 'intro' | 'map' | 'joust' | 'siege' | 'gameover' = 'intro';
  private timer = 0;
  private gold = 60;
  private score = 0;
  private shires = [
    { name: 'YORKSHIRE', owner: 'saxon', x: 152, y: 46 },
    { name: 'LINCOLN', owner: 'norman', x: 178, y: 80 },
    { name: 'WALES', owner: 'norman', x: 96, y: 108 },
    { name: 'LONDON', owner: 'norman', x: 186, y: 128 },
    { name: 'CORNWALL', owner: 'norman', x: 86, y: 152 },
  ];
  private mapCursor = 1;

  // Jousting state
  private lanceX = 160;
  private lanceY = 104;
  private knightZ = 0; // 0..1 approaching!
  private joustResult = '';

  // Catapult Siege state
  private wallHp = 100;
  private shotsLeft = 5;
  private power = 0.5;
  private boulder: { x: number; y: number; vx: number; vy: number } | null = null;
  private siegeMsg = 'PRESS FIRE AT GREEN POWER!';

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.phase = 'intro';
    this.timer = 0;
    this.gold = 60;
    this.score = 0;
    this.mapCursor = 1;
    this.shires.forEach((s, i) => (s.owner = i === 0 ? 'saxon' : 'norman'));
    this.audio.playLibrarySid('dotc', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private startJoust(): void {
    this.phase = 'joust';
    this.lanceX = 160;
    this.lanceY = 108;
    this.knightZ = 0;
    this.joustResult = '';
    this.timer = 0;
    this.audio.playSfx('beep');
  }

  private startSiege(): void {
    this.phase = 'siege';
    this.wallHp = 100;
    this.shotsLeft = 5;
    this.boulder = null;
    this.siegeMsg = 'FIRE BEI GRUENEM BALKEM = GREEK FIRE!';
    this.timer = 0;
    this.audio.playSfx('shotgun');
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
        this.phase = 'map';
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        const won = this.shires.every((s) => s.owner === 'saxon');
        this.cfg.onFinish({ score: this.score, displayText: `${this.score} PTS`, won });
      }
      return;
    }

    // 1) MEDIEVAL ENGLAND MAP
    if (this.phase === 'map') {
      if (input.upPressed || input.leftPressed) {
        this.mapCursor = (this.mapCursor + this.shires.length - 1) % this.shires.length;
        this.audio.playSfx('click');
      } else if (input.downPressed || input.rightPressed) {
        this.mapCursor = (this.mapCursor + 1) % this.shires.length;
        this.audio.playSfx('click');
      }
      if (input.firePressed || input.pointerTap) {
        const target = this.shires[this.mapCursor];
        if (target.owner === 'saxon') {
          this.startJoust(); // Tournament Joust for Gold & Fame!
        } else if (this.mapCursor % 2 === 1) {
          this.startJoust(); // Joust to claim territory!
        } else {
          this.startSiege(); // Catapult Siege of Norman Castle!
        }
      }
      return;
    }

    // 2) 1ST-PERSON LANCE JOUSTING!
    if (this.phase === 'joust') {
      if (this.joustResult) {
        if (this.timer > 1.5) {
          if (this.shires.every((s) => s.owner === 'saxon')) {
            this.phase = 'gameover';
            this.timer = 0;
          } else {
            this.phase = 'map';
          }
        }
        return;
      }

      // Galloping bounce + aim lance tip onto oncoming shield center (160, 96)!
      if (input.left) this.lanceX -= 92 * dt;
      if (input.right) this.lanceX += 92 * dt;
      if (input.up) this.lanceY -= 92 * dt;
      if (input.down) this.lanceY += 92 * dt;
      this.lanceY += Math.sin(this.timer * 14) * 28 * dt;
      this.lanceX = Math.max(88, Math.min(232, this.lanceX));
      this.lanceY = Math.max(54, Math.min(144, this.lanceY));

      this.knightZ += dt * 0.28;
      if (this.knightZ >= 1.0) {
        const err = Math.hypot(this.lanceX - 160, this.lanceY - 94);
        if (err < 24) {
          this.joustResult = 'UNHORSED THE NORMAN KNIGHT!';
          this.score += 1200;
          this.gold += 40;
          this.shires[this.mapCursor].owner = 'saxon';
          this.audio.playSfx('cheer');
        } else {
          this.joustResult = 'GLANCING BLOW! TRY AGAIN';
          this.audio.playSfx('fail');
        }
        this.timer = 0;
      }
      return;
    }

    // 3) CATAPULT CASTLE SIEGE!
    if (this.phase === 'siege') {
      this.power = (Math.sin(this.timer * 3.8) + 1) / 2;
      if (!this.boulder && (input.firePressed || input.pointerTap)) {
        this.shotsLeft--;
        this.audio.playSfx('polePlant');
        this.boulder = {
          x: 52,
          y: 148,
          vx: 110 + this.power * 135,
          vy: -135 - this.power * 55,
        };
      }
      if (this.boulder) {
        this.boulder.vy += 240 * dt;
        this.boulder.x += this.boulder.vx * dt;
        this.boulder.y += this.boulder.vy * dt;
        if (this.boulder.x >= 218 && this.boulder.x <= 290 && this.boulder.y >= 62 && this.boulder.y <= 156) {
          const dmg = this.power > 0.45 && this.power < 0.82 ? 45 : 22;
          this.wallHp = Math.max(0, this.wallHp - dmg);
          this.score += dmg * 15;
          this.siegeMsg = `DIRECT HIT! -${dmg}% WALL!`;
          this.audio.playSfx('shotgun');
          this.boulder = null;
          if (this.wallHp <= 0) {
            this.shires[this.mapCursor].owner = 'saxon';
            this.score += 1500;
            this.audio.playSfx('cheer');
            if (this.shires.every((s) => s.owner === 'saxon')) {
              this.phase = 'gameover';
              this.timer = 0;
            } else {
              this.phase = 'map';
            }
            return;
          }
        } else if (this.boulder.y > 175 || this.boulder.x > 316) {
          this.siegeMsg = 'OVERSHOT / SHORT!';
          this.audio.playSfx('fail');
          this.boulder = null;
        }
        if (!this.boulder && this.shotsLeft <= 0 && this.wallHp > 0) {
          this.phase = 'map';
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#1a0c10';
    ctx.fillRect(0, 0, 320, 200);

    // Top Royal Header
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    const owned = this.shires.filter((s) => s.owner === 'saxon').length;
    this.font.draw(ctx, `SHIRES:${owned}/5`, 6, 4, '#f4c542', 1, 'left');
    this.font.draw(ctx, `GOLD:${this.gold}`, 160, 4, '#ffffff', 1, 'center');
    this.font.draw(ctx, `PTS:${this.score}`, 314, 4, '#a9ff9f', 1, 'right');

    const dAtlas = this.assets.images.romDotcAtlas;

    if (this.phase === 'map') {
      // Parchment England Campaign Map
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(10, 20, 300, 158);
      // Stylized England silhouette
      ctx.fillStyle = '#56ac4d';
      ctx.beginPath();
      ctx.moveTo(130, 28);
      ctx.lineTo(192, 42);
      ctx.lineTo(222, 136);
      ctx.lineTo(74, 166);
      ctx.lineTo(82, 92);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < this.shires.length; i++) {
        const s = this.shires[i];
        const sel = i === this.mapCursor;
        ctx.fillStyle = s.owner === 'saxon' ? '#f4c542' : '#e63946';
        ctx.fillRect(s.x - 10, s.y - 10, 20, 18);
        ctx.drawImage(dAtlas, 0, 0, 16, 16, s.x - 8, s.y - 9, 16, 16);
        if (sel) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.strokeRect(s.x - 12, s.y - 12, 24, 22);
        }
        this.font.draw(ctx, s.name, s.x, s.y + 11, sel ? '#edf171' : '#ffffff', 1, 'center');
      }
      const cur = this.shires[this.mapCursor];
      this.font.draw(
        ctx,
        cur.owner === 'saxon' ? 'FIRE = TURNIER-JOUST' : `FIRE = ${cur.name} EROBERN!`,
        160,
        184,
        '#f4c542',
        1,
        'center'
      );
    } else if (this.phase === 'joust') {
      // 1st-Person Tournament Lists
      ctx.fillStyle = '#75cec8';
      ctx.fillRect(0, 16, 320, 88);
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(0, 104, 320, 80);
      // Tournament tilt barrier fence
      ctx.fillStyle = '#8e5029';
      ctx.fillRect(0, 100, 320, 6);
      // Approaching Norman Knight sprite scaling up!
      const sc = 0.35 + this.knightZ * 1.4;
      const ks = Math.round(44 * sc);
      ctx.drawImage(dAtlas, 16, 0, 16, 16, Math.round(160 - ks / 2), Math.round(112 - ks), ks, ks);
      // Red/Gold Norman Shield target highlight!
      ctx.strokeStyle = '#f4c542';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(160 - 10 * sc), Math.round(94 - 10 * sc), Math.round(20 * sc), Math.round(20 * sc));

      // Player's Lance extending from bottom-right!
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(270, 184);
      ctx.lineTo(this.lanceX, this.lanceY);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(this.lanceX - 5), Math.round(this.lanceY - 5), 10, 10);

      this.font.draw(ctx, this.joustResult || 'ZIELE AUF DEN ROTEN SCHILD!', 160, 188, '#f4c542', 1, 'center');
    } else if (this.phase === 'siege') {
      // Catapult Castle Siege
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(0, 16, 320, 134);
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(0, 150, 320, 34);
      // Norman Stone Castle sprite (scaled cleanly right)
      ctx.drawImage(dAtlas, 0, 0, 16, 16, 214, 68, 84, 84);
      this.font.draw(ctx, `WALL ${this.wallHp}%`, 256, 52, '#edf171', 1, 'center');
      // Saxon Catapult sprite (left)
      ctx.drawImage(dAtlas, 32, 0, 16, 16, 20, 114, 42, 40);
      // Power bar
      ctx.fillStyle = '#000000';
      ctx.fillRect(22, 24, 130, 10);
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(22 + Math.round(130 * 0.45), 25, Math.round(130 * 0.37), 8);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(22 + Math.round(this.power * 126), 23, 4, 12);
      this.font.draw(ctx, `SHOTS:${this.shotsLeft}`, 160, 26, '#ffffff', 1, 'left');

      if (this.boulder) {
        ctx.fillStyle = '#ff8f3a';
        ctx.beginPath();
        ctx.arc(Math.round(this.boulder.x), Math.round(this.boulder.y), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      this.font.draw(ctx, this.siegeMsg, 160, 188, '#f4c542', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(16, 32, 288, 130);
      ctx.strokeStyle = '#f4c542';
      ctx.lineWidth = 2;
      ctx.strokeRect(17, 33, 286, 128);
      this.font.draw(ctx, 'DEFENDER OF THE CROWN', 160, 42, '#f4c542', 1, 'center');
      this.font.draw(ctx, '1987 CINEMAWARE + ROM SID', 160, 56, '#e63946', 1, 'center');
      this.font.draw(ctx, 'BEFREIE ALLE 5 GRAFSCHAFTEN!', 160, 78, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'LANZEN-TURNIER & KATAPULT-STURM', 160, 94, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 136, '#f4c542', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillRect(36, 62, 248, 76);
      ctx.strokeStyle = '#f4c542';
      ctx.strokeRect(37, 63, 246, 74);
      this.font.draw(ctx, 'LONG LIVE THE KING!', 160, 78, '#f4c542', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score} PTS`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#a9ff9f', 1, 'center');
    }
  }
}
