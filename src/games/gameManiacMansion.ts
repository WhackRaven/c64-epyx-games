import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

type RoomId = 'porch' | 'foyer' | 'kitchen' | 'library' | 'lab';
type VerbId = 'GEHE' | 'NIMM' | 'BENUTZE' | 'OEFFNE' | 'SCHAU';

interface Hotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * MANIAC MANSION (1987 Lucasfilm Games / Rushware — German C64 SCUMM Edition).
 * Authentic C64 SCUMM Verb + Inventory + Crosshair/Tap Adventure across 5 iconic
 * Edison Mansion rooms: Vorgarten, Foyer, Kueche, Bibliothek (Purple Tentacle!),
 * and Dr. Fred's Geheimlabor to rescue Sandy and stop the Meteor!
 */
export class GameManiacMansion implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private room: RoomId = 'porch';
  private verb: VerbId = 'GEHE';
  private activeItem: string | null = null;
  private inventory: string[] = [];
  private flags = new Set<string>();
  private score = 0;
  private statusLine = 'RETTE SANDY AUS DR. FREDS VILLA!';
  private curX = 160;
  private curY = 82;
  private daveX = 68;
  private targetX = 68;
  private time = 0;
  private won = false;
  private winTimer = 0;

  private readonly verbs: VerbId[] = ['GEHE', 'NIMM', 'BENUTZE', 'OEFFNE', 'SCHAU'];

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.room = 'porch';
    this.verb = 'GEHE';
    this.activeItem = null;
    this.inventory = ['TASCHENLAMPE'];
    this.flags.clear();
    this.score = 0;
    this.statusLine = 'DAVE: SANDY IST IN DER VILLA!';
    this.curX = 160;
    this.curY = 86;
    this.daveX = 68;
    this.targetX = 68;
    this.time = 0;
    this.won = false;
    this.winTimer = 0;
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private getHotspots(): Hotspot[] {
    if (this.room === 'porch') {
      return [
        { id: 'mat', label: 'FUSSMATTE', x: 126, y: 102, w: 48, h: 16 },
        { id: 'front_door', label: 'HAUSTUER', x: 184, y: 46, w: 38, h: 66 },
        { id: 'bush', label: 'BUSCH', x: 34, y: 74, w: 46, h: 40 },
      ];
    }
    if (this.room === 'foyer') {
      return [
        { id: 'to_porch', label: 'VORGARTEN', x: 10, y: 48, w: 28, h: 66 },
        { id: 'clock', label: 'STANDUHR', x: 84, y: 40, w: 34, h: 72 },
        { id: 'to_kitchen', label: 'KUECHE', x: 158, y: 48, w: 40, h: 64 },
        { id: 'to_library', label: 'BIBLIOTHEK', x: 244, y: 42, w: 44, h: 70 },
      ];
    }
    if (this.room === 'kitchen') {
      return [
        { id: 'to_foyer', label: 'FOYER', x: 10, y: 48, w: 30, h: 66 },
        { id: 'fridge', label: 'KUEHLSCHRANK', x: 96, y: 40, w: 44, h: 72 },
        { id: 'radio', label: 'KASSETTE', x: 184, y: 72, w: 38, h: 24 },
        { id: 'microwave', label: 'MIKROWELLE', x: 246, y: 58, w: 46, h: 32 },
      ];
    }
    if (this.room === 'library') {
      return [
        { id: 'to_foyer', label: 'FOYER', x: 10, y: 48, w: 30, h: 66 },
        { id: 'tentacle', label: 'PURPUR-TENTAKEL', x: 120, y: 56, w: 44, h: 58 },
        { id: 'bookshelf', label: 'BUECHERREGAL', x: 214, y: 34, w: 54, h: 78 },
        ...(this.flags.has('lab_open') ? [{ id: 'to_lab', label: 'GEHEIMLABOR', x: 274, y: 46, w: 36, h: 66 }] : []),
      ];
    }
    // lab
    return [
      { id: 'to_library', label: 'BIBLIOTHEK', x: 10, y: 48, w: 28, h: 66 },
      { id: 'meteor', label: 'METEOR-STRAHLER', x: 112, y: 38, w: 66, h: 68 },
      { id: 'sandy', label: 'SANDY', x: 228, y: 54, w: 42, h: 58 },
    ];
  }

  private addScore(pts: number, msg: string): void {
    this.score += pts;
    this.statusLine = msg;
    this.audio.playSfx('beep');
  }

  private handleClickAt(x: number, y: number): void {
    // 1) Verb bar (y = 138..162)
    if (y >= 138 && y <= 162) {
      const idx = Math.floor((x - 8) / 61);
      if (idx >= 0 && idx < this.verbs.length) {
        this.verb = this.verbs[idx];
        this.activeItem = null;
        this.audio.playSfx('click');
      }
      return;
    }

    // 2) Inventory bar (y = 165..195)
    if (y >= 165) {
      const col = x < 160 ? 0 : 1;
      const row = y < 180 ? 0 : 1;
      const idx = row * 2 + col;
      if (idx < this.inventory.length) {
        this.activeItem = this.inventory[idx];
        this.verb = 'BENUTZE';
        this.audio.playSfx('click');
      }
      return;
    }

    // 3) Room viewport (y = 18..122)
    if (y >= 18 && y <= 124) {
      this.targetX = Math.max(24, Math.min(296, x));
      const hit = this.getHotspots().find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
      if (!hit) {
        this.statusLine = 'DAVE GEHT DORTHIN.';
        return;
      }
      this.interact(hit);
    }
  }

  private interact(h: Hotspot): void {
    // Movement transitions
    if (h.id === 'to_porch') {
      this.room = 'porch';
      this.daveX = 210;
      this.targetX = 190;
      this.statusLine = 'ZURUECK IM VORGARTEN.';
      return;
    }
    if (h.id === 'to_foyer') {
      this.room = 'foyer';
      this.daveX = 140;
      this.targetX = 140;
      this.statusLine = 'EDISONS EINGANGSHALLE.';
      return;
    }
    if (h.id === 'to_kitchen') {
      this.room = 'kitchen';
      this.daveX = 50;
      this.targetX = 64;
      this.statusLine = 'DIE GRUSELIGE KUECHE!';
      return;
    }
    if (h.id === 'to_library') {
      this.room = 'library';
      this.daveX = 50;
      this.targetX = 64;
      this.statusLine = 'DIE ALTE BIBLIOTHEK.';
      return;
    }
    if (h.id === 'to_lab') {
      this.room = 'lab';
      this.daveX = 48;
      this.targetX = 64;
      this.statusLine = 'DR. FREDS GEHEIMLABOR!';
      return;
    }

    // Porch puzzles
    if (h.id === 'mat') {
      if (!this.flags.has('got_key')) {
        this.flags.add('got_key');
        this.inventory.push('HAUSSCHLUESSEL');
        this.addScore(250, 'GEFUNDEN: HAUSSCHLUESSEL!');
      } else {
        this.statusLine = 'UNTER DER MATTE IST NICHTS MEHR.';
      }
      return;
    }
    if (h.id === 'front_door') {
      if (this.flags.has('door_open')) {
        this.room = 'foyer';
        this.daveX = 48;
        this.targetX = 68;
        this.statusLine = 'DRINNEN IN DER VILLA!';
      } else if (this.activeItem === 'HAUSSCHLUESSEL' || (this.verb === 'OEFFNE' && this.inventory.includes('HAUSSCHLUESSEL'))) {
        this.flags.add('door_open');
        this.activeItem = null;
        this.addScore(300, 'KLACK! HAUSTUER OFFEN!');
      } else {
        this.statusLine = 'VERSCHLOSSEN! SUCH DEN SCHLUESSEL.';
      }
      return;
    }
    if (h.id === 'bush') {
      this.statusLine = 'EIN DUNKLER BUSCH. HIER IST NICHTS.';
      return;
    }

    // Foyer puzzles
    if (h.id === 'clock') {
      if (!this.flags.has('got_code')) {
        this.flags.add('got_code');
        this.inventory.push('LABOR-CODE');
        this.addScore(250, 'NOTIZ IN UHR: LABOR-CODE 1987!');
      } else {
        this.statusLine = 'DIE STANDUHR TICKT UNHEIMLICH.';
      }
      return;
    }

    // Kitchen puzzles
    if (h.id === 'fridge') {
      if (!this.flags.has('got_drink')) {
        this.flags.add('got_drink');
        this.inventory.push('FRUCHTPUNSCH');
        this.addScore(250, 'GENOMMEN: FRUCHTPUNSCH!');
      } else {
        this.statusLine = 'NUR GRUNER SCHLEIM IM KUEHLSCHRANK.';
      }
      return;
    }
    if (h.id === 'radio') {
      if (!this.flags.has('got_tape')) {
        this.flags.add('got_tape');
        this.inventory.push('TENTAKEL-TAPE');
        this.addScore(200, 'GENOMMEN: GRUENES TENTAKEL-TAPE!');
      } else {
        this.statusLine = 'DAS RADIO BRUMMT LEISE.';
      }
      return;
    }
    if (h.id === 'microwave') {
      this.statusLine = 'BESSER KEINEN HAMSTER REINTUN!';
      return;
    }

    // Library puzzles
    if (h.id === 'tentacle') {
      if (this.flags.has('tentacle_happy')) {
        this.statusLine = 'PURPUR-TENTAKEL SCHLURFT PUNSCH!';
      } else if (
        this.activeItem === 'FRUCHTPUNSCH' ||
        this.activeItem === 'TENTAKEL-TAPE' ||
        (this.verb === 'BENUTZE' && (this.inventory.includes('FRUCHTPUNSCH') || this.inventory.includes('TENTAKEL-TAPE')))
      ) {
        this.flags.add('tentacle_happy');
        this.activeItem = null;
        this.addScore(400, 'TENTAKEL MAG DEN PUNSCH! WEG FREI!');
      } else {
        this.statusLine = 'TENTAKEL: ICH HAB DURST! HAU AB!';
      }
      return;
    }
    if (h.id === 'bookshelf') {
      if (!this.flags.has('tentacle_happy')) {
        this.statusLine = 'PURPUR-TENTAKEL VERSPERRT DEN WEG!';
      } else if (!this.flags.has('lab_open')) {
        this.flags.add('lab_open');
        this.addScore(400, 'GEHEIMHEBEL! LABORTUER OEFFNET!');
      } else {
        this.statusLine = 'DER GEHEIMGANG IST OFFEN!';
      }
      return;
    }

    // Lab Finale
    if (h.id === 'meteor') {
      if (this.flags.has('meteor_off')) {
        this.statusLine = 'DER METEOR IST ABGESCHALTET!';
      } else if (this.activeItem === 'LABOR-CODE' || this.inventory.includes('LABOR-CODE')) {
        this.flags.add('meteor_off');
        this.activeItem = null;
        this.addScore(600, 'CODE 1987! METEOR DEAKTIVIERT!');
      } else {
        this.statusLine = 'BRAUCHT CODE! SCHAU IN DIE STANDUHR!';
      }
      return;
    }
    if (h.id === 'sandy') {
      if (!this.flags.has('meteor_off')) {
        this.statusLine = 'SCHALTE ERST DEN METEOR-STRAHLER AB!';
      } else {
        this.score += 1000;
        this.won = true;
        this.winTimer = 0;
        this.statusLine = 'SANDY GERETTET! VILLA BEFREIT!';
        this.audio.playSfx('cheer');
      }
    }
  }

  public update(dt: number, input: InputState): void {
    this.time += dt;
    if (input.backPressed) {
      this.cfg.onExit();
      return;
    }

    if (this.won) {
      this.winTimer += dt;
      if (this.winTimer > 0.7 && (input.firePressed || input.pointerTap)) {
        this.cfg.onFinish({
          score: this.score,
          displayText: `${this.score} PTS`,
        });
      }
      return;
    }

    // Move Dave smoothly
    const dx = this.targetX - this.daveX;
    if (Math.abs(dx) > 2) this.daveX += Math.sign(dx) * Math.min(Math.abs(dx), 78 * dt);

    // Joystick / D-Pad crosshair control
    const spd = 115;
    if (input.left) this.curX = Math.max(6, this.curX - spd * dt);
    if (input.right) this.curX = Math.min(314, this.curX + spd * dt);
    if (input.up) this.curY = Math.max(20, this.curY - spd * dt);
    if (input.down) this.curY = Math.min(194, this.curY + spd * dt);

    if (input.pointerTap) {
      this.curX = input.pointerTap.x;
      this.curY = input.pointerTap.y;
      this.handleClickAt(this.curX, this.curY);
    } else if (input.firePressed) {
      this.handleClickAt(this.curX, this.curY);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#090612';
    ctx.fillRect(0, 0, 320, 200);

    // Top bar
    ctx.fillStyle = '#1b0f30';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, 'MANIAC MANSION', 6, 4, '#a8ff47', 1, 'left');
    this.font.draw(ctx, this.room.toUpperCase(), 168, 4, '#d966ff', 1, 'center');
    this.font.draw(ctx, `PTS:${this.score}`, 314, 4, '#edf171', 1, 'right');

    // Room art (y = 16..122)
    this.drawRoom(ctx);

    // Hotspots subtle outline + Dave sprite
    const hotspots = this.getHotspots();
    const hovered = hotspots.find(
      (h) => this.curX >= h.x && this.curX <= h.x + h.w && this.curY >= h.y && this.curY <= h.y + h.h
    );

    // Dave Miller pixel sprite from SCUMM atlas
    const scAtlas = this.assets.images.romScummAtlas;
    ctx.drawImage(scAtlas, 0, 0, 16, 16, Math.round(this.daveX - 14), 72, 28, 38);

    // SCUMM Status + Sentence Line (y = 123..137)
    ctx.fillStyle = '#140b24';
    ctx.fillRect(0, 122, 320, 16);
    const sentence = hovered
      ? `${this.verb} ${this.activeItem ? this.activeItem + ' MIT ' : ''}${hovered.label}`
      : this.statusLine;
    this.font.draw(ctx, sentence.slice(0, 38), 160, 126, '#a8ff47', 1, 'center');

    // SCUMM Verb Grid (y = 139..162)
    for (let i = 0; i < this.verbs.length; i++) {
      const vx = 8 + i * 61;
      const act = this.verb === this.verbs[i];
      ctx.fillStyle = act ? '#59337d' : '#1f1238';
      ctx.fillRect(vx, 140, 58, 20);
      this.font.draw(ctx, this.verbs[i], vx + 29, 146, act ? '#edf171' : '#d966ff', 1, 'center');
    }

    // Inventory (y = 164..198)
    ctx.fillStyle = '#110a1f';
    ctx.fillRect(6, 164, 308, 34);
    for (let i = 0; i < Math.min(4, this.inventory.length); i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ix = 12 + col * 154;
      const iy = 168 + row * 14;
      const sel = this.activeItem === this.inventory[i];
      this.font.draw(ctx, (sel ? '> ' : '  ') + this.inventory[i], ix, iy, sel ? '#edf171' : '#75cec8', 1, 'left');
    }

    // Crosshair Cursor
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(this.curX - 5, this.curY);
    ctx.lineTo(this.curX + 5, this.curY);
    ctx.moveTo(this.curX, this.curY - 5);
    ctx.lineTo(this.curX, this.curY + 5);
    ctx.stroke();

    if (this.won) {
      ctx.fillStyle = 'rgba(12,8,20,0.9)';
      ctx.fillRect(36, 48, 248, 72);
      ctx.strokeStyle = '#a8ff47';
      ctx.strokeRect(36, 48, 248, 72);
      this.font.draw(ctx, 'MISSION ERFUELLT!', 160, 58, '#a8ff47', 1, 'center');
      this.font.draw(ctx, 'SANDY & DAVE SIND FREI!', 160, 76, '#edf171', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score} PTS`, 160, 92, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 108, '#d966ff', 1, 'center');
    }
  }

  private drawRoom(ctx: CanvasRenderingContext2D): void {
    const scAtlas = this.assets.images.romScummAtlas;
    if (this.room === 'porch') {
      ctx.fillStyle = '#16133a';
      ctx.fillRect(0, 16, 320, 106);
      // Full moon + Mansion facade
      ctx.fillStyle = '#edf171';
      ctx.fillRect(268, 24, 18, 18);
      ctx.fillStyle = '#3b2c5c';
      ctx.fillRect(108, 24, 148, 86);
      ctx.fillStyle = '#204d2b';
      ctx.fillRect(0, 102, 320, 20);
      // Bush, Doormat, Door
      ctx.fillStyle = '#2e7d32';
      ctx.fillRect(34, 78, 46, 34);
      ctx.fillStyle = '#8e5029';
      ctx.fillRect(126, 104, 48, 12);
      ctx.fillStyle = this.flags.has('door_open') ? '#090612' : '#5c3317';
      ctx.fillRect(184, 46, 38, 64);
      this.font.draw(ctx, 'MATTE', 150, 107, '#edf171', 1, 'center');
      this.font.draw(ctx, 'TUER', 203, 74, '#ffffff', 1, 'center');
    } else if (this.room === 'foyer') {
      ctx.fillStyle = '#2b1d45';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#523426';
      ctx.fillRect(0, 102, 320, 20);
      ctx.fillStyle = '#703d1f';
      ctx.fillRect(86, 40, 30, 70);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(94, 48, 14, 14);
      ctx.fillStyle = '#3f264f';
      ctx.fillRect(158, 48, 40, 62);
      ctx.fillRect(244, 42, 44, 68);
      this.font.draw(ctx, 'UHR', 101, 76, '#edf171', 1, 'center');
      this.font.draw(ctx, 'KUECHE', 178, 76, '#a8ff47', 1, 'center');
      this.font.draw(ctx, 'BIBLIO', 266, 76, '#75cec8', 1, 'center');
    } else if (this.room === 'kitchen') {
      ctx.fillStyle = '#1e3338';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#4a4a5e';
      ctx.fillRect(0, 102, 320, 20);
      ctx.fillStyle = '#d9e6e8';
      ctx.fillRect(96, 40, 44, 70);
      ctx.fillStyle = '#333344';
      ctx.fillRect(184, 72, 38, 22);
      ctx.fillStyle = '#b2b2b2';
      ctx.fillRect(246, 58, 46, 30);
      ctx.fillStyle = '#a8ff47';
      ctx.fillRect(252, 64, 24, 16);
      this.font.draw(ctx, 'KUEHL', 118, 70, '#141414', 1, 'center');
      this.font.draw(ctx, 'TAPE', 203, 79, '#edf171', 1, 'center');
    } else if (this.room === 'library') {
      ctx.fillStyle = '#24142b';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#4d2b1d';
      ctx.fillRect(0, 102, 320, 20);
      // Purple Tentacle sprite!
      ctx.drawImage(scAtlas, 16, 0, 16, 16, 122, 64, 38, 46);
      // Bookshelf
      ctx.fillStyle = '#7c4523';
      ctx.fillRect(214, 34, 54, 76);
      ctx.fillStyle = '#e63946';
      ctx.fillRect(220, 42, 42, 8);
      ctx.fillStyle = '#4cc9f0';
      ctx.fillRect(220, 58, 42, 8);
      if (this.flags.has('lab_open')) {
        ctx.fillStyle = '#a8ff47';
        ctx.fillRect(274, 46, 36, 64);
        this.font.draw(ctx, 'LABOR', 292, 74, '#090612', 1, 'center');
      }
    } else {
      // Secret Lab
      ctx.fillStyle = '#0e1f26';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#2a333b';
      ctx.fillRect(0, 102, 320, 20);
      // Meteor Ray Machine + Purple Meteor sprite
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(112, 38, 66, 66);
      const pulse = Math.round(Math.sin(this.time * 8) * 3);
      ctx.drawImage(scAtlas, 80, 0, 16, 16, 126, 46 + pulse, 38, 38);
      if (this.flags.has('meteor_off')) {
        ctx.strokeStyle = '#56ac4d';
        ctx.strokeRect(124, 44, 42, 42);
      }
      this.font.draw(ctx, 'METEOR', 145, 92, '#edf171', 1, 'center');
      // Sandy sprite!
      ctx.drawImage(scAtlas, 32, 0, 16, 16, 232, 56, 28, 38);
      this.font.draw(ctx, 'SANDY', 246, 98, '#ffffff', 1, 'center');
    }
  }
}
