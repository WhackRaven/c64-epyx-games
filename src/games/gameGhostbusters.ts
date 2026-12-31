import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

/**
 * GHOSTBUSTERS (1984 Activision — GHOSTBU1.T64).
 * Plays the REAL extracted 1984 50Hz C64 ROM SID theme!
 * Faithful 3-phase Activision loop:
 *  1) Manhattan City Map: dispatch Ecto-1 to flashing haunted buildings while PK Energy climbs!
 *  2) Ecto-1 Street Drive: steer around traffic & vacuum floating roamers!
 *  3) Proton Capture: drop the Trap, herd Slimer between dual Proton Streams & snap the trap shut!
 * Reach $12,000 before PK Energy hits 9999 to win the Zuul Gate Finale!
 */
export class GameGhostbusters implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private cash = 4000;
  private pkEnergy = 1200;
  private traps = 3;
  private ghostsCaught = 0;

  private phase: 'intro' | 'map' | 'drive' | 'capture' | 'gameover' = 'intro';
  private timer = 0;

  // Phase 1: City Map (5x4 Manhattan block grid)
  private mapX = 2;
  private mapY = 2;
  private hauntedX = 3;
  private hauntedY = 1;
  private mapStepCd = 0;

  // Phase 2: Ecto-1 Street Drive
  private carX = 160;
  private driveProgress = 0;
  private roadGhosts: { x: number; y: number }[] = [];

  // Phase 3: Proton Stream Capture!
  private busterL = 86;
  private busterR = 234;
  private trapX = 160;
  private trapDropped = false;
  private slimerX = 160;
  private slimerY = 66;
  private slimerVx = 58;
  private beamsActive = false;
  private captureMsg = '';
  private captureTimer = 0;

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.cash = 4000;
    this.pkEnergy = 1200;
    this.traps = 3;
    this.ghostsCaught = 0;
    this.mapX = 2;
    this.mapY = 2;
    this.pickHauntedBlock();
    this.phase = 'intro';
    this.timer = 0;
    this.audio.playLibrarySid('ghostbusters', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private pickHauntedBlock(): void {
    this.hauntedX = Math.floor(Math.random() * 5);
    this.hauntedY = Math.floor(Math.random() * 4);
    if (this.hauntedX === 2 && this.hauntedY === 2) this.hauntedX = 4;
  }

  private startDrive(): void {
    this.phase = 'drive';
    this.carX = 160;
    this.driveProgress = 0;
    this.roadGhosts = [
      { x: 110, y: -20 },
      { x: 205, y: -90 },
      { x: 150, y: -160 },
    ];
    this.audio.playSfx('beep');
  }

  private startCapture(): void {
    this.phase = 'capture';
    this.busterL = 80;
    this.busterR = 240;
    this.trapX = 160;
    this.trapDropped = false;
    this.beamsActive = false;
    this.slimerX = 160;
    this.slimerY = 62;
    this.slimerVx = 64;
    this.captureMsg = 'POSITION TRAP -> PRESS FIRE!';
    this.captureTimer = 0;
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
      if (this.timer > 0.8 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({
          score: this.cash,
          displayText: `$${this.cash}`,
          won: this.cash >= 12000,
        });
      }
      return;
    }

    // PK Energy steadily rises toward 9999 (Zuul awakening!)
    this.pkEnergy += dt * 42;
    if (this.pkEnergy >= 9999 || this.cash >= 12000) {
      this.pkEnergy = Math.min(9999, this.pkEnergy);
      this.phase = 'gameover';
      this.timer = 0;
      this.audio.playSfx(this.cash >= 12000 ? 'cheer' : 'fail');
      return;
    }

    // 1) MANHATTAN CITY MAP
    if (this.phase === 'map') {
      this.mapStepCd -= dt;
      if (this.mapStepCd <= 0) {
        if (input.left) {
          this.mapX = Math.max(0, this.mapX - 1);
          this.mapStepCd = 0.16;
          this.audio.playSfx('click');
        } else if (input.right) {
          this.mapX = Math.min(4, this.mapX + 1);
          this.mapStepCd = 0.16;
          this.audio.playSfx('click');
        } else if (input.up) {
          this.mapY = Math.max(0, this.mapY - 1);
          this.mapStepCd = 0.16;
          this.audio.playSfx('click');
        } else if (input.down) {
          this.mapY = Math.min(3, this.mapY + 1);
          this.mapStepCd = 0.16;
          this.audio.playSfx('click');
        }
      }
      if (input.firePressed || input.pointerTap) {
        if (this.mapX === this.hauntedX && this.mapY === this.hauntedY) {
          this.startDrive();
        } else if (this.mapX === 2 && this.mapY === 2) {
          // Return to Firehouse HQ to empty traps!
          this.traps = 3;
          this.audio.playSfx('cheer');
        } else {
          this.mapX = this.hauntedX;
          this.mapY = this.hauntedY;
          this.startDrive();
        }
      }
      return;
    }

    // 2) ECTO-1 STREET DRIVE & GHOST VACUUM
    if (this.phase === 'drive') {
      this.driveProgress += dt * 0.24;
      if (input.left) this.carX = Math.max(82, this.carX - 135 * dt);
      if (input.right) this.carX = Math.min(238, this.carX + 135 * dt);
      for (const rg of this.roadGhosts) {
        rg.y += 96 * dt;
        if (rg.y > 205) {
          rg.y = -20;
          rg.x = 92 + Math.random() * 136;
        }
        if ((input.fire || Math.abs(rg.x - this.carX) < 18) && Math.abs(rg.y - 144) < 20) {
          this.cash += 250;
          this.pkEnergy = Math.max(400, this.pkEnergy - 150);
          this.audio.playSfx('clayHit');
          rg.y = -40;
          rg.x = 92 + Math.random() * 136;
        }
      }
      if (this.driveProgress >= 1) {
        this.startCapture();
      }
      return;
    }

    // 3) PROTON STREAM CAPTURE!
    if (this.phase === 'capture') {
      this.captureTimer += dt;
      this.slimerX += this.slimerVx * dt;
      if (this.slimerX < 62 || this.slimerX > 258) this.slimerVx = -this.slimerVx;
      this.slimerY = 58 + Math.sin(this.captureTimer * 4) * 14;

      if (!this.trapDropped) {
        if (input.left) this.trapX = Math.max(70, this.trapX - 110 * dt);
        if (input.right) this.trapX = Math.min(250, this.trapX + 110 * dt);
        if (input.firePressed || input.pointerTap) {
          this.trapDropped = true;
          this.beamsActive = true;
          this.busterL = Math.max(36, this.trapX - 66);
          this.busterR = Math.min(284, this.trapX + 66);
          this.captureMsg = 'BEAMS ON! HERD OVER TRAP -> FIRE!';
          this.audio.playSfx('polePlant');
        }
      } else {
        // Herd Slimer directly above the trap!
        if (input.left) {
          this.busterL = Math.max(30, this.busterL - 55 * dt);
          this.busterR = Math.max(this.trapX + 26, this.busterR - 55 * dt);
        }
        if (input.right) {
          this.busterL = Math.min(this.trapX - 26, this.busterL + 55 * dt);
          this.busterR = Math.min(290, this.busterR + 55 * dt);
        }
        // Streams push Slimer toward trap center
        if (this.slimerX < this.busterL + 28) this.slimerVx = Math.abs(this.slimerVx);
        if (this.slimerX > this.busterR - 28) this.slimerVx = -Math.abs(this.slimerVx);

        if (input.firePressed || input.pointerTap) {
          if (Math.abs(this.slimerX - this.trapX) < 34) {
            this.ghostsCaught++;
            this.cash += 2200;
            this.pkEnergy = Math.max(200, this.pkEnergy - 900);
            this.traps = Math.max(1, this.traps - 1);
            this.audio.playSfx('cheer');
            this.pickHauntedBlock();
            this.phase = 'map';
          } else {
            this.pkEnergy += 450;
            this.audio.playSfx('fail');
            this.captureMsg = 'MISSED! WAIT UNTIL SLIMER IS OVER TRAP!';
          }
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#0c120d';
    ctx.fillRect(0, 0, 320, 200);

    // Top PK Energy & Account Bar
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, `CASH $${this.cash}`, 6, 4, '#63ff5c', 1, 'left');
    this.font.draw(ctx, `PK:${Math.floor(this.pkEnergy)}`, 160, 4, this.pkEnergy > 7000 ? '#ff5555' : '#ffe142', 1, 'center');
    this.font.draw(ctx, `GOAL $12000`, 314, 4, '#75cec8', 1, 'right');

    if (this.phase === 'map') {
      // Manhattan City Grid
      ctx.fillStyle = '#1b261d';
      ctx.fillRect(20, 24, 280, 144);
      const blink = Math.floor(this.timer * 6) % 2 === 0;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) {
          const bx = 32 + c * 54;
          const by = 32 + r * 34;
          const isHaunted = c === this.hauntedX && r === this.hauntedY;
          const isHQ = c === 2 && r === 2;
          ctx.fillStyle = isHaunted ? (blink ? '#c46c71' : '#813338') : isHQ ? '#2e2c9b' : '#3a4a3d';
          ctx.fillRect(bx, by, 40, 24);
          if (isHQ) this.font.draw(ctx, 'HQ', bx + 20, by + 8, '#ffffff', 1, 'center');
          if (isHaunted) this.font.draw(ctx, 'GHOST', bx + 20, by + 8, '#ffe142', 1, 'center');
          if (c === this.mapX && r === this.mapY) {
            ctx.strokeStyle = '#63ff5c';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx - 2, by - 2, 44, 28);
          }
        }
      }
      this.font.draw(ctx, 'FAHRE ZUM GEISTER-BLOCK -> FIRE!', 160, 180, '#63ff5c', 1, 'center');
    } else if (this.phase === 'drive') {
      const gb = this.assets.images.romGhostbustersStrip;
      // Overhead Ecto-1 Street Drive
      ctx.fillStyle = '#2c302e';
      ctx.fillRect(70, 16, 180, 168);
      ctx.fillStyle = '#edf171';
      const dashOff = Math.floor(this.timer * 180) % 24;
      for (let y = 16 + dashOff; y < 184; y += 24) ctx.fillRect(158, y, 4, 12);
      // Floating road roamers (ROM Slimer sprite slot 5)
      for (const rg of this.roadGhosts) {
        ctx.drawImage(gb, 5 * 24, 0, 24, 21, Math.round(rg.x - 12), Math.round(rg.y - 10), 24, 21);
      }
      // Ecto-1 ROM sprite (slot 7) + flashing roof light
      const cx = Math.round(this.carX);
      ctx.drawImage(gb, 7 * 24, 0, 24, 21, cx - 14, 134, 28, 28);
      ctx.fillStyle = Math.floor(this.timer * 10) % 2 === 0 ? '#ff4444' : '#4cc9f0';
      ctx.fillRect(cx - 2, 144, 4, 4);
      this.font.draw(ctx, 'ECTO-1: SAUGE GEISTER EIN!', 160, 188, '#63ff5c', 1, 'center');
    } else if (this.phase === 'capture') {
      const gb = this.assets.images.romGhostbustersStrip;
      // Haunted House Street Scene
      ctx.fillStyle = '#14124a';
      ctx.fillRect(0, 16, 320, 120);
      // NYC Haunted Building silhouette
      ctx.fillStyle = '#2a2452';
      ctx.fillRect(50, 28, 220, 108);
      ctx.fillStyle = '#ffe142';
      for (let wy = 40; wy < 110; wy += 22) {
        for (let wx = 72; wx < 248; wx += 32) ctx.fillRect(wx, wy, 14, 12);
      }
      ctx.fillStyle = '#3d3f42';
      ctx.fillRect(0, 136, 320, 48);

      // Real 1984 ROM Slimer sprite (slot 5)
      const gx = Math.round(this.slimerX);
      const gy = Math.round(this.slimerY);
      ctx.drawImage(gb, 5 * 24, 0, 24, 21, gx - 14, gy - 12, 28, 24);

      // Ghost Trap + ROM Trap Beam (slot 4)
      ctx.fillStyle = '#ffe142';
      ctx.fillRect(Math.round(this.trapX - 9), 156, 18, 7);
      if (this.beamsActive) {
        ctx.drawImage(gb, 4 * 24, 0, 24, 21, Math.round(this.trapX - 12), 116, 24, 40);
      }

      // Real 1984 ROM Dual Ghostbusters carrying Proton Packs (slots 0 & 1)!
      const wf = Math.floor(this.timer * 6) % 2;
      ctx.drawImage(gb, wf * 24, 0, 24, 21, Math.round(this.busterL - 12), 140, 24, 24);
      ctx.save();
      ctx.translate(Math.round(this.busterR), 140);
      ctx.scale(-1, 1);
      ctx.drawImage(gb, (1 - wf) * 24, 0, 24, 21, -12, 0, 24, 24);
      ctx.restore();

      if (this.beamsActive) {
        const bf = 2 + (Math.floor(this.timer * 12) % 2);
        ctx.drawImage(gb, bf * 24, 0, 24, 21, Math.round((this.busterL + this.trapX) / 2 - 14), 86, 32, 54);
        ctx.save();
        ctx.translate(Math.round((this.busterR + this.trapX) / 2), 86);
        ctx.scale(-1, 1);
        ctx.drawImage(gb, bf * 24, 0, 24, 21, -16, 0, 32, 54);
        ctx.restore();
      }
      this.font.draw(ctx, this.captureMsg, 160, 188, '#ffe142', 1, 'center');
    }

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(18, 34, 284, 128);
      ctx.strokeStyle = '#63ff5c';
      ctx.lineWidth = 2;
      ctx.strokeRect(19, 35, 282, 126);
      this.font.draw(ctx, 'GHOSTBUSTERS (1984)', 160, 44, '#63ff5c', 1, 'center');
      this.font.draw(ctx, 'ORIGINAL 1984 ROM SID AUDIO', 160, 60, '#ffe142', 1, 'center');
      this.font.draw(ctx, '1) KARTE: GEISTER-HAUS ANFAHREN', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2) ECTO-1: GEISTER EINSAUGEN', 160, 96, '#ffffff', 1, 'center');
      this.font.draw(ctx, '3) FALLE + PROTONENSTRAHL -> FIRE', 160, 110, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 138, '#ffe142', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(36, 62, 248, 76);
      ctx.strokeStyle = '#63ff5c';
      ctx.strokeRect(37, 63, 246, 74);
      this.font.draw(
        ctx,
        this.cash >= 12000 ? 'ZUUL BESIEGT! NYC GERETTET!' : 'PK 9999 - MARSHMALLOW MAN!',
        160,
        78,
        this.cash >= 12000 ? '#63ff5c' : '#ff5555',
        1,
        'center'
      );
      this.font.draw(ctx, `CASH: $${this.cash} (${this.ghostsCaught} GEISTER)`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#ffe142', 1, 'center');
    }
  }
}
