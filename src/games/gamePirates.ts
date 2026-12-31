import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

/**
 * SID MEIER'S PIRATES! (1987 MicroProse — PIRATES!.D64).
 * Authentic 3-phase Caribbean adventure:
 *  1) Spanish Main Sailing Map: sail between Tortuga, Port Royal, Havana & Spanish Treasure Galleons!
 *  2) Broadside Naval Cannon Battle: maneuver around enemy galleon & fire broadside volleys!
 *  3) Cutlass Sword-Duel Fencing: thrust (FIRE), parry high (UP), parry low (DOWN) to plunder gold!
 */
export class GamePirates implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private phase: 'intro' | 'sail' | 'naval' | 'duel' | 'gameover' = 'intro';
  private timer = 0;
  private gold = 500;
  private crew = 45;
  private shipsSunk = 0;
  private hull = 100;

  // Sailing map
  private shipX = 110;
  private shipY = 108;
  private enemyShipX = 230;
  private enemyShipY = 76;

  // Naval Broadside Battle
  private navPx = 76;
  private navPy = 118;
  private navEx = 234;
  private navEy = 96;
  private navEHull = 100;
  private cannonCd = 0;
  private eCannonCd = 1.4;
  private balls: { x: number; y: number; vx: number; vy: number; fromPlayer: boolean }[] = [];

  // Cutlass Sword Duel
  private duelPx = 128;
  private duelEx = 192;
  private duelPHp = 6;
  private duelEHp = 6;
  private duelGuard: 'high' | 'low' = 'high';
  private duelCd = 0;
  private enemySwingTimer = 1.1;
  private duelMsg = 'UP/DN=PARADE  FIRE=STICH!';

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
    this.gold = 500;
    this.crew = 45;
    this.shipsSunk = 0;
    this.hull = 100;
    this.shipX = 104;
    this.shipY = 114;
    this.spawnGalleon();
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private spawnGalleon(): void {
    this.enemyShipX = 190 + Math.random() * 90;
    this.enemyShipY = 44 + Math.random() * 110;
  }

  private startNaval(): void {
    this.phase = 'naval';
    this.navPx = 76;
    this.navPy = 116;
    this.navEx = 240;
    this.navEy = 96;
    this.navEHull = 100;
    this.cannonCd = 0;
    this.eCannonCd = 1.3;
    this.balls = [];
    this.audio.playSfx('shotgun');
  }

  private startDuel(): void {
    this.phase = 'duel';
    this.duelPx = 126;
    this.duelEx = 194;
    this.duelPHp = 6;
    this.duelEHp = 6;
    this.duelCd = 0;
    this.enemySwingTimer = 1.0;
    this.duelMsg = 'ENTERKAMPF! FIRE = DEGEN-STICH!';
    this.audio.playSfx('beep');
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
        this.phase = 'sail';
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.gold, displayText: `${this.gold} GOLD`, won: this.hull > 0 });
      }
      return;
    }

    // 1) CARIBBEAN SAILING MAP
    if (this.phase === 'sail') {
      const spd = 62;
      if (input.left) this.shipX -= spd * dt;
      if (input.right) this.shipX += spd * dt;
      if (input.up) this.shipY -= spd * dt;
      if (input.down) this.shipY += spd * dt;
      this.shipX = Math.max(20, Math.min(300, this.shipX));
      this.shipY = Math.max(26, Math.min(176, this.shipY));

      // Enemy Treasure Galleon patrols the Caribbean
      this.enemyShipX += Math.cos(this.timer * 0.7) * 18 * dt;
      this.enemyShipY += Math.sin(this.timer * 0.9) * 14 * dt;

      // Port Royal repair harbor (left island x=46, y=132)
      if (Math.hypot(this.shipX - 46, this.shipY - 132) < 20 && this.hull < 100) {
        this.hull = 100;
        this.audio.playSfx('cheer');
      }

      if (Math.hypot(this.shipX - this.enemyShipX, this.shipY - this.enemyShipY) < 22 || input.firePressed) {
        this.startNaval();
      }
      return;
    }

    // 2) BROADSIDE NAVAL CANNON BATTLE
    if (this.phase === 'naval') {
      if (this.cannonCd > 0) this.cannonCd -= dt;
      if (this.eCannonCd > 0) this.eCannonCd -= dt;

      if (input.left) this.navPx = Math.max(24, this.navPx - 78 * dt);
      if (input.right) this.navPx = Math.min(296, this.navPx + 78 * dt);
      if (input.up) this.navPy = Math.max(30, this.navPy - 74 * dt);
      if (input.down) this.navPy = Math.min(172, this.navPy + 74 * dt);

      this.navEy = 96 + Math.sin(this.timer * 1.3) * 48;

      if ((input.firePressed || input.pointerTap) && this.cannonCd <= 0) {
        this.cannonCd = 0.55;
        const ang = Math.atan2(this.navEy - this.navPy, this.navEx - this.navPx);
        this.balls.push({ x: this.navPx, y: this.navPy, vx: Math.cos(ang) * 170, vy: Math.sin(ang) * 170, fromPlayer: true });
        this.audio.playSfx('shotgun');
      }

      if (this.eCannonCd <= 0) {
        this.eCannonCd = 1.45;
        const ang = Math.atan2(this.navPy - this.navEy, this.navPx - this.navEx);
        this.balls.push({ x: this.navEx, y: this.navEy, vx: Math.cos(ang) * 125, vy: Math.sin(ang) * 125, fromPlayer: false });
        this.audio.playSfx('gunshot');
      }

      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.fromPlayer && Math.hypot(b.x - this.navEx, b.y - this.navEy) < 18) {
          this.navEHull -= 25;
          this.audio.playSfx('clayHit');
          this.balls.splice(i, 1);
          if (this.navEHull <= 25) {
            this.startDuel();
            return;
          }
        } else if (!b.fromPlayer && Math.hypot(b.x - this.navPx, b.y - this.navPy) < 16) {
          this.hull -= 15;
          this.audio.playSfx('fail');
          this.balls.splice(i, 1);
          if (this.hull <= 0) {
            this.hull = 0;
            this.phase = 'gameover';
            this.timer = 0;
            return;
          }
        } else if (b.x < 0 || b.x > 320 || b.y < 16 || b.y > 190) {
          this.balls.splice(i, 1);
        }
      }
      return;
    }

    // 3) CUTLASS SWORD-DUEL FENCING!
    if (this.phase === 'duel') {
      if (this.duelCd > 0) this.duelCd -= dt;
      if (input.up) this.duelGuard = 'high';
      if (input.down) this.duelGuard = 'low';
      if (input.left) this.duelPx = Math.max(82, this.duelPx - 58 * dt);
      if (input.right) this.duelPx = Math.min(this.duelEx - 26, this.duelPx + 58 * dt);

      if ((input.firePressed || input.pointerTap) && this.duelCd <= 0) {
        this.duelCd = 0.35;
        this.duelEHp--;
        this.duelEx = Math.min(254, this.duelEx + 12);
        this.duelMsg = 'TREFFER! KAPITAEN WEICHT ZURUECK!';
        this.audio.playSfx('ice');
        if (this.duelEHp <= 0) {
          this.shipsSunk++;
          const loot = 1400 + this.shipsSunk * 350;
          this.gold += loot;
          this.crew += 8;
          this.audio.playSfx('cheer');
          if (this.shipsSunk >= 4) {
            this.phase = 'gameover';
            this.timer = 0;
          } else {
            this.spawnGalleon();
            this.phase = 'sail';
          }
          return;
        }
      }

      this.enemySwingTimer -= dt;
      if (this.enemySwingTimer <= 0) {
        this.enemySwingTimer = 1.05;
        if (Math.random() < 0.45) {
          this.duelMsg = 'PARIERT!';
          this.audio.playSfx('click');
        } else {
          this.duelPHp--;
          this.duelMsg = 'GEGNER TRIFFT!';
          this.audio.playSfx('fail');
          if (this.duelPHp <= 0) {
            this.hull = 0;
            this.phase = 'gameover';
            this.timer = 0;
          }
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Caribbean Ocean backdrop
    ctx.fillStyle = '#1b4978';
    ctx.fillRect(0, 0, 320, 200);

    // Top Captain Ledger
    ctx.fillStyle = '#24180e';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `GOLD:${this.gold}`, 6, 4, '#f0c75e', 1, 'left');
    this.font.draw(ctx, `HULL:${this.hull}%`, 132, 4, '#4cc9f0', 1, 'left');
    this.font.draw(ctx, `PRIZES:${this.shipsSunk}/4`, 314, 4, '#a9ff9f', 1, 'right');

    const pAtlas = this.assets.images.romPiratesAtlas;

    if (this.phase === 'sail') {
      // Subtle Caribbean wave crests
      ctx.fillStyle = '#255e94';
      for (let wy = 28; wy < 180; wy += 22) {
        for (let wx = 12; wx < 310; wx += 44) {
          ctx.fillRect(wx + Math.round(Math.sin(this.timer * 2 + wy) * 4), wy, 10, 2);
        }
      }
      // Spanish Main Islands
      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(24, 118, 48, 32); // Port Royal
      ctx.fillRect(142, 34, 62, 24); // Havana
      ctx.fillRect(256, 134, 46, 36); // Tortuga
      this.font.draw(ctx, 'PORT ROYAL', 48, 130, '#f0c75e', 1, 'center');
      this.font.draw(ctx, 'HAVANA', 173, 42, '#f0c75e', 1, 'center');
      this.font.draw(ctx, 'TORTUGA', 279, 148, '#f0c75e', 1, 'center');

      // Player Sloop & Spanish Treasure Galleon sprites!
      ctx.drawImage(pAtlas, 0, 0, 16, 16, Math.round(this.shipX - 10), Math.round(this.shipY - 12), 20, 20);
      ctx.drawImage(pAtlas, 16, 0, 16, 16, Math.round(this.enemyShipX - 11), Math.round(this.enemyShipY - 13), 22, 22);

      ctx.fillStyle = '#24180e';
      ctx.fillRect(0, 184, 320, 16);
      this.font.draw(ctx, 'SEGLE ZUR GALEONE -> FIRE = ANGRIFF!', 160, 188, '#f0c75e', 1, 'center');
    } else if (this.phase === 'naval') {
      // Broadside Sea Battle with sprite ships!
      ctx.fillStyle = '#255e94';
      for (let wy = 28; wy < 180; wy += 24) {
        ctx.fillRect(20 + ((wy * 3) % 240), wy, 24, 2);
      }
      ctx.drawImage(pAtlas, 0, 0, 16, 16, Math.round(this.navPx - 14), Math.round(this.navPy - 16), 28, 28);
      ctx.drawImage(pAtlas, 16, 0, 16, 16, Math.round(this.navEx - 16), Math.round(this.navEy - 18), 32, 32);
      this.font.draw(ctx, `GALLEON ${this.navEHull}%`, Math.round(this.navEx), Math.round(this.navEy - 24), '#edf171', 1, 'center');

      ctx.fillStyle = '#111111';
      for (const b of this.balls) ctx.fillRect(Math.round(b.x - 2), Math.round(b.y - 2), 5, 5);

      ctx.fillStyle = '#24180e';
      ctx.fillRect(0, 184, 320, 16);
      this.font.draw(ctx, 'FIRE = BREITSEITE! SCHIESSE GALEONE STURMREIF!', 160, 188, '#f0c75e', 1, 'center');
    } else if (this.phase === 'duel') {
      // Wooden Galleon Deck Cutlass Fencing!
      ctx.fillStyle = '#4cc9f0';
      ctx.fillRect(0, 16, 320, 96);
      ctx.fillStyle = '#8e5029';
      ctx.fillRect(0, 112, 320, 72);
      ctx.fillStyle = '#553800';
      for (let px = 0; px < 320; px += 24) ctx.fillRect(px, 112, 2, 72);
      // Player Pirate Fencer & Rival Spanish Officer sprites!
      ctx.drawImage(pAtlas, 32, 0, 16, 16, Math.round(this.duelPx - 12), 100, 28, 32);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(Math.round(this.duelPx + 10), this.duelGuard === 'high' ? 110 : 120, 22, 2);

      ctx.drawImage(pAtlas, 48, 0, 16, 16, Math.round(this.duelEx - 16), 100, 28, 32);
      ctx.fillStyle = '#b2b2b2';
      ctx.fillRect(Math.round(this.duelEx - 32), 114, 21, 2);

      this.font.draw(ctx, `YOU:${this.duelPHp} HP`, 24, 28, '#a9ff9f', 1, 'left');
      this.font.draw(ctx, `CAPTAIN:${this.duelEHp} HP`, 296, 28, '#c46c71', 1, 'right');
      ctx.fillStyle = '#24180e';
      ctx.fillRect(0, 184, 320, 16);
      this.font.draw(ctx, this.duelMsg, 160, 188, '#f0c75e', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(18, 34, 284, 128);
      ctx.strokeStyle = '#f0c75e';
      ctx.lineWidth = 2;
      ctx.strokeRect(19, 35, 282, 126);
      this.font.draw(ctx, "SID MEIER'S PIRATES! (1987)", 160, 44, '#f0c75e', 1, 'center');
      this.font.draw(ctx, 'KARIBIK-ABENTEUER', 160, 60, '#4cc9f0', 1, 'center');
      this.font.draw(ctx, '1) SEGLE ZUR SCHATZ-GALEONE', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2) KANONEN-BREITSEITE (FIRE)', 160, 96, '#ffffff', 1, 'center');
      this.font.draw(ctx, '3) DEGEN-DUELL UM DAS GOLD!', 160, 110, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = AHOI!', 160, 138, '#f0c75e', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(36, 62, 248, 76);
      ctx.strokeStyle = '#f0c75e';
      ctx.strokeRect(37, 63, 246, 74);
      this.font.draw(ctx, this.hull > 0 ? 'LEGENDARY PIRATE KING!' : 'SHIP SUNK!', 160, 78, '#f0c75e', 1, 'center');
      this.font.draw(ctx, `TREASURE: ${this.gold} GOLD`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#4cc9f0', 1, 'center');
    }
  }
}
