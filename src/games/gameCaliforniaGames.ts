import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

type CaliEvent = 'halfpipe' | 'footbag' | 'surfing' | 'skating' | 'bmx' | 'frisbee';

const CALI_LIST: { id: CaliEvent; name: string; hint: string }[] = [
  { id: 'halfpipe', name: '1) HALF PIPE', hint: 'L/R PUMP + FIRE = AERIAL TRICK' },
  { id: 'footbag', name: '2) FOOT BAG', hint: 'L/R LAUFEN + FIRE = KICK COMBO' },
  { id: 'surfing', name: '3) SURFING', hint: 'UP/DN CARVEN + FIRE = 360 AIR' },
  { id: 'skating', name: '4) ROLLER SKATING', hint: 'UP/DN SPUR + FIRE = SPRINGEN' },
  { id: 'bmx', name: '5) BMX RACING', hint: 'R=GAS UP/DN=FLIP FIRE=JUMP' },
  { id: 'frisbee', name: '6) FLYING DISK', hint: 'FIRE=WURF L/R=FANGEN!' },
];

/**
 * CALIFORNIA GAMES (1987 Epyx — CALIGAM0/1/2.D64).
 * All 6 authentic SoCal Sports Events (Half Pipe, Foot Bag, Surfing, Skating, BMX, Flying Disk)!
 * Play any single event or a full 6-Event SoCal Championship (with 1-8P Local & Live-Room support!).
 */
export class GameCaliforniaGames implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private phase: 'menu' | 'play' | 'event_done' | 'tour_done' = 'menu';
  private menuIdx = 0; // 0 = All 6 Events, 1..6 = Individual event
  private queue: CaliEvent[] = [];
  private qIdx = 0;
  private activeEvent: CaliEvent = 'halfpipe';
  private totalScore = 0;
  private evScore = 0;
  private evTime = 24;
  private timer = 0;
  private msg = '';

  // Shared compact physics state per SoCal event
  private px = 160;
  private py = 120;
  private vx = 0;
  private vy = 0;
  private bx = 160;
  private by = 60;
  private bvx = 30;
  private bvy = 0;
  private combo = 0;
  private obst: { x: number; y: number }[] = [];
  private frisbeeStage: 'power' | 'fly' | 'caught' = 'power';
  private powerBar = 0;

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.phase = 'menu';
    this.menuIdx = 0;
    this.totalScore = 0;
    this.timer = 0;
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private startEvent(ev: CaliEvent): void {
    this.activeEvent = ev;
    this.phase = 'play';
    this.evScore = 0;
    this.evTime = ev === 'frisbee' ? 18 : 22;
    this.timer = 0;
    this.combo = 0;
    this.msg = '';
    this.px = ev === 'halfpipe' ? 160 : ev === 'footbag' ? 160 : 64;
    this.py = ev === 'surfing' ? 110 : 144;
    this.vx = ev === 'halfpipe' ? 115 : 0;
    this.vy = 0;
    this.bx = 160;
    this.by = 54;
    this.bvx = 42;
    this.bvy = 0;
    this.frisbeeStage = 'power';
    this.powerBar = 0;
    this.obst = Array.from({ length: 4 }, (_, i) => ({ x: 240 + i * 95, y: 124 + (i % 2) * 26 }));
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (input.backPressed && !this.cfg.isOnlineRoom) {
      if (this.phase === 'menu') {
        this.audio.playSfx('click');
        this.cfg.onExit();
      } else {
        this.phase = 'menu';
      }
      return;
    }

    if (this.phase === 'menu') {
      if (input.upPressed) {
        this.menuIdx = (this.menuIdx + 6) % 7;
        this.audio.playSfx('click');
      } else if (input.downPressed) {
        this.menuIdx = (this.menuIdx + 1) % 7;
        this.audio.playSfx('click');
      }
      if (input.pointerTap) {
        const idx = Math.floor((input.pointerTap.y - 46) / 18);
        if (idx >= 0 && idx <= 6) {
          this.menuIdx = idx;
          this.launchFromMenu();
          return;
        }
      }
      if (input.firePressed) this.launchFromMenu();
      return;
    }

    if (this.phase === 'event_done') {
      if (this.timer > 1.2 && (input.firePressed || input.pointerTap)) {
        this.qIdx++;
        if (this.qIdx < this.queue.length) {
          this.startEvent(this.queue[this.qIdx]);
        } else {
          this.phase = 'tour_done';
          this.timer = 0;
        }
      }
      return;
    }

    if (this.phase === 'tour_done') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({ score: this.totalScore, displayText: `${this.totalScore} PTS`, won: true });
      }
      return;
    }

    // Active SoCal Event Simulation
    this.evTime -= dt;
    if (this.evTime <= 0) {
      this.totalScore += this.evScore;
      this.audio.playSfx('cheer');
      this.phase = 'event_done';
      this.timer = 0;
      return;
    }

    if (this.activeEvent === 'halfpipe') {
      // U-shaped half-pipe pendulum physics!
      const accel = (160 - this.px) * 3.4;
      this.vx += accel * dt;
      if (input.left) this.vx -= 85 * dt;
      if (input.right) this.vx += 85 * dt;
      this.vx = Math.max(-210, Math.min(210, this.vx));
      this.px = Math.max(42, Math.min(278, this.px + this.vx * dt));
      const norm = (this.px - 160) / 118;
      this.py = 160 - norm * norm * 88;
      if (Math.abs(norm) > 0.75 && (input.firePressed || input.pointerTap)) {
        this.combo++;
        this.evScore += 250 + this.combo * 50;
        this.msg = this.combo % 2 === 0 ? 'HAND PLANT! +350' : 'AERIAL TURN! +300';
        this.audio.playSfx('clayHit');
      }
    } else if (this.activeEvent === 'footbag') {
      // Hacky Sack Juggling!
      if (input.left) this.px = Math.max(28, this.px - 155 * dt);
      if (input.right) this.px = Math.min(292, this.px + 155 * dt);
      this.bvy += 260 * dt;
      this.bx += this.bvx * dt;
      this.by += this.bvy * dt;
      if (this.bx < 20 || this.bx > 300) this.bvx = -this.bvx;
      if (this.by >= 134 && this.by <= 162 && Math.abs(this.bx - this.px) < 22 && this.bvy > 0) {
        const bonus = input.fire ? 180 : 90;
        this.bvy = -178 - Math.random() * 25;
        this.bvx = (this.bx - this.px) * 4.5 + (Math.random() - 0.5) * 35;
        this.combo++;
        this.evScore += bonus + this.combo * 20;
        this.msg = input.fire ? `DIZZYING KICK x${this.combo}!` : `KICK x${this.combo}`;
        this.audio.playSfx('polePlant');
      } else if (this.by > 176) {
        this.combo = 0;
        this.by = 48;
        this.bx = this.px;
        this.bvy = 0;
        this.audio.playSfx('fail');
      }
    } else if (this.activeEvent === 'surfing') {
      // Pacific Wave Carving + 360 Aerials!
      if (input.up) this.py = Math.max(58, this.py - 115 * dt);
      if (input.down) this.py = Math.min(156, this.py + 115 * dt);
      if (input.left) this.px = Math.max(46, this.px - 90 * dt);
      if (input.right) this.px = Math.min(265, this.px + 90 * dt);
      this.evScore += Math.round(dt * 45);
      if (this.py < 82 && (input.firePressed || input.pointerTap)) {
        this.evScore += 320;
        this.msg = '360 TUBE AIR! +320';
        this.audio.playSfx('splash');
      }
    } else if (this.activeEvent === 'skating' || this.activeEvent === 'bmx') {
      // Venice Boardwalk Skating & BMX Dirt Jumps!
      if (this.vy !== 0 || this.py < 144) {
        this.vy += 380 * dt;
        this.py += this.vy * dt;
        if (this.py >= 144) {
          this.py = 144;
          this.vy = 0;
        }
      } else if (input.firePressed || input.upPressed || input.pointerTap) {
        this.vy = -168;
        this.evScore += 80;
        this.msg = this.activeEvent === 'bmx' ? 'TABLETOP JUMP!' : 'BOARDWALK HOP!';
        this.audio.playSfx('polePlant');
      }
      const spd = input.right ? 155 : 115;
      this.evScore += Math.round(dt * 35);
      for (const o of this.obst) {
        o.x -= spd * dt;
        if (o.x < -16) {
          o.x = 330 + Math.random() * 80;
          this.evScore += 100;
        }
        if (Math.abs(o.x - this.px) < 14 && this.py > 130) {
          o.x = 350;
          this.evScore = Math.max(0, this.evScore - 120);
          this.msg = 'WIPEOUT!';
          this.audio.playSfx('fail');
        }
      }
    } else if (this.activeEvent === 'frisbee') {
      // Flying Disk Throw & Diving Catch!
      if (this.frisbeeStage === 'power') {
        this.powerBar = (Math.sin(this.timer * 5.2) + 1) / 2;
        if (input.firePressed || input.pointerTap) {
          this.frisbeeStage = 'fly';
          this.bx = 36;
          this.by = 128;
          this.bvx = 115 + this.powerBar * 95;
          this.bvy = -68;
          this.px = 210;
          this.audio.playSfx('ski');
        }
      } else if (this.frisbeeStage === 'fly') {
        if (input.left) this.px = Math.max(90, this.px - 140 * dt);
        if (input.right) this.px = Math.min(300, this.px + 140 * dt);
        this.bvy += 65 * dt;
        this.bx += this.bvx * dt;
        this.by += this.bvy * dt;
        if (Math.hypot(this.bx - this.px, this.by - 144) < 22) {
          this.evScore += Math.round(600 + this.bx * 3);
          this.msg = `GREAT CATCH! +${this.evScore}`;
          this.audio.playSfx('cheer');
          this.frisbeeStage = 'power';
        } else if (this.by > 168 || this.bx > 316) {
          this.msg = 'DROPPED DISK!';
          this.audio.playSfx('fail');
          this.frisbeeStage = 'power';
        }
      }
    }
  }

  private launchFromMenu(): void {
    this.audio.playSfx('beep');
    this.totalScore = 0;
    this.qIdx = 0;
    this.queue =
      this.menuIdx === 0 ? CALI_LIST.map((e) => e.id) : [CALI_LIST[this.menuIdx - 1].id];
    this.startEvent(this.queue[0]);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Sunset SoCal backdrop
    ctx.fillStyle = '#261e45';
    ctx.fillRect(0, 0, 320, 200);

    if (this.phase === 'menu') {
      ctx.fillStyle = '#17142b';
      ctx.fillRect(10, 10, 300, 180);
      ctx.strokeStyle = '#38e8d8';
      ctx.lineWidth = 2;
      ctx.strokeRect(11, 11, 298, 178);
      this.font.draw(ctx, 'CALIFORNIA GAMES (1987)', 160, 18, '#ff7e5f', 1, 'center');
      this.font.draw(ctx, 'EPYX - 6 SOCAL EVENTS', 160, 31, '#38e8d8', 1, 'center');

      const labels = ['0) ALLE 6 EVENTS (TOURNAMENT)', ...CALI_LIST.map((e) => e.name)];
      for (let i = 0; i < labels.length; i++) {
        const y = 47 + i * 18;
        const active = i === this.menuIdx;
        if (active) {
          ctx.fillStyle = '#4e223d';
          ctx.fillRect(20, y - 2, 280, 15);
        }
        this.font.draw(ctx, (active ? '>' : ' ') + labels[i], 26, y + 1, active ? '#ffe066' : '#ffffff', 1, 'left');
      }
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 176, '#38e8d8', 1, 'center');
      return;
    }

    // Event Sky + Beach / Ramp / Ocean
    ctx.fillStyle = '#75cec8';
    ctx.fillRect(0, 16, 320, 94);
    ctx.fillStyle = this.activeEvent === 'surfing' ? '#2e2c9b' : '#edf171';
    ctx.fillRect(0, 110, 320, 74);

    if (this.activeEvent === 'halfpipe') {
      // Wooden Half-Pipe U-curve!
      ctx.fillStyle = '#8e5029';
      ctx.beginPath();
      ctx.moveTo(28, 66);
      ctx.quadraticCurveTo(160, 224, 292, 66);
      ctx.lineTo(292, 184);
      ctx.lineTo(28, 184);
      ctx.closePath();
      ctx.fill();
    } else if (this.activeEvent === 'surfing') {
      // 100% ROM-extracted 1987 Epyx Surfing Ocean Wave bitmap (CALIGAM1.D64 $6000) scrolling live!
      const wave = this.assets.images.romCaliSurfWave;
      const sx = Math.floor(this.timer * 48) % 320;
      ctx.drawImage(wave, -sx, 78, 320, 106);
      ctx.drawImage(wave, 320 - sx, 78, 320, 106);
      // Shark fin patrol
      const fx = (320 - ((Math.floor(this.timer * 42) + 80) % 360));
      ctx.drawImage(this.assets.images.romCaliAtlas, 3 * 16, 0, 16, 16, fx, 152, 16, 16);
    } else if (this.activeEvent === 'skating' || this.activeEvent === 'bmx') {
      ctx.fillStyle = this.activeEvent === 'bmx' ? '#8e5029' : '#b2b2b2';
      ctx.fillRect(0, 134, 320, 48);
      for (const o of this.obst) {
        ctx.fillStyle = '#813338';
        ctx.fillRect(Math.round(o.x - 7), 144, 14, 12);
        ctx.fillStyle = '#edf171';
        ctx.fillRect(Math.round(o.x - 5), 146, 10, 3);
      }
    }

    // Crisp C64 Athlete Sprite (romCaliAtlas: 0=Skater, 1=Surfer, 2=BMX)
    const x = Math.round(this.px);
    const y = Math.round(this.py);
    const slot = this.activeEvent === 'surfing' ? 1 : this.activeEvent === 'bmx' ? 2 : 0;
    ctx.drawImage(this.assets.images.romCaliAtlas, slot * 16, 0, 16, 16, x - 10, y - 22, 20, 22);

    if (this.activeEvent === 'footbag') {
      ctx.fillStyle = '#ff4fd8';
      ctx.fillRect(Math.round(this.bx - 3), Math.round(this.by - 3), 6, 6);
    } else if (this.activeEvent === 'frisbee') {
      if (this.frisbeeStage === 'power') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(50, 74, 220, 14);
        ctx.fillStyle = '#38e8d8';
        ctx.fillRect(52, 76, Math.round(this.powerBar * 216), 10);
        this.font.draw(ctx, 'POWER -> PRESS FIRE!', 160, 58, '#000000', 1, 'center');
      } else {
        ctx.fillStyle = '#ff4fd8';
        ctx.fillRect(Math.round(this.bx - 6), Math.round(this.by - 2), 12, 4);
      }
    }

    // Top HUD
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 16);
    const meta = CALI_LIST.find((e) => e.id === this.activeEvent)!;
    this.font.draw(ctx, meta.name.slice(3), 6, 4, '#ff7e5f', 1, 'left');
    this.font.draw(ctx, `T:${Math.max(0, Math.ceil(this.evTime))}S`, 166, 4, '#ffffff', 1, 'center');
    this.font.draw(ctx, `PTS ${this.evScore}`, 314, 4, '#ffe066', 1, 'right');

    // Bottom Hint Bar
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);
    this.font.draw(ctx, this.msg || meta.hint, 160, 188, '#38e8d8', 1, 'center');

    if (this.phase === 'event_done' || this.phase === 'tour_done') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(40, 58, 240, 80);
      ctx.strokeStyle = '#38e8d8';
      ctx.strokeRect(41, 59, 238, 78);
      this.font.draw(
        ctx,
        this.phase === 'event_done' ? `${meta.name.slice(3)} DONE!` : 'CALIFORNIA GAMES DONE!',
        160,
        72,
        '#ffe066',
        1,
        'center'
      );
      this.font.draw(ctx, `TOTAL: ${this.totalScore} PTS`, 160, 94, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 116, '#38e8d8', 1, 'center');
    }
  }
}
