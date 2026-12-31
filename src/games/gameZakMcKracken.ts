import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { InputState, LibraryGameConfig, LibraryGameScene } from '../types';

type LocId = 'sf' | 'map' | 'london' | 'cairo' | 'mars';
type VerbId = 'GEHE' | 'NIMM' | 'BENUTZE' | 'FLIEGE' | 'SCHAU';

interface Spot {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * ZAK MCKRACKEN AND THE ALIEN MINDBENDERS (1988 Lucasfilm Games — C64 SCUMM Edition).
 * Globe-trotting adventure across San Francisco, London (Stonehenge), Cairo (Sphinx),
 * and the Face on Mars! Collect the CashCard, Blue Crystal, Ankh Key, and Space Helmet
 * to shut down the Caponian Alien Mindbender machine!
 */
export class GameZakMcKracken implements LibraryGameScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private cfg!: LibraryGameConfig;

  private loc: LocId = 'sf';
  private verb: VerbId = 'GEHE';
  private activeItem: string | null = null;
  private inventory: string[] = [];
  private flags = new Set<string>();
  private score = 0;
  private statusLine = 'ZAK: STOPPE DIE ALIEN-MINDBENDER!';
  private curX = 160;
  private curY = 82;
  private zakX = 68;
  private targetX = 68;
  private time = 0;
  private won = false;
  private winTimer = 0;

  private readonly verbs: VerbId[] = ['GEHE', 'NIMM', 'BENUTZE', 'FLIEGE', 'SCHAU'];

  constructor(assets: GameAssets, font: BitmapFont, audio: SidAudioEngine) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
  }

  public configure(cfg: LibraryGameConfig): void {
    this.cfg = cfg;
  }

  public enter(): void {
    this.loc = 'sf';
    this.verb = 'GEHE';
    this.activeItem = null;
    this.inventory = ['NOSE-GLASSES'];
    this.flags.clear();
    this.score = 0;
    this.statusLine = 'ZAKS ZIMMER IN SAN FRANCISCO.';
    this.curX = 160;
    this.curY = 84;
    this.zakX = 72;
    this.targetX = 72;
    this.time = 0;
    this.won = false;
    this.winTimer = 0;
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  private getSpots(): Spot[] {
    if (this.loc === 'sf') {
      return [
        { id: 'couch', label: 'SOFA (CASHCARD)', x: 54, y: 74, w: 68, h: 36 },
        { id: 'sushi', label: 'SUSHI GOLDFISCH', x: 152, y: 58, w: 46, h: 36 },
        { id: 'airport', label: 'FLUGHAFEN-KARTE', x: 236, y: 40, w: 66, h: 70 },
      ];
    }
    if (this.loc === 'map') {
      return [
        { id: 'fly_sf', label: 'SAN FRANCISCO', x: 26, y: 56, w: 72, h: 24 },
        { id: 'fly_london', label: 'LONDON STONEHENGE', x: 120, y: 34, w: 84, h: 24 },
        { id: 'fly_cairo', label: 'KAIRO SPHINX', x: 136, y: 82, w: 76, h: 24 },
        { id: 'fly_mars', label: 'MARS PYRAMIDE', x: 224, y: 50, w: 78, h: 28 },
      ];
    }
    if (this.loc === 'london') {
      return [
        { id: 'to_map', label: 'WELTKARTE', x: 10, y: 46, w: 34, h: 66 },
        { id: 'altar', label: 'BLAUER KRISTALL', x: 128, y: 64, w: 64, h: 44 },
        { id: 'helmet', label: 'RAUMHELM', x: 232, y: 68, w: 54, h: 40 },
      ];
    }
    if (this.loc === 'cairo') {
      return [
        { id: 'to_map', label: 'WELTKARTE', x: 10, y: 46, w: 34, h: 66 },
        { id: 'sphinx', label: 'SPHINX-RAETSEL', x: 120, y: 38, w: 92, h: 72 },
        { id: 'ankh', label: 'ANKH-SCHLUESSEL', x: 236, y: 72, w: 56, h: 36 },
      ];
    }
    // mars
    return [
      { id: 'to_map', label: 'WELTKARTE', x: 10, y: 46, w: 34, h: 66 },
      { id: 'monolith', label: 'SKOLARIAN-KONSOLE', x: 112, y: 40, w: 78, h: 68 },
      { id: 'beam', label: 'MINDBENDER-STRAHL', x: 218, y: 34, w: 76, h: 76 },
    ];
  }

  private gain(pts: number, msg: string): void {
    this.score += pts;
    this.statusLine = msg;
    this.audio.playSfx('beep');
  }

  private handleTap(x: number, y: number): void {
    if (y >= 138 && y <= 162) {
      const idx = Math.floor((x - 8) / 61);
      if (idx >= 0 && idx < this.verbs.length) {
        this.verb = this.verbs[idx];
        this.activeItem = null;
        if (this.verb === 'FLIEGE') {
          this.loc = 'map';
          this.statusLine = 'WAEHLE EIN REISEZIEL!';
        }
        this.audio.playSfx('click');
      }
      return;
    }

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

    if (y >= 18 && y <= 124) {
      this.targetX = Math.max(24, Math.min(296, x));
      const spot = this.getSpots().find((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);
      if (!spot) {
        this.statusLine = 'ZAK SCHAUT SICH UM.';
        return;
      }
      this.interact(spot);
    }
  }

  private interact(s: Spot): void {
    if (s.id === 'airport' || s.id === 'to_map') {
      if (!this.flags.has('got_cash') && this.loc === 'sf') {
        this.statusLine = 'HOL ERST DIE CASHCARD VOM SOFA!';
        return;
      }
      this.loc = 'map';
      this.statusLine = 'FLUGKARTE: WOHIN SOLL ZAK FLIEGEN?';
      this.audio.playSfx('beep');
      return;
    }

    if (s.id === 'fly_sf') {
      this.loc = 'sf';
      this.statusLine = 'SAN FRANCISCO - ZAKS APARTMENT.';
      return;
    }
    if (s.id === 'fly_london') {
      this.loc = 'london';
      this.statusLine = 'LONDON - MYSTISCHES STONEHENGE!';
      return;
    }
    if (s.id === 'fly_cairo') {
      this.loc = 'cairo';
      this.statusLine = 'KAIRO - DIE GROSSE SPHINX!';
      return;
    }
    if (s.id === 'fly_mars') {
      if (!this.inventory.includes('RAUMHELM')) {
        this.statusLine = 'OHNE RAUMHELM AUS LONDON KEIN MARS!';
        return;
      }
      this.loc = 'mars';
      this.statusLine = 'MARS - DIE ALIEN-PYRAMIDE!';
      return;
    }

    // San Francisco
    if (s.id === 'couch') {
      if (!this.flags.has('got_cash')) {
        this.flags.add('got_cash');
        this.inventory.push('CASHCARD');
        this.gain(250, 'CASHCARD GEFUNDEN! AB ZUM FLUGHAFEN!');
      } else {
        this.statusLine = 'DAS SOFA IST LEER.';
      }
      return;
    }
    if (s.id === 'sushi') {
      this.statusLine = 'SUSHI BLUBBERT FROEHLICH IM GLAS.';
      return;
    }

    // London
    if (s.id === 'altar') {
      if (!this.flags.has('got_crystal')) {
        this.flags.add('got_crystal');
        this.inventory.push('BLAU-KRISTALL');
        this.gain(350, 'GENOMMEN: BLAUER SKOLARIAN-KRISTALL!');
      } else {
        this.statusLine = 'DER STONEHENGE-ALTAR LEUCHTET.';
      }
      return;
    }
    if (s.id === 'helmet') {
      if (!this.flags.has('got_helmet')) {
        this.flags.add('got_helmet');
        this.inventory.push('RAUMHELM');
        this.gain(300, 'RAUMHELM EINGEPACKT! MARS BEREIT!');
      } else {
        this.statusLine = 'DU HAST DEN RAUMHELM SCHON!';
      }
      return;
    }

    // Cairo
    if (s.id === 'sphinx') {
      if (this.inventory.includes('BLAU-KRISTALL')) {
        this.flags.add('sphinx_open');
        this.gain(350, 'KRISTALL AKTIVIERT SPHINX-KAMMER!');
      } else {
        this.statusLine = 'BRAUCHT DEN BLAUEN KRISTALL AUS LONDON!';
      }
      return;
    }
    if (s.id === 'ankh') {
      if (!this.flags.has('sphinx_open')) {
        this.statusLine = 'LOESE ERST DAS SPHINX-RAETSEL!';
      } else if (!this.flags.has('got_ankh')) {
        this.flags.add('got_ankh');
        this.inventory.push('ANKH-KEY');
        this.gain(400, 'ANKH-SCHLUESSEL! JETZT AB ZUM MARS!');
      } else {
        this.statusLine = 'ANKH IST IM INVENTAR!';
      }
      return;
    }

    // Mars Finale
    if (s.id === 'monolith') {
      if (this.inventory.includes('ANKH-KEY') && this.inventory.includes('BLAU-KRISTALL')) {
        this.flags.add('console_ready');
        this.gain(500, 'SKOLARIAN-KONSOLE AKTIVIERT!');
      } else {
        this.statusLine = 'BRAUCHT KRISTALL + ANKH-KEY!';
      }
      return;
    }
    if (s.id === 'beam') {
      if (!this.flags.has('console_ready')) {
        this.statusLine = 'AKTIVIERE ERST DIE SKOLARIAN-KONSOLE!';
      } else {
        this.score += 1000;
        this.won = true;
        this.winTimer = 0;
        this.statusLine = 'MINDBENDER ZERSTOERT! ERDE GERETTET!';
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

    const dx = this.targetX - this.zakX;
    if (Math.abs(dx) > 2) this.zakX += Math.sign(dx) * Math.min(Math.abs(dx), 80 * dt);

    const spd = 115;
    if (input.left) this.curX = Math.max(6, this.curX - spd * dt);
    if (input.right) this.curX = Math.min(314, this.curX + spd * dt);
    if (input.up) this.curY = Math.max(20, this.curY - spd * dt);
    if (input.down) this.curY = Math.min(194, this.curY + spd * dt);

    if (input.pointerTap) {
      this.curX = input.pointerTap.x;
      this.curY = input.pointerTap.y;
      this.handleTap(this.curX, this.curY);
    } else if (input.firePressed) {
      this.handleTap(this.curX, this.curY);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#07131a';
    ctx.fillRect(0, 0, 320, 200);

    // Top bar
    ctx.fillStyle = '#112e36';
    ctx.fillRect(0, 0, 320, 16);
    this.font.draw(ctx, 'ZAK MCKRACKEN', 6, 4, '#3cf2d9', 1, 'left');
    this.font.draw(ctx, this.loc.toUpperCase(), 170, 4, '#ff9642', 1, 'center');
    this.font.draw(ctx, `PTS:${this.score}`, 314, 4, '#edf171', 1, 'right');

    // Scene art
    this.drawScene(ctx);

    // Zak sprite (except on World Map) from SCUMM atlas
    const scAtlas = this.assets.images.romScummAtlas;
    if (this.loc !== 'map') {
      ctx.drawImage(scAtlas, 48, 0, 16, 16, Math.round(this.zakX - 14), 72, 28, 38);
      if (this.loc === 'mars') {
        ctx.strokeStyle = '#3cf2d9';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.round(this.zakX - 8), 70, 16, 15);
      }
    }

    const spots = this.getSpots();
    const hovered = spots.find(
      (s) => this.curX >= s.x && this.curX <= s.x + s.w && this.curY >= s.y && this.curY <= s.y + s.h
    );

    // Sentence bar
    ctx.fillStyle = '#0b2029';
    ctx.fillRect(0, 122, 320, 16);
    const sentence = hovered
      ? `${this.verb} ${this.activeItem ? this.activeItem + ' -> ' : ''}${hovered.label}`
      : this.statusLine;
    this.font.draw(ctx, sentence.slice(0, 38), 160, 126, '#3cf2d9', 1, 'center');

    // Verb bar
    for (let i = 0; i < this.verbs.length; i++) {
      const vx = 8 + i * 61;
      const act = this.verb === this.verbs[i];
      ctx.fillStyle = act ? '#225966' : '#0f2833';
      ctx.fillRect(vx, 140, 58, 20);
      this.font.draw(ctx, this.verbs[i], vx + 29, 146, act ? '#edf171' : '#3cf2d9', 1, 'center');
    }

    // Inventory (shows last 4 collected items)
    const shown = this.inventory.slice(-4);
    ctx.fillStyle = '#091821';
    ctx.fillRect(6, 164, 308, 34);
    for (let i = 0; i < shown.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ix = 12 + col * 154;
      const iy = 168 + row * 14;
      const sel = this.activeItem === shown[i];
      this.font.draw(ctx, (sel ? '> ' : '  ') + shown[i], ix, iy, sel ? '#edf171' : '#ff9642', 1, 'left');
    }

    // Crosshair
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(this.curX - 5, this.curY);
    ctx.lineTo(this.curX + 5, this.curY);
    ctx.moveTo(this.curX, this.curY - 5);
    ctx.lineTo(this.curX, this.curY + 5);
    ctx.stroke();

    if (this.won) {
      ctx.fillStyle = 'rgba(7,19,26,0.92)';
      ctx.fillRect(36, 48, 248, 72);
      ctx.strokeStyle = '#3cf2d9';
      ctx.strokeRect(36, 48, 248, 72);
      this.font.draw(ctx, 'ERDE GERETTET!', 160, 58, '#3cf2d9', 1, 'center');
      this.font.draw(ctx, 'HEADLINE IM INQUISITOR!', 160, 76, '#edf171', 1, 'center');
      this.font.draw(ctx, `SCORE: ${this.score} PTS`, 160, 92, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE / KLICK = WEITER', 160, 108, '#ff9642', 1, 'center');
    }
  }

  private drawScene(ctx: CanvasRenderingContext2D): void {
    const scAtlas = this.assets.images.romScummAtlas;
    if (this.loc === 'sf') {
      ctx.fillStyle = '#1b3545';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#5c4028';
      ctx.fillRect(0, 102, 320, 20);
      ctx.fillStyle = '#c44536';
      ctx.fillRect(54, 78, 68, 30);
      this.font.draw(ctx, 'SOFA', 88, 89, '#edf171', 1, 'center');
      // Sushi the Goldfish Bowl sprite!
      ctx.drawImage(scAtlas, 64, 0, 16, 16, 158, 58, 32, 32);
      this.font.draw(ctx, 'SUSHI', 174, 92, '#4cc9f0', 1, 'center');
      ctx.fillStyle = '#2a5f6e';
      ctx.fillRect(236, 40, 66, 68);
      this.font.draw(ctx, 'FLUG', 269, 70, '#edf171', 1, 'center');
    } else if (this.loc === 'map') {
      ctx.fillStyle = '#0c2340';
      ctx.fillRect(0, 16, 320, 106);
      // Stylized continents + Mars orbit
      ctx.fillStyle = '#2d8a4e';
      ctx.fillRect(24, 48, 76, 44);
      ctx.fillRect(118, 28, 92, 78);
      ctx.fillStyle = '#c45136';
      ctx.fillRect(234, 42, 56, 44);
      for (const s of this.getSpots()) {
        ctx.fillStyle = 'rgba(7,19,26,0.78)';
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = '#3cf2d9';
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        this.font.draw(ctx, s.label.split(' ')[0], s.x + s.w / 2, s.y + 8, '#edf171', 1, 'center');
      }
    } else if (this.loc === 'london') {
      ctx.fillStyle = '#1d2d44';
      ctx.fillRect(0, 16, 320, 86);
      ctx.fillStyle = '#2f6f3e';
      ctx.fillRect(0, 102, 320, 20);
      // Stonehenge trilithons
      ctx.fillStyle = '#8b8c89';
      ctx.fillRect(112, 42, 16, 60);
      ctx.fillRect(184, 42, 16, 60);
      ctx.fillRect(104, 34, 104, 12);
      ctx.fillStyle = '#4de8ff';
      ctx.fillRect(150, 72, 18, 26);
      this.font.draw(ctx, 'KRISTALL', 160, 60, '#4de8ff', 1, 'center');
      ctx.fillStyle = '#e6e6e6';
      ctx.fillRect(242, 74, 34, 28);
      this.font.draw(ctx, 'HELM', 259, 84, '#07131a', 1, 'center');
      this.font.draw(ctx, '<MAP', 26, 74, '#edf171', 1, 'center');
    } else if (this.loc === 'cairo') {
      ctx.fillStyle = '#335c81';
      ctx.fillRect(0, 16, 320, 76);
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(0, 92, 320, 30);
      // Sphinx & Pyramid
      ctx.fillStyle = '#c48f31';
      ctx.fillRect(126, 44, 80, 58);
      ctx.fillStyle = '#edf171';
      ctx.fillRect(246, 76, 32, 24);
      this.font.draw(ctx, 'SPHINX', 166, 68, '#07131a', 1, 'center');
      this.font.draw(ctx, 'ANKH', 262, 84, '#07131a', 1, 'center');
      this.font.draw(ctx, '<MAP', 26, 74, '#edf171', 1, 'center');
    } else {
      // Mars Face Pyramid
      ctx.fillStyle = '#1c0b14';
      ctx.fillRect(0, 16, 320, 76);
      ctx.fillStyle = '#a83c2a';
      ctx.fillRect(0, 92, 320, 30);
      ctx.fillStyle = '#52657a';
      ctx.fillRect(114, 44, 72, 58);
      this.font.draw(ctx, 'KONSOLE', 150, 68, '#3cf2d9', 1, 'center');
      ctx.fillStyle = this.flags.has('console_ready') ? '#a8ff47' : '#ff4fd8';
      ctx.fillRect(228, 36, 56, 68);
      this.font.draw(ctx, 'BEAM', 256, 68, '#07131a', 1, 'center');
      this.font.draw(ctx, '<MAP', 26, 74, '#edf171', 1, 'center');
    }
  }
}
