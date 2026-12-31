import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

interface Piece {
  side: 'light' | 'dark';
  kind: string;
  code: string;
  hp: number;
  maxHp: number;
  range: number;
  spd: number;
  dmg: number;
  r: number;
  c: number;
}

/**
 * ARCHON — THE LIGHT AND THE DARK (1983 Electronic Arts — ARCHON1.T64).
 * Iconic 9x9 luminary-shifting fantasy chessboard + REAL-TIME ARENA COMBAT whenever pieces clash!
 * Command Wizard, Unicorn, Phoenix, Archer, Knight (Light) vs Sorceress, Dragon, Banshee, Troll, Goblin (Dark).
 * Capture all 5 Power Points or defeat the enemy army!
 */
export class GameArchon implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private phase: 'intro' | 'board' | 'arena' | 'gameover' = 'intro';
  private timer = 0;
  private score = 0;
  private lumPhase = 0; // Cycles Light <-> Dark squares!

  // Board state (9x9)
  private pieces: Piece[] = [];
  private curR = 4;
  private curC = 1;
  private picked: Piece | null = null;
  private turn: 'light' | 'dark' = 'light';
  private moveCd = 0;
  private readonly POWER_POINTS: [number, number][] = [
    [0, 4],
    [4, 0],
    [4, 4],
    [4, 8],
    [8, 4],
  ];

  // Real-time Arena Duel state!
  private atkPiece!: Piece;
  private defPiece!: Piece;
  private ax = 68;
  private ay = 104;
  private dx = 252;
  private dy = 104;
  private aHp = 10;
  private dHp = 10;
  private aFireCd = 0;
  private dFireCd = 0.8;
  private bolts: { x: number; y: number; vx: number; vy: number; fromLight: boolean; dmg: number }[] = [];
  private winner: 'light' | 'dark' | null = null;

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
    this.score = 0;
    this.lumPhase = 0;
    this.turn = 'light';
    this.picked = null;
    this.curR = 4;
    this.curC = 1;
    this.winner = null;
    this.setupBoard();
    this.audio.stopMusic();
    this.audio.playSfx('beep');
  }

  private setupBoard(): void {
    const mk = (side: 'light' | 'dark', kind: string, code: string, hp: number, spd: number, dmg: number, r: number, c: number): Piece => ({
      side,
      kind,
      code,
      hp,
      maxHp: hp,
      range: 3,
      spd,
      dmg,
      r,
      c,
    });
    this.pieces = [
      // Light Army (Left side)
      mk('light', 'WIZARD', 'WZ', 12, 76, 3, 4, 0),
      mk('light', 'PHOENIX', 'PH', 11, 88, 3, 2, 0),
      mk('light', 'UNICORN', 'UN', 10, 92, 2, 6, 0),
      mk('light', 'ARCHER', 'AR', 8, 82, 2, 1, 1),
      mk('light', 'KNIGHT', 'KN', 9, 78, 2, 3, 1),
      mk('light', 'KNIGHT', 'KN', 9, 78, 2, 5, 1),
      mk('light', 'ARCHER', 'AR', 8, 82, 2, 7, 1),
      // Dark Army (Right side)
      mk('dark', 'SORCERESS', 'SO', 12, 74, 3, 4, 8),
      mk('dark', 'DRAGON', 'DR', 12, 72, 3, 2, 8),
      mk('dark', 'BANSHEE', 'BA', 10, 86, 2, 6, 8),
      mk('dark', 'TROLL', 'TR', 10, 64, 3, 1, 7),
      mk('dark', 'GOBLIN', 'GB', 7, 82, 2, 3, 7),
      mk('dark', 'GOBLIN', 'GB', 7, 82, 2, 5, 7),
      mk('dark', 'TROLL', 'TR', 10, 64, 3, 7, 7),
    ];
  }

  private pieceAt(r: number, c: number): Piece | undefined {
    return this.pieces.find((p) => p.r === r && p.c === c);
  }

  private enterArena(attacker: Piece, defender: Piece): void {
    this.atkPiece = attacker;
    this.defPiece = defender;
    this.phase = 'arena';
    this.ax = 66;
    this.ay = 104;
    this.dx = 254;
    this.dy = 104;
    // Luminary square color bonus (authentic 1983 Archon mechanic!)
    const lightSq = (defender.r + defender.c + Math.floor(this.lumPhase)) % 2 === 0;
    this.aHp = attacker.hp + (attacker.side === 'light' && lightSq ? 3 : attacker.side === 'dark' && !lightSq ? 3 : 0);
    this.dHp = defender.hp + (defender.side === 'light' && lightSq ? 3 : defender.side === 'dark' && !lightSq ? 3 : 0);
    this.aFireCd = 0.2;
    this.dFireCd = 0.7;
    this.bolts = [];
    this.audio.playSfx('shotgun');
  }

  private finishTurn(): void {
    this.lumPhase += 0.5;
    // Check win conditions: all 5 power points OR enemy wiped out
    const lightCount = this.pieces.filter((p) => p.side === 'light').length;
    const darkCount = this.pieces.filter((p) => p.side === 'dark').length;
    const lightPP = this.POWER_POINTS.filter(([r, c]) => this.pieceAt(r, c)?.side === 'light').length;
    const darkPP = this.POWER_POINTS.filter(([r, c]) => this.pieceAt(r, c)?.side === 'dark').length;

    if (darkCount === 0 || lightPP >= 5) {
      this.winner = 'light';
      this.score += 3000;
      this.phase = 'gameover';
      this.timer = 0;
      this.audio.playSfx('cheer');
      return;
    }
    if (lightCount === 0 || darkPP >= 5) {
      this.winner = 'dark';
      this.phase = 'gameover';
      this.timer = 0;
      this.audio.playSfx('fail');
      return;
    }

    if (this.turn === 'light') {
      this.turn = 'dark';
      this.runDarkAiMove();
    } else {
      this.turn = 'light';
    }
  }

  private runDarkAiMove(): void {
    const darks = this.pieces.filter((p) => p.side === 'dark');
    const lights = this.pieces.filter((p) => p.side === 'light');
    if (!darks.length || !lights.length) return;
    // Pick a dark piece and advance toward nearest light piece or center power point
    const mover = darks[Math.floor(Math.random() * darks.length)];
    const target = lights.sort((a, b) => Math.abs(a.r - mover.r) + Math.abs(a.c - mover.c) - (Math.abs(b.r - mover.r) + Math.abs(b.c - mover.c)))[0];
    const dr = Math.max(-2, Math.min(2, target.r - mover.r));
    const dc = Math.max(-2, Math.min(2, target.c - mover.c));
    const nr = Math.max(0, Math.min(8, mover.r + dr));
    const nc = Math.max(0, Math.min(8, mover.c + dc));
    const occ = this.pieceAt(nr, nc);
    if (!occ) {
      mover.r = nr;
      mover.c = nc;
      this.turn = 'light';
    } else if (occ.side === 'light') {
      // Dark challenges Light -> real-time arena combat (player always controls Light!)
      this.enterArena(occ, mover);
    } else {
      this.turn = 'light';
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
      if (this.timer > 0.35 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('beep');
        this.phase = 'board';
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (this.timer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({
          score: this.score,
          displayText: `${this.score} PTS`,
          won: this.winner === 'light',
        });
      }
      return;
    }

    // 1) STRATEGIC 9x9 BOARD PHASE
    if (this.phase === 'board') {
      this.moveCd -= dt;
      if (this.moveCd <= 0) {
        if (input.left) {
          this.curC = Math.max(0, this.curC - 1);
          this.moveCd = 0.14;
          this.audio.playSfx('click');
        } else if (input.right) {
          this.curC = Math.min(8, this.curC + 1);
          this.moveCd = 0.14;
          this.audio.playSfx('click');
        } else if (input.up) {
          this.curR = Math.max(0, this.curR - 1);
          this.moveCd = 0.14;
          this.audio.playSfx('click');
        } else if (input.down) {
          this.curR = Math.min(8, this.curR + 1);
          this.moveCd = 0.14;
          this.audio.playSfx('click');
        }
      }

      if (input.pointerTap) {
        const bx = Math.floor((input.pointerTap.x - 68) / 20);
        const by = Math.floor((input.pointerTap.y - 16) / 18);
        if (bx >= 0 && bx < 9 && by >= 0 && by < 9) {
          this.curC = bx;
          this.curR = by;
          this.handleBoardConfirm();
          return;
        }
      }
      if (input.firePressed) this.handleBoardConfirm();
      return;
    }

    // 2) REAL-TIME ACTION ARENA COMBAT!
    if (this.phase === 'arena') {
      if (this.aFireCd > 0) this.aFireCd -= dt;
      if (this.dFireCd > 0) this.dFireCd -= dt;

      // Player controls Light piece (ax, ay)
      const spd = this.atkPiece.spd;
      if (input.left) this.ax -= spd * dt;
      if (input.right) this.ax += spd * dt;
      if (input.up) this.ay -= spd * dt;
      if (input.down) this.ay += spd * dt;
      this.ax = Math.max(20, Math.min(300, this.ax));
      this.ay = Math.max(28, Math.min(178, this.ay));

      if ((input.fire || input.pointerTap) && this.aFireCd <= 0) {
        this.aFireCd = 0.36;
        const ang = Math.atan2(this.dy - this.ay, this.dx - this.ax);
        this.bolts.push({
          x: this.ax,
          y: this.ay,
          vx: Math.cos(ang) * 195,
          vy: Math.sin(ang) * 195,
          fromLight: true,
          dmg: this.atkPiece.dmg,
        });
        this.audio.playSfx('rifle');
      }

      // Dark CPU piece maneuvers & fires!
      const angD = Math.atan2(this.ay - this.dy, this.ax - this.dx);
      const dist = Math.hypot(this.ax - this.dx, this.ay - this.dy);
      const dSpd = this.defPiece.spd * 0.78;
      if (dist > 65) {
        this.dx += Math.cos(angD) * dSpd * dt;
        this.dy += Math.sin(angD) * dSpd * dt;
      } else {
        this.dx += Math.cos(angD + 1.4) * dSpd * dt;
        this.dy += Math.sin(angD + 1.4) * dSpd * dt;
      }
      this.dx = Math.max(20, Math.min(300, this.dx));
      this.dy = Math.max(28, Math.min(178, this.dy));

      if (this.dFireCd <= 0) {
        this.dFireCd = 0.82;
        this.bolts.push({
          x: this.dx,
          y: this.dy,
          vx: Math.cos(angD) * 150,
          vy: Math.sin(angD) * 150,
          fromLight: false,
          dmg: this.defPiece.dmg,
        });
        this.audio.playSfx('ski');
      }

      // Update magical bolts
      for (let i = this.bolts.length - 1; i >= 0; i--) {
        const b = this.bolts[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < 10 || b.x > 310 || b.y < 18 || b.y > 190) {
          this.bolts.splice(i, 1);
          continue;
        }
        if (b.fromLight && Math.hypot(b.x - this.dx, b.y - this.dy) < 12) {
          this.dHp -= b.dmg;
          this.audio.playSfx('clayHit');
          this.bolts.splice(i, 1);
          if (this.dHp <= 0) {
            // Light wins the square!
            this.score += 650;
            this.atkPiece.r = this.defPiece.r;
            this.atkPiece.c = this.defPiece.c;
            this.pieces = this.pieces.filter((p) => p !== this.defPiece);
            this.audio.playSfx('cheer');
            this.phase = 'board';
            this.finishTurn();
            return;
          }
        } else if (!b.fromLight && Math.hypot(b.x - this.ax, b.y - this.ay) < 12) {
          this.aHp -= b.dmg;
          this.audio.playSfx('fail');
          this.bolts.splice(i, 1);
          if (this.aHp <= 0) {
            // Dark wins the square!
            this.pieces = this.pieces.filter((p) => p !== this.atkPiece);
            this.phase = 'board';
            this.finishTurn();
            return;
          }
        }
      }
    }
  }

  private handleBoardConfirm(): void {
    const occ = this.pieceAt(this.curR, this.curC);
    if (!this.picked) {
      if (occ && occ.side === 'light') {
        this.picked = occ;
        this.audio.playSfx('beep');
      }
      return;
    }

    if (occ === this.picked) {
      this.picked = null;
      this.audio.playSfx('click');
      return;
    }

    const dist = Math.max(Math.abs(this.curR - this.picked.r), Math.abs(this.curC - this.picked.c));
    if (dist > this.picked.range) {
      this.audio.playSfx('fail');
      return;
    }

    if (!occ) {
      this.picked.r = this.curR;
      this.picked.c = this.curC;
      this.score += 50;
      this.picked = null;
      this.audio.playSfx('polePlant');
      this.finishTurn();
    } else if (occ.side === 'dark') {
      const attacker = this.picked;
      this.picked = null;
      this.enterArena(attacker, occ);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#100c19';
    ctx.fillRect(0, 0, 320, 200);

    if (this.phase === 'arena') {
      // Real-Time Mystical Combat Arena!
      ctx.fillStyle = '#1d162e';
      ctx.fillRect(10, 20, 300, 162);
      ctx.strokeStyle = '#f3d16c';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 20, 300, 162);

      // Top Arena Health Bars
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 320, 18);
      this.font.draw(ctx, `${this.atkPiece.kind} HP:${this.aHp}`, 8, 5, '#edf171', 1, 'left');
      this.font.draw(ctx, 'VS', 160, 5, '#ffffff', 1, 'center');
      this.font.draw(ctx, `${this.defPiece.kind} HP:${this.dHp}`, 312, 5, '#d9b8ff', 1, 'right');

      // Fighters (C64 Archon Creature Sprites!)
      const arSlot = (p: Piece) => {
        if (p.side === 'light') {
          if (p.kind === 'WIZARD') return 0;
          if (p.kind === 'UNICORN') return 2;
          if (p.kind === 'PHOENIX' || p.kind === 'VALKYRIE') return 3;
          return 1;
        }
        if (p.kind === 'SORCERESS') return 4;
        if (p.kind === 'DRAGON' || p.kind === 'MANTICORE') return 5;
        if (p.kind === 'TROLL' || p.kind === 'BASILISK') return 7;
        return 6;
      };
      const atlas = this.assets.images.romArchonAtlas;
      ctx.drawImage(atlas, arSlot(this.atkPiece) * 16, 0, 16, 16, Math.round(this.ax - 11), Math.round(this.ay - 11), 22, 22);
      ctx.drawImage(atlas, arSlot(this.defPiece) * 16, 0, 16, 16, Math.round(this.dx - 11), Math.round(this.dy - 11), 22, 22);

      for (const b of this.bolts) {
        ctx.fillStyle = b.fromLight ? '#75cec8' : '#ff5555';
        ctx.fillRect(Math.round(b.x - 3), Math.round(b.y - 3), 6, 6);
      }

      this.font.draw(ctx, 'BEWEGEN + FIRE = MAGIE-ANGRIFF!', 160, 188, '#f3d16c', 1, 'center');
      return;
    }

    // 9x9 Archon Board (x=68..248, y=16..178)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 14);
    this.font.draw(ctx, `ARCHON  SCORE:${this.score}`, 6, 3, '#f3d16c', 1, 'left');
    this.font.draw(ctx, this.picked ? `MOVE ${this.picked.kind}` : 'PICK LIGHT PIECE', 314, 3, '#d9b8ff', 1, 'right');

    const atlas = this.assets.images.romArchonAtlas;
    const arSlot = (p: Piece) => {
      if (p.side === 'light') {
        if (p.kind === 'WIZARD') return 0;
        if (p.kind === 'UNICORN') return 2;
        if (p.kind === 'PHOENIX' || p.kind === 'VALKYRIE') return 3;
        return 1;
      }
      if (p.kind === 'SORCERESS') return 4;
      if (p.kind === 'DRAGON' || p.kind === 'MANTICORE') return 5;
      if (p.kind === 'TROLL' || p.kind === 'BASILISK') return 7;
      return 6;
    };

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const x = 68 + c * 20;
        const y = 16 + r * 18;
        const isPP = this.POWER_POINTS.some(([pr, pc]) => pr === r && pc === c);
        const isLight = (r + c + Math.floor(this.lumPhase)) % 2 === 0;
        ctx.fillStyle = isPP ? '#3e8c45' : isLight ? '#9e9ab0' : '#262378';
        ctx.fillRect(x, y, 19, 17);

        if (this.picked && Math.max(Math.abs(r - this.picked.r), Math.abs(c - this.picked.c)) <= this.picked.range) {
          ctx.fillStyle = 'rgba(237, 241, 113, 0.28)';
          ctx.fillRect(x, y, 19, 17);
        }

        const p = this.pieceAt(r, c);
        if (p) {
          ctx.drawImage(atlas, arSlot(p) * 16, 0, 16, 16, x + 2, y + 1, 15, 15);
        }

        if (r === this.curR && c === this.curC) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, 19, 17);
        }
      }
    }

    this.font.draw(ctx, 'EROBERE 5 GRUENE POWER-POINTS ODER BESIEGE DARK!', 160, 186, '#d9b8ff', 1, 'center');

    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(18, 34, 284, 128);
      ctx.strokeStyle = '#f3d16c';
      ctx.lineWidth = 2;
      ctx.strokeRect(19, 35, 282, 126);
      this.font.draw(ctx, 'ARCHON (1983 EA)', 160, 44, '#f3d16c', 1, 'center');
      this.font.draw(ctx, 'THE LIGHT AND THE DARK', 160, 60, '#d9b8ff', 1, 'center');
      this.font.draw(ctx, '1) WAEHLE GELBE LIGHT-FIGUR', 160, 82, '#ffffff', 1, 'center');
      this.font.draw(ctx, '2) ZIEHE AUF FELD / GEGNER', 160, 96, '#ffffff', 1, 'center');
      this.font.draw(ctx, '3) KAEMPFE LIVE IN DER ARENA!', 160, 110, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = START', 160, 138, '#f3d16c', 1, 'center');
    } else if (this.phase === 'gameover') {
      ctx.fillStyle = 'rgba(0,0,0,0.88)';
      ctx.fillRect(42, 62, 236, 74);
      ctx.strokeStyle = '#f3d16c';
      ctx.strokeRect(43, 63, 234, 72);
      this.font.draw(ctx, this.winner === 'light' ? 'LIGHT PREVAILS!' : 'DARKNESS WINS!', 160, 78, '#edf171', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score}`, 160, 98, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 118, '#d9b8ff', 1, 'center');
    }
  }
}
