import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, InputState, PlayMode, ScreenScene } from '../types';

/**
 * Authentic 1984 Summer Games Country & Contestant Setup Screen.
 * Renders all 18 real pixel-perfect flags extracted from Module B (flags.png)
 * and plays each nation's real Randy Glover SID anthem upon selection!
 */
export class CountrySetupScreen implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onComplete: (contestants: Contestant[]) => void;
  private onBack: () => void;

  private mode: PlayMode = 'single';
  private step: 'count' | 'flag' = 'flag';
  private playerCount = 1;
  private currentPlayer = 0;
  private cursor = 4; // Default highlight on Austria (#4) or USA (#0)
  private contestants: Contestant[] = [];
  private modalOpen = false;
  private anthemPreviewTimer = 0;

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onComplete: (contestants: Contestant[]) => void,
    onBack: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onComplete = onComplete;
    this.onBack = onBack;
  }

  public configure(mode: PlayMode): void {
    this.mode = mode;
  }

  public enter(): void {
    this.contestants = [];
    this.currentPlayer = 0;
    this.modalOpen = false;
    this.cursor = 4; // Austria (real eagle flag!) highlighted first; user can pick any of 18
    if (this.mode === 'local_multi') {
      this.step = 'count';
      this.playerCount = 2;
    } else {
      this.step = 'flag';
      this.playerCount = 1;
    }
    this.console.showLoadSummerModule('B', 'MENU & 18 FLAGS', '$0C00-$3F00');
  }

  public exit(): void {
    this.audio.stopMusic();
  }

  public update(dt: number, input: InputState): void {
    if (this.modalOpen) return;
    if (this.anthemPreviewTimer > 0) {
      this.anthemPreviewTimer -= dt;
    }

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.audio.stopMusic();
      this.onBack();
      return;
    }

    if (this.step === 'count') {
      if (input.leftPressed || input.downPressed) {
        this.playerCount = Math.max(2, this.playerCount - 1);
        this.audio.playSfx('click');
      } else if (input.rightPressed || input.upPressed) {
        this.playerCount = Math.min(8, this.playerCount + 1);
        this.audio.playSfx('click');
      } else if (input.digitPressed && input.digitPressed >= 2 && input.digitPressed <= 8) {
        this.playerCount = input.digitPressed;
        this.audio.playSfx('beep');
        this.step = 'flag';
        return;
      } else if (input.pointerTap) {
        const { x, y } = input.pointerTap;
        if (y >= 74 && y <= 116) {
          for (let n = 2; n <= 8; n++) {
            const bx = 36 + (n - 2) * 36;
            if (x >= bx && x <= bx + 30) {
              this.playerCount = n;
              this.audio.playSfx('beep');
              this.step = 'flag';
              return;
            }
          }
        } else if (y >= 134 && y <= 162) {
          this.audio.playSfx('beep');
          this.step = 'flag';
          return;
        }
      } else if (input.firePressed) {
        this.audio.playSfx('beep');
        this.step = 'flag';
      }
      return;
    }

    // 6x3 Flag Grid Navigation (18 real flags!)
    const col = this.cursor % 6;
    const row = Math.floor(this.cursor / 6);

    if (input.leftPressed) {
      this.cursor = row * 6 + ((col + 5) % 6);
      this.audio.playSfx('click');
    } else if (input.rightPressed) {
      this.cursor = row * 6 + ((col + 1) % 6);
      this.audio.playSfx('click');
    } else if (input.upPressed) {
      this.cursor = ((row + 2) % 3) * 6 + col;
      this.audio.playSfx('click');
    } else if (input.downPressed) {
      this.cursor = ((row + 1) % 3) * 6 + col;
      this.audio.playSfx('click');
    }

    if (input.pointerTap) {
      const { x, y } = input.pointerTap;
      // Grid starts at x=8, y=32, each cell 51x46 (flag drawn 46x23)
      if (x >= 6 && x <= 314 && y >= 30 && y <= 168) {
        const tc = Math.min(5, Math.max(0, Math.floor((x - 8) / 51)));
        const tr = Math.min(2, Math.max(0, Math.floor((y - 32) / 46)));
        const idx = tr * 6 + tc;
        if (idx === this.cursor) {
          this.pickCurrentCountry();
        } else {
          this.cursor = idx;
          // Play short anthem preview immediately on tap!
          this.audio.playAnthem(this.cursor, 4.5);
          this.anthemPreviewTimer = 4.5;
        }
        return;
      }
      if (y >= 170) {
        this.pickCurrentCountry();
        return;
      }
    }

    if (input.firePressed) {
      this.pickCurrentCountry();
    }
  }

  private pickCurrentCountry(): void {
    const countryId = this.cursor;
    // Play the REAL 1984 national anthem for the selected country!
    this.audio.playAnthem(countryId, 5.5);
    this.openNamePrompt(countryId);
  }

  private openNamePrompt(countryId: number): void {
    const modal = document.getElementById('name-modal');
    const titleEl = document.getElementById('name-modal-title');
    const inputEl = document.getElementById('name-modal-input') as HTMLInputElement | null;
    const okBtn = document.getElementById('name-modal-ok');

    const defaultName = `PLAYER ${this.currentPlayer + 1}`;
    const finish = (rawName: string) => {
      const clean = rawName.trim().toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').slice(0, 10) || defaultName;
      this.contestants.push({
        id: this.currentPlayer,
        name: clean,
        countryId,
        gold: 0,
        silver: 0,
        bronze: 0,
      });
      this.currentPlayer++;
      this.modalOpen = false;
      modal?.classList.add('hidden');

      if (this.currentPlayer >= this.playerCount) {
        this.audio.stopMusic();
        this.onComplete(this.contestants);
      } else {
        // Advance cursor to next country for convenience
        this.cursor = (this.cursor + 1) % 18;
      }
    };

    if (!modal || !inputEl || !okBtn || !titleEl) {
      finish(defaultName);
      return;
    }

    this.modalOpen = true;
    const country = this.assets.rom.countries[countryId];
    titleEl.textContent = `#${this.currentPlayer + 1} ${country.name} - NAME:`;
    inputEl.value = defaultName;
    modal.classList.remove('hidden');
    window.setTimeout(() => {
      inputEl.focus();
      inputEl.select();
    }, 30);

    const onConfirm = () => {
      cleanup();
      this.audio.playSfx('beep');
      finish(inputEl.value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      }
    };
    const cleanup = () => {
      okBtn.removeEventListener('click', onConfirm);
      inputEl.removeEventListener('keydown', onKey);
    };
    okBtn.addEventListener('click', onConfirm);
    inputEl.addEventListener('keydown', onKey);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);

    if (this.step === 'count') {
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(8, 8, 304, 184);
      this.font.draw(ctx, 'MULTIPLAYER SETUP', 160, 22, '#edf171', 1, 'center');
      this.font.draw(ctx, 'WIE VIELE SPIELER? (2-8)', 160, 48, '#75cec8', 1, 'center');

      for (let n = 2; n <= 8; n++) {
        const bx = 36 + (n - 2) * 36;
        const active = n === this.playerCount;
        ctx.fillStyle = active ? '#edf171' : '#706deb';
        ctx.fillRect(bx, 78, 30, 30);
        ctx.fillStyle = active ? '#813338' : '#1b1963';
        ctx.fillRect(bx + 2, 80, 26, 26);
        this.font.draw(ctx, String(n), bx + 15, 89, active ? '#edf171' : '#ffffff', 1, 'center');
      }

      ctx.fillStyle = '#56ac4d';
      ctx.fillRect(72, 134, 176, 24);
      this.font.draw(ctx, 'WEITER (FIRE)', 160, 142, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'ALLE SPIELEN NACHEINANDER', 160, 172, '#b2b2b2', 1, 'center');
      return;
    }

    // Authentic 18-Country Flag Picker (Real ROM Flags!)
    ctx.fillStyle = '#75cec8'; // Authentic cyan surround from Module B!
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 26);
    ctx.fillRect(0, 172, 320, 28);

    const selectedCountry = this.assets.rom.countries[this.cursor];
    this.font.draw(
      ctx,
      `#${this.currentPlayer + 1} PICK YOUR COUNTRY:`,
      8,
      5,
      '#edf171',
      1,
      'left'
    );
    this.font.draw(ctx, selectedCountry.name, 312, 5, '#75cec8', 1, 'right');
    this.font.draw(ctx, 'ORIGINAL 1984 FLAGGEN + HYMNEN', 160, 16, '#b2b2b2', 1, 'center');

    // Draw all 18 real 80x40 flags scaled crisply into a 6x3 grid!
    for (let i = 0; i < 18; i++) {
      const c = this.assets.rom.countries[i];
      const col = i % 6;
      const row = Math.floor(i / 6);
      const x = 8 + col * 51;
      const y = 32 + row * 46;
      const isSel = i === this.cursor;

      // Highlight border
      if (isSel) {
        ctx.fillStyle = '#edf171';
        ctx.fillRect(x - 2, y - 2, 50, 31);
      } else {
        ctx.fillStyle = '#000000';
        ctx.fillRect(x - 1, y - 1, 48, 29);
      }

      // Draw genuine 80x40 flag from flags.png -> 46x27
      ctx.drawImage(
        this.assets.images.flags,
        c.flagCol * 80,
        c.flagRow * 40,
        80,
        40,
        x,
        y,
        46,
        27
      );

      // Country label strip under each flag
      ctx.fillStyle = isSel ? '#2e2c9b' : '#ffffff';
      ctx.fillRect(x - 1, y + 29, 48, 12);
      const shortName = c.code;
      this.font.draw(ctx, shortName, x + 23, y + 31, isSel ? '#edf171' : '#000000', 1, 'center');
    }

    this.font.draw(
      ctx,
      `FIRE / DOPPELKLICK: ${selectedCountry.name}`,
      160,
      177,
      '#edf171',
      1,
      'center'
    );
    this.font.draw(ctx, 'JOYSTICK = WAEHLEN  ESC = ZURUECK', 160, 189, '#b2b2b2', 1, 'center');
  }
}
