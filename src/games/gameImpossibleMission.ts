import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Furniture {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  searched: number;
  reward: 'piece' | 'snooze' | 'lift' | 'empty';
}

interface LiftPlat {
  x: number;
  y: number;
  w: number;
  stops: number[];
  stopIdx: number;
}

interface Robot {
  x: number;
  y: number;
  minX: number;
  maxX: number;
  vx: number;
  zapTimer: number;
  zapping: boolean;
  tracksPlayer: boolean;
}

interface RoomDef {
  col: string;
  plats: { x: number; y: number; w: number }[];
  lifts: LiftPlat[];
  items: Furniture[];
  bots: Robot[];
  visited: boolean;
}

/**
 * IMPOSSIBLE MISSION (1984 Epyx — Dennis Caswell).
 * Authentic 2-Shaft Underground Complex (8 distinct rooms + Control Vault),
 * rideable internal room lifts (UP/DOWN on cyan lifts), Security Terminal menu
 * (Reset Lifts / Disable Robots), Pocket Computer Facility Map & Punchcard Puzzle Assembly!
 */
export class GameImpossibleMission implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private score = 0;
  private pieces = 0;
  private readonly TOTAL_PIECES = 8;
  private snoozePasses = 1;
  private liftResets = 2;
  private timeLeftSec = 360; // 6:00 countdown (10 min penalty per death!)

  // Complex layout: 2 vertical elevator shafts (shaft 0 & shaft 1), 4 floors each -> 8 rooms
  private mode: 'elevator' | 'room' | 'terminal' = 'elevator';
  private shaft = 0; // 0 or 1
  private elevY = 38;
  private activeRoom = 0;
  private snoozeTimer = 0;
  private termSel = 0;

  private px = 28;
  private py = 122;
  private vx = 0;
  private vy = 0;
  private facing = 1;
  private onGround = true;
  private somersaulting = false;
  private invuln = 0;
  private liftStepCd = 0;

  private rooms: RoomDef[] = [];
  private statusMsg = 'ANOTHER VISITOR. STAY AWHILE...';
  private statusTimer = 3;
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
    this.score = 0;
    this.pieces = 0;
    this.snoozePasses = 1;
    this.liftResets = 2;
    this.timeLeftSec = 360;
    this.mode = 'elevator';
    this.shaft = 0;
    this.elevY = 38;
    this.snoozeTimer = 0;
    this.phase = 'intro';
    this.timer = 0;
    this.buildComplex();
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private buildComplex(): void {
    const colors = ['#2e2c9b', '#553800', '#3a225d', '#1d4734', '#5c2028', '#22445c', '#4a4a1e', '#333333'];
    this.rooms = Array.from({ length: 8 }, (_, idx) => {
      const alt = idx % 2 === 1;
      return {
        col: colors[idx],
        visited: false,
        plats: alt
          ? [
              { x: 0, y: 142, w: 124 },
              { x: 172, y: 142, w: 148 },
              { x: 16, y: 98, w: 108 },
              { x: 172, y: 98, w: 132 },
              { x: 64, y: 56, w: 192 },
            ]
          : [
              { x: 0, y: 142, w: 320 },
              { x: 18, y: 98, w: 112 },
              { x: 186, y: 98, w: 116 },
              { x: 84, y: 56, w: 152 },
            ],
        lifts: [
          {
            x: 132,
            y: 142,
            w: 36,
            stops: [56, 98, 142],
            stopIdx: 2,
          },
        ],
        items: [
          { x: 34, y: 78, w: 24, h: 20, label: 'TERM', searched: 1, reward: 'empty' }, // live computer terminal!
          { x: 236, y: 78, w: 24, h: 20, label: 'DESK', searched: 0, reward: 'piece' },
          { x: 148, y: 36, w: 26, h: 20, label: 'SAFE', searched: 0, reward: idx < 4 ? 'snooze' : 'lift' },
          { x: 256, y: 122, w: 26, h: 20, label: 'FILE', searched: 0, reward: idx % 3 === 0 ? 'empty' : 'lift' },
        ],
        bots: [
          { x: 206, y: 122, minX: 176, maxX: 298, vx: 38 + idx * 4, zapTimer: 2.1, zapping: false, tracksPlayer: idx >= 3 },
          { x: 116, y: 36, minX: 90, maxX: 224, vx: -34 - idx * 3, zapTimer: 2.5, zapping: false, tracksPlayer: idx % 2 === 1 },
        ],
      };
    });
  }

  private enterRoom(idx: number, fromRightDoor: boolean): void {
    this.activeRoom = idx;
    this.rooms[idx].visited = true;
    this.mode = 'room';
    this.px = fromRightDoor ? 298 : 22;
    this.py = 122;
    this.vx = 0;
    this.vy = 0;
    this.facing = fromRightDoor ? -1 : 1;
    this.invuln = 0.8;
    this.audio.playSfx('diskSeek');
  }

  private killAgent(): void {
    // Authentic C64 Impossible Mission: scream + 10-minute clock penalty + respawn at room entrance!
    this.audio.playSfx('fail');
    this.timeLeftSec = Math.max(0, this.timeLeftSec - 18);
    this.statusMsg = 'AARGH! -10 MIN PENALTY!';
    this.statusTimer = 2.0;
    this.px = 22;
    this.py = 122;
    this.vx = 0;
    this.vy = 0;
    this.invuln = 1.4;
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (this.statusTimer > 0) this.statusTimer -= dt;
    if (this.snoozeTimer > 0) this.snoozeTimer -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.liftStepCd > 0) this.liftStepCd -= dt;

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
        this.cfg.onFinish({
          score: this.score,
          displayText: `${this.score} PTS`,
          won: this.pieces >= this.TOTAL_PIECES,
        });
      }
      return;
    }

    this.timeLeftSec -= dt;
    if (this.timeLeftSec <= 0) {
      this.timeLeftSec = 0;
      this.phase = 'gameover';
      this.timer = 0;
      this.audio.playSfx('fail');
      return;
    }

    // SECURITY COMPUTER TERMINAL MENU
    if (this.mode === 'terminal') {
      if (input.upPressed || input.downPressed) {
        this.termSel = (this.termSel + 1) % 3;
        this.audio.playSfx('click');
      }
      if (input.firePressed || input.pointerTap) {
        const room = this.rooms[this.activeRoom];
        if (this.termSel === 0 && this.snoozePasses > 0) {
          this.snoozePasses--;
          this.snoozeTimer = 10;
          this.statusMsg = 'ROBOTS DISABLED FOR 10 SEC!';
          this.statusTimer = 2.5;
          this.audio.playSfx('cheer');
          this.mode = 'room';
        } else if (this.termSel === 1 && this.liftResets > 0) {
          this.liftResets--;
          for (const lf of room.lifts) {
            lf.stopIdx = 2;
            lf.y = lf.stops[2];
          }
          this.statusMsg = 'LIFTING PLATFORMS RESET!';
          this.statusTimer = 2.0;
          this.audio.playSfx('beep');
          this.mode = 'room';
        } else if (this.termSel === 2) {
          this.mode = 'room';
          this.audio.playSfx('click');
        } else {
          this.audio.playSfx('fail');
        }
      }
      return;
    }

    // UNDERGROUND 2-SHAFT ELEVATOR HUB
    if (this.mode === 'elevator') {
      if (input.up) this.elevY = Math.max(34, this.elevY - 78 * dt);
      if (input.down) this.elevY = Math.min(132, this.elevY + 78 * dt);
      const floors = [38, 68, 98, 128];
      const fIdx = floors.findIndex((fy) => Math.abs(this.elevY - fy) < 11);
      if (fIdx >= 0) {
        if (input.leftPressed && this.shaft === 1 && fIdx === 1) {
          this.shaft = 0;
          this.audio.playSfx('diskSeek');
        } else if (input.rightPressed && this.shaft === 0 && fIdx === 1 && input.fire) {
          this.shaft = 1;
        } else if (input.rightPressed || input.firePressed || input.pointerTap) {
          this.enterRoom(this.shaft * 4 + fIdx, false);
        } else if (input.leftPressed && this.shaft === 0) {
          // Cross-transfer tunnel to Shaft 2!
          this.shaft = 1;
          this.audio.playSfx('diskSeek');
        }
      }
      return;
    }

    // INSIDE SECURITY ROOM
    const room = this.rooms[this.activeRoom];

    // Check standing on an internal cyan Lift Platform!
    const onLift = room.lifts.find(
      (lf) => this.onGround && Math.abs(this.py + 20 - lf.y) < 4 && this.px >= lf.x - 4 && this.px <= lf.x + lf.w + 4
    );
    if (onLift && this.liftStepCd <= 0) {
      if (input.upPressed && onLift.stopIdx > 0) {
        onLift.stopIdx--;
        onLift.y = onLift.stops[onLift.stopIdx];
        this.py = onLift.y - 20;
        this.liftStepCd = 0.22;
        this.audio.playSfx('beep');
        return;
      }
      if (input.downPressed && onLift.stopIdx < onLift.stops.length - 1) {
        onLift.stopIdx++;
        onLift.y = onLift.stops[onLift.stopIdx];
        this.py = onLift.y - 20;
        this.liftStepCd = 0.22;
        this.audio.playSfx('beep');
        return;
      }
    }

    // Check Computer Terminal or Furniture Search (hold UP!)
    const nearTerm = room.items.find(
      (it) => it.label === 'TERM' && Math.abs(this.px - (it.x + it.w / 2)) < 16 && Math.abs(this.py + 20 - (it.y + it.h)) < 12
    );
    if (nearTerm && input.upPressed && this.onGround) {
      this.mode = 'terminal';
      this.termSel = 0;
      this.audio.playSfx('beep');
      return;
    }

    const nearItem = room.items.find(
      (it) => it.label !== 'TERM' && it.searched < 1 && Math.abs(this.px - (it.x + it.w / 2)) < 18 && Math.abs(this.py + 20 - (it.y + it.h)) < 14
    );
    if (nearItem && input.up && this.onGround) {
      nearItem.searched = Math.min(1, nearItem.searched + dt * 0.85);
      if (nearItem.searched >= 1) {
        if (nearItem.reward === 'piece') {
          this.pieces++;
          this.score += 1000;
          this.statusMsg = `PUNCHCARD ${this.pieces}/${this.TOTAL_PIECES} ASSEMBLED!`;
          this.statusTimer = 2.5;
          this.audio.playSfx('cheer');
          if (this.pieces >= this.TOTAL_PIECES) {
            this.score += Math.floor(this.timeLeftSec) * 15;
            this.phase = 'gameover';
            this.timer = 0;
            return;
          }
        } else if (nearItem.reward === 'snooze') {
          this.snoozePasses++;
          this.score += 300;
          this.statusMsg = 'FOUND ROBOT SNOOZE PASS!';
          this.statusTimer = 2.0;
          this.audio.playSfx('beep');
        } else if (nearItem.reward === 'lift') {
          this.liftResets++;
          this.score += 250;
          this.statusMsg = 'FOUND LIFT RESET KEY!';
          this.statusTimer = 2.0;
          this.audio.playSfx('beep');
        } else {
          this.statusMsg = 'NOTHING HERE.';
          this.statusTimer = 1.4;
          this.audio.playSfx('click');
        }
      }
      return;
    }

    // Running & iconic forward Somersault Jump!
    if (this.onGround) {
      if (input.left) {
        this.vx = -84;
        this.facing = -1;
      } else if (input.right) {
        this.vx = 84;
        this.facing = 1;
      } else {
        this.vx = 0;
      }
    }

    if ((input.firePressed || input.pointerTap) && this.onGround) {
      this.vy = -182;
      this.vx = this.facing * 102;
      this.onGround = false;
      this.somersaulting = true;
      this.audio.playSfx('polePlant');
    }

    this.vy = Math.min(230, this.vy + 430 * dt);
    const prevB = this.py + 20;
    this.px += this.vx * dt;
    this.py += this.vy * dt;

    // Left door -> back to elevator; Right door -> cross to paired room on other shaft!
    if (this.px < 8 && this.py > 106) {
      this.mode = 'elevator';
      this.shaft = Math.floor(this.activeRoom / 4);
      this.elevY = [38, 68, 98, 128][this.activeRoom % 4];
      this.audio.playSfx('diskSeek');
      return;
    }
    if (this.px > 312 && this.py > 106) {
      const otherRoom = (this.activeRoom + 4) % 8;
      this.enterRoom(otherRoom, false);
      return;
    }
    this.px = Math.max(10, Math.min(310, this.px));

    // Abyss pit death
    if (this.py > 152) {
      this.killAgent();
      return;
    }

    this.onGround = false;
    const allSurfaces = [...room.plats, ...room.lifts];
    for (const pl of allSurfaces) {
      if (this.px + 5 > pl.x && this.px - 5 < pl.x + pl.w && this.vy >= 0 && prevB <= pl.y + 6 && this.py + 20 >= pl.y) {
        this.py = pl.y - 20;
        this.vy = 0;
        this.onGround = true;
        this.somersaulting = false;
      }
    }

    // Robot AI (patrol + player tracking + high-voltage plasma zap)
    for (const b of room.bots) {
      if (this.snoozeTimer > 0) {
        b.zapping = false;
        continue;
      }
      if (b.tracksPlayer && Math.abs(this.py - b.y) < 12) {
        b.vx = Math.sign(this.px - b.x || 1) * Math.abs(b.vx);
      }
      b.zapTimer -= dt;
      if (b.zapTimer <= 0) {
        b.zapping = !b.zapping;
        b.zapTimer = b.zapping ? 0.55 : 1.9;
        if (b.zapping) this.audio.playSfx('ice');
      }
      if (!b.zapping) {
        b.x += b.vx * dt;
        if (b.x < b.minX || b.x > b.maxX) b.vx = -b.vx;
      }
      const reach = b.zapping ? 34 : 11;
      if (this.invuln <= 0 && Math.abs(this.px - b.x) < reach && Math.abs(this.py - b.y) < 16) {
        this.killAgent();
        return;
      }
    }
  }

  private renderPocketHud(ctx: CanvasRenderingContext2D): void {
    // Authentic bottom C64 Pocket Computer Panel (y=152..200)!
    ctx.fillStyle = '#1b1b1b';
    ctx.fillRect(0, 152, 320, 48);
    ctx.strokeStyle = '#7b7b7b';
    ctx.strokeRect(1, 153, 318, 46);

    // 1) Left: Facility Map (2 shafts x 4 floors = 8 rooms)
    ctx.fillStyle = '#000000';
    ctx.fillRect(8, 157, 74, 38);
    this.font.draw(ctx, 'MAP', 12, 159, '#75cec8', 1, 'left');
    for (let s = 0; s < 2; s++) {
      const sx = 34 + s * 22;
      ctx.fillStyle = '#555555';
      ctx.fillRect(sx, 159, 3, 34);
      for (let f = 0; f < 4; f++) {
        const rIdx = s * 4 + f;
        const ry = 160 + f * 8;
        const hasPiece = this.rooms[rIdx].items.some((it) => it.reward === 'piece' && it.searched < 1);
        ctx.fillStyle =
          this.mode !== 'elevator' && this.activeRoom === rIdx
            ? '#edf171'
            : !this.rooms[rIdx].visited
              ? '#3a3a3a'
              : hasPiece
                ? '#c46c71'
                : '#56ac4d';
        ctx.fillRect(sx + 5, ry, 11, 6);
      }
    }

    // 2) Center: Collected Punchcard Puzzle Assembly (8 interlocking cards!)
    ctx.fillStyle = '#000000';
    ctx.fillRect(88, 157, 134, 38);
    this.font.draw(ctx, `PUZZLE ${this.pieces}/${this.TOTAL_PIECES}`, 94, 160, '#edf171', 1, 'left');
    for (let i = 0; i < 8; i++) {
      const px = 94 + (i % 4) * 30;
      const py = 171 + Math.floor(i / 4) * 11;
      ctx.fillStyle = i < this.pieces ? '#58f287' : '#242424';
      ctx.fillRect(px, py, 24, 8);
      if (i < this.pieces) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(px + 4 + (i % 3) * 4, py + 2, 4, 4);
      }
    }

    // 3) Right: Clock + Passes
    ctx.fillStyle = '#000000';
    ctx.fillRect(228, 157, 84, 38);
    const mm = Math.floor(this.timeLeftSec / 60);
    const ss = Math.floor(this.timeLeftSec % 60);
    this.font.draw(ctx, `0${mm}:${String(ss).padStart(2, '0')}`, 270, 160, this.timeLeftSec < 60 ? '#ff5555' : '#58f287', 1, 'center');
    this.font.draw(ctx, `SNZ:${this.snoozePasses} LFT:${this.liftResets}`, 270, 172, '#75cec8', 1, 'center');
    this.font.draw(ctx, `${this.score}`, 270, 183, '#ffffff', 1, 'center');
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.phase === 'intro') {
      ctx.drawImage(this.assets.images.romImpMisCover, 0, 0, 320, 200);
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(0, 170, 320, 30);
      this.font.draw(ctx, '"STAY AWHILE... STAY FOREVER!"', 160, 174, '#58f287', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE TO INFILTRATE COMPLEX', 160, 186, '#edf171', 1, 'center');
      return;
    }

    ctx.fillStyle = '#0c1017';
    ctx.fillRect(0, 0, 320, 152);

    if (this.mode === 'terminal') {
      ctx.fillStyle = '#183824';
      ctx.fillRect(28, 16, 264, 124);
      ctx.strokeStyle = '#58f287';
      ctx.strokeRect(28, 16, 264, 124);
      this.font.draw(ctx, 'SECURITY TERMINAL ACCESS', 160, 26, '#edf171', 1, 'center');
      const opts = [
        `DISABLE ROBOTS (${this.snoozePasses} LEFT)`,
        `RESET LIFTS (${this.liftResets} LEFT)`,
        'LOG OFF TERMINAL',
      ];
      for (let i = 0; i < 3; i++) {
        const y = 56 + i * 22;
        if (this.termSel === i) {
          ctx.fillStyle = '#58f287';
          ctx.fillRect(44, y - 3, 232, 15);
        }
        this.font.draw(ctx, opts[i], 160, y, this.termSel === i ? '#000000' : '#58f287', 1, 'center');
      }
      this.renderPocketHud(ctx);
      return;
    }

    if (this.mode === 'elevator') {
      // Underground Concrete Shaft Hub
      ctx.fillStyle = '#2a2e38';
      ctx.fillRect(0, 0, 320, 152);
      ctx.fillStyle = '#000000';
      ctx.fillRect(136, 0, 48, 152);

      const floors = [38, 68, 98, 128];
      for (let i = 0; i < 4; i++) {
        const fy = floors[i];
        const rIdx = this.shaft * 4 + i;
        const rem = this.rooms[rIdx].items.some((it) => it.reward === 'piece' && it.searched < 1);
        ctx.fillStyle = '#4b5f70';
        ctx.fillRect(0, fy + 8, 136, 6);
        ctx.fillRect(184, fy + 8, 136, 6);
        this.font.draw(ctx, `SHAFT ${this.shaft + 1}-${i + 1}`, 248, fy - 4, rem ? '#edf171' : '#56ac4d', 1, 'center');
      }
      this.font.draw(ctx, 'LEFT=OTHER SHAFT  RIGHT/FIRE=ENTER', 160, 6, '#75cec8', 1, 'center');

      // Elevator Car + ROM Agent 4125
      ctx.fillStyle = '#b2b2b2';
      ctx.fillRect(140, Math.round(this.elevY - 12), 40, 22);
      ctx.drawImage(this.assets.images.romImpMisStrip, 0, 0, 24, 21, 148, Math.round(this.elevY - 11), 22, 19);
    } else {
      const room = this.rooms[this.activeRoom];
      ctx.fillStyle = room.col;
      ctx.fillRect(0, 0, 320, 152);

      // Fixed Catwalks
      for (const pl of room.plats) {
        ctx.fillStyle = '#111111';
        ctx.fillRect(pl.x, pl.y, pl.w, 6);
        ctx.fillStyle = '#b2b2b2';
        ctx.fillRect(pl.x, pl.y, pl.w, 2);
      }
      // Rideable Cyan Lift Platforms!
      for (const lf of room.lifts) {
        ctx.fillStyle = '#75cec8';
        ctx.fillRect(lf.x, lf.y, lf.w, 5);
        for (const st of lf.stops) {
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(lf.x + lf.w / 2 - 1, st, 2, 3);
        }
      }

      // Left & Right corridor doors
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 114, 7, 28);
      ctx.fillRect(313, 114, 7, 28);

      // Furniture & Computer Terminals
      for (const it of room.items) {
        ctx.fillStyle = it.label === 'TERM' ? '#58f287' : it.searched >= 1 ? '#222222' : '#edf171';
        ctx.fillRect(it.x, it.y, it.w, it.h);
        ctx.strokeStyle = '#000000';
        ctx.strokeRect(it.x, it.y, it.w, it.h);
        this.font.draw(ctx, it.label, it.x + it.w / 2, it.y + 6, '#000000', 1, 'center');
        if (it.searched > 0 && it.searched < 1) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(it.x, it.y - 8, it.w, 5);
          ctx.fillStyle = '#58f287';
          ctx.fillRect(it.x + 1, it.y - 7, Math.round((it.w - 2) * it.searched), 3);
        }
      }

      // 100% ROM Rotating Robots & Plasma Arc
      const strip = this.assets.images.romImpMisStrip;
      for (const b of room.bots) {
        const bx = Math.round(b.x);
        const by = Math.round(b.y);
        const rSlot = b.zapping ? 9 : 6 + (Math.floor(this.timer * 5 + bx * 0.05) % 3);
        ctx.save();
        if (this.snoozeTimer > 0) ctx.globalAlpha = 0.45;
        ctx.drawImage(strip, rSlot * 24, 0, 24, 21, bx - 12, by - 1, 24, 21);
        ctx.restore();
        if (b.zapping) {
          ctx.fillStyle = Math.floor(this.timer * 20) % 2 === 0 ? '#75cec8' : '#ffffff';
          ctx.fillRect(bx - 34, by + 7, 68, 3);
        }
      }

      // 100% ROM Agent 4125
      if (this.invuln <= 0 || Math.floor(this.timer * 14) % 2 === 0) {
        const aSlot = this.somersaulting
          ? 4 + (Math.floor(this.timer * 14) % 2)
          : Math.abs(this.vx) > 8
            ? 1 + (Math.floor(this.timer * 12) % 3)
            : 0;
        ctx.save();
        ctx.translate(Math.round(this.px), Math.round(this.py));
        if (this.facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(strip, aSlot * 24, 0, 24, 21, -12, -1, 24, 21);
        ctx.restore();
      }

      if (this.statusTimer > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(30, 4, 260, 13);
        this.font.draw(ctx, this.statusMsg, 160, 7, '#edf171', 1, 'center');
      }
    }

    this.renderPocketHud(ctx);

    if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(38, 46, 244, 72);
      ctx.strokeStyle = '#58f287';
      ctx.strokeRect(39, 47, 242, 70);
      this.font.draw(
        ctx,
        this.pieces >= this.TOTAL_PIECES ? 'ATOMBENDER FOIL! VICTORY!' : 'ELVIN DESTROYED THE WORLD!',
        160,
        60,
        '#edf171',
        1,
        'center'
      );
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 80, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE', 160, 98, '#58f287', 1, 'center');
    }
  }
}
