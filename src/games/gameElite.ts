import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Ship3D {
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  isStation?: boolean;
}

/**
 * ELITE (1985 Firebird — ELITE-E.D64).
 * Plays the REAL extracted 1985 50Hz C64 ROM SID music!
 * True 3D wireframe Cobra Mk III space cockpit: perspective starfield, rotating wireframe
 * Viper/Sidewinder/Cobra enemies + Coriolis Space Station, authentic Elite 3D Scanner Radar,
 * Pulse Laser dogfights, and Galactic Trade Bounty progression (HARMLESS -> ELITE)!
 */
export class GameElite implements LibraryGameScene {
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private credits = 100;
  private kills = 0;
  private shield = 100;
  private laserTemp = 0;
  private laserFlash = 0;
  private systemIdx = 0;
  private readonly SYSTEMS = ['LAVE', 'LEESTI', 'DISO', 'ZAONCE', 'RIEDQUAT'];

  private stars: { x: number; y: number; z: number }[] = [];
  private ships: Ship3D[] = [];
  private spawnCd = 1.5;
  private phase: 'intro' | 'flight' | 'gameover' = 'intro';
  private timer = 0;
  private statusMsg = 'WELCOME COMMANDER JAMESON';

  constructor(_assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.credits = 100;
    this.kills = 0;
    this.shield = 100;
    this.laserTemp = 0;
    this.laserFlash = 0;
    this.systemIdx = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.stars = Array.from({ length: 44 }, () => ({
      x: (Math.random() - 0.5) * 280,
      y: (Math.random() - 0.5) * 160,
      z: 20 + Math.random() * 220,
    }));
    this.ships = [
      { name: 'SIDEWINDER', x: -24, y: -10, z: 165, vx: 14, vy: 8, vz: -22, hp: 3 },
      { name: 'COBRA MK1', x: 35, y: 12, z: 220, vx: -12, vy: -6, vz: -18, hp: 4 },
    ];
    this.audio.playLibrarySid('elite', true);
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private rankName(): string {
    if (this.kills >= 12) return 'ELITE';
    if (this.kills >= 8) return 'DEADLY';
    if (this.kills >= 5) return 'COMPETENT';
    if (this.kills >= 2) return 'MOSTLY HARMLESS';
    return 'HARMLESS';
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
        this.phase = 'flight';
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.8 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({
          score: this.credits + this.kills * 250,
          displayText: `${this.credits} CR (${this.rankName().slice(0, 6)})`,
          won: this.kills >= 5,
        });
      }
      return;
    }

    // Cobra Mk III Pitch & Roll steering!
    const turnX = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const turnY = (input.up ? 1 : 0) - (input.down ? 1 : 0);

    for (const s of this.stars) {
      s.z -= 75 * dt;
      s.x += turnX * 95 * dt;
      s.y += turnY * 75 * dt;
      if (s.z < 10) {
        s.z = 240;
        s.x = (Math.random() - 0.5) * 280;
        s.y = (Math.random() - 0.5) * 160;
      }
    }

    if (this.laserFlash > 0) this.laserFlash -= dt;
    this.laserTemp = Math.max(0, this.laserTemp - dt * 28);

    // Fire Pulse Laser!
    if ((input.firePressed || input.pointerTap) && this.laserTemp < 85) {
      this.laserFlash = 0.14;
      this.laserTemp = Math.min(100, this.laserTemp + 16);
      this.audio.playSfx('rifle');
      // Check crosshair hit against closest 3D ship
      for (let i = this.ships.length - 1; i >= 0; i--) {
        const sh = this.ships[i];
        const sx = 160 + (sh.x / sh.z) * 180;
        const sy = 76 + (sh.y / sh.z) * 180;
        if (Math.hypot(sx - 160, sy - 76) < 28 && sh.z < 230) {
          sh.hp--;
          this.audio.playSfx('clayHit');
          if (sh.hp <= 0) {
            this.kills++;
            const bounty = sh.isStation ? 0 : 120 + this.kills * 25;
            this.credits += bounty;
            this.statusMsg = `${sh.name} DESTROYED! +${bounty} CR`;
            this.audio.playSfx('shotgun');
            this.ships.splice(i, 1);
            if (this.kills % 3 === 0) {
              this.systemIdx = (this.systemIdx + 1) % this.SYSTEMS.length;
              this.shield = Math.min(100, this.shield + 20);
              this.statusMsg = `HYPERSPACE -> ${this.SYSTEMS[this.systemIdx]}!`;
            }
          }
          break;
        }
      }
    }

    // Spawn Pirate Raiders!
    this.spawnCd -= dt;
    if (this.spawnCd <= 0 && this.ships.length < 3) {
      this.spawnCd = 2.6;
      const names = ['SIDEWINDER', 'VIPER', 'MAMBA', 'PYTHON', 'THARGOID'];
      this.ships.push({
        name: names[Math.floor(Math.random() * names.length)],
        x: (Math.random() - 0.5) * 140,
        y: (Math.random() - 0.5) * 80,
        z: 230,
        vx: (Math.random() - 0.5) * 28,
        vy: (Math.random() - 0.5) * 22,
        vz: -26 - this.kills * 1.5,
        hp: 3 + Math.floor(this.kills / 4),
      });
    }

    for (let i = this.ships.length - 1; i >= 0; i--) {
      const sh = this.ships[i];
      sh.x += (sh.vx + turnX * 110) * dt;
      sh.y += (sh.vy + turnY * 85) * dt;
      sh.z += sh.vz * dt;
      if (sh.z < 22) {
        // Enemy pass-by laser hit!
        this.shield -= 18;
        this.statusMsg = 'SHIELD HIT! EVADE!';
        this.audio.playSfx('fail');
        this.ships.splice(i, 1);
        if (this.shield <= 0) {
          this.shield = 0;
          this.phase = 'gameover';
          this.timer = 0;
          return;
        }
      }
    }
  }

  private drawWireframeShip(ctx: CanvasRenderingContext2D, sh: Ship3D): void {
    const scale = 180 / Math.max(18, sh.z);
    const cx = 160 + sh.x * scale;
    const cy = 76 + sh.y * scale;
    const w = 18 * scale;
    const h = 9 * scale;
    const rot = Math.sin(this.timer * 2.2 + sh.z * 0.03) * 0.35;

    ctx.strokeStyle = sh.z < 75 ? '#ffb838' : '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    // Classic Cobra / Sidewinder 3D diamond wireframe hull!
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy + rot * h);
    ctx.lineTo(cx + w * 0.55, cy + h);
    ctx.lineTo(cx - w * 0.55, cy + h);
    ctx.lineTo(cx - w, cy - rot * h);
    ctx.closePath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx, cy + h);
    ctx.moveTo(cx - w, cy - rot * h);
    ctx.lineTo(cx + w, cy + rot * h);
    ctx.stroke();
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Deep Space Viewscreen (y=0..136)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);

    // 3D Starfield
    ctx.fillStyle = '#ffffff';
    for (const s of this.stars) {
      const sx = 160 + (s.x / s.z) * 160;
      const sy = 74 + (s.y / s.z) * 160;
      if (sx >= 4 && sx <= 316 && sy >= 14 && sy <= 134) {
        ctx.fillRect(Math.round(sx), Math.round(sy), s.z < 80 ? 2 : 1, 1);
      }
    }

    // 3D Wireframe Ships
    for (const sh of this.ships) this.drawWireframeShip(ctx, sh);

    // Pulse Laser Beams from Cobra Mk III wingtips!
    if (this.laserFlash > 0) {
      ctx.strokeStyle = '#ffb838';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(28, 134);
      ctx.lineTo(160, 76);
      ctx.moveTo(292, 134);
      ctx.lineTo(160, 76);
      ctx.stroke();
    }

    // Center Targeting Crosshair
    ctx.strokeStyle = '#55ff99';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(148, 76);
    ctx.lineTo(155, 76);
    ctx.moveTo(165, 76);
    ctx.lineTo(172, 76);
    ctx.moveTo(160, 64);
    ctx.lineTo(160, 71);
    ctx.moveTo(160, 81);
    ctx.lineTo(160, 88);
    ctx.stroke();

    // Top System & Status Strip
    this.font.draw(ctx, `${this.SYSTEMS[this.systemIdx]}  CR:${this.credits}`, 6, 3, '#ffb838', 1, 'left');
    this.font.draw(ctx, this.rankName(), 314, 3, '#55ff99', 1, 'right');

    // Authentic Elite Cobra Mk III Instrument Dashboard (y=136..200)!
    ctx.fillStyle = '#10141c';
    ctx.fillRect(0, 136, 320, 64);
    ctx.fillStyle = '#ffb838';
    ctx.fillRect(0, 136, 320, 2);

    // Left Gauges: Shield & Laser Temp
    this.font.draw(ctx, 'SHD', 8, 145, '#55ff99', 1, 'left');
    ctx.fillStyle = '#242b33';
    ctx.fillRect(36, 146, 62, 6);
    ctx.fillStyle = this.shield > 35 ? '#55ff99' : '#ff4455';
    ctx.fillRect(36, 146, Math.round((this.shield / 100) * 62), 6);

    this.font.draw(ctx, 'LSR', 8, 159, '#ffb838', 1, 'left');
    ctx.fillStyle = '#242b33';
    ctx.fillRect(36, 160, 62, 6);
    ctx.fillStyle = '#ffb838';
    ctx.fillRect(36, 160, Math.round((this.laserTemp / 100) * 62), 6);

    this.font.draw(ctx, `KILLS:${this.kills}`, 8, 174, '#ffffff', 1, 'left');

    // Iconic Center 3D Ellipse Scanner Radar!
    ctx.strokeStyle = '#ffb838';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(160, 168, 48, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(112, 168);
    ctx.lineTo(208, 168);
    ctx.moveTo(160, 146);
    ctx.lineTo(160, 190);
    ctx.stroke();
    for (const sh of this.ships) {
      const rx = 160 + Math.max(-42, Math.min(42, sh.x * 0.42));
      const rz = 186 - (sh.z / 240) * 34;
      const stalk = Math.max(-12, Math.min(12, sh.y * 0.14));
      ctx.strokeStyle = '#55ff99';
      ctx.beginPath();
      ctx.moveTo(rx, rz);
      ctx.lineTo(rx, rz - stalk);
      ctx.stroke();
      ctx.fillStyle = '#edf171';
      ctx.fillRect(Math.round(rx - 2), Math.round(rz - stalk - 1), 4, 3);
    }

    // Right Status Display
    this.font.draw(ctx, 'COBRA MK3', 312, 145, '#55ff99', 1, 'right');
    this.font.draw(ctx, this.statusMsg.slice(0, 12), 312, 160, '#ffb838', 1, 'right');
    this.font.draw(ctx, 'FIRE=LASER', 312, 175, '#75cec8', 1, 'right');

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(20, 24, 280, 114);
      ctx.strokeStyle = '#ffb838';
      ctx.lineWidth = 2;
      ctx.strokeRect(21, 25, 278, 112);
      this.font.draw(ctx, 'ELITE (1985 FIREBIRD)', 160, 34, '#ffb838', 1, 'center');
      this.font.draw(ctx, 'ORIGINAL 1985 ROM SID AUDIO', 160, 48, '#55ff99', 1, 'center');
      this.font.draw(ctx, 'STEURE DIE COBRA MK III IM 3D-ALL', 160, 70, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'VISIERE PIRATEN AN -> FIRE LASER!', 160, 84, '#edf171', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = LAUNCH', 160, 112, '#55ff99', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillRect(40, 42, 240, 80);
      ctx.strokeStyle = '#ffb838';
      ctx.strokeRect(41, 43, 238, 78);
      this.font.draw(ctx, 'COBRA MK III DESTROYED', 160, 56, '#ff5555', 1, 'center');
      this.font.draw(ctx, `RANK: ${this.rankName()}`, 160, 74, '#ffb838', 1, 'center');
      this.font.draw(ctx, `CREDITS: ${this.credits} CR`, 160, 90, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 108, '#55ff99', 1, 'center');
    }
  }
}
