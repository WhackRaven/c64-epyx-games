import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { AppState, InputState, PlayMode, ScreenScene } from '../types';

/**
 * Mode Selection Screen for BOTH Summer Games (1984) & Winter Games (1985):
 * 1) Singleplayer (1 player vs World Records)
 * 2) Local Multiplayer (2-8 players turn-based on same device)
 * 3) Online Live-Room with Code (Cloudflare Durable Objects WS + instant local tab-sync fallback)
 */
export class ModeSelectScreen implements ScreenScene {
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private state: AppState;
  private onPickMode: (mode: PlayMode) => void;
  private onBack: () => void;

  private selected = 0;

  private options: { id: PlayMode; label: string; sub: string }[] = [
    {
      id: 'single',
      label: '1) SINGLEPLAYER',
      sub: '1 SPIELER VS WELTREKORDE',
    },
    {
      id: 'local_multi',
      label: '2) MULTIPLAYER (LOKAL)',
      sub: '2-8 SPIELER NACHEINANDER',
    },
    {
      id: 'online_room',
      label: '3) LIVE-RAUM MIT CODE',
      sub: 'ONLINE LOBBY MIT CODE',
    },
  ];

  constructor(
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    state: AppState,
    onPickMode: (mode: PlayMode) => void,
    onBack: () => void
  ) {
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.state = state;
    this.onPickMode = onPickMode;
    this.onBack = onBack;
  }

  public enter(): void {
    if (this.state.selectedGame === 'winter') {
      this.console.showLoadWinterMain();
    } else {
      this.console.showLoadSummerMain();
    }
  }

  public update(_dt: number, input: InputState): void {
    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onBack();
      return;
    }

    if (input.upPressed) {
      this.selected = (this.selected + this.options.length - 1) % this.options.length;
      this.audio.playSfx('click');
    } else if (input.downPressed) {
      this.selected = (this.selected + 1) % this.options.length;
      this.audio.playSfx('click');
    }

    if (input.digitPressed && input.digitPressed >= 1 && input.digitPressed <= 3) {
      this.selected = input.digitPressed - 1;
      this.confirm();
      return;
    }

    if (input.pointerTap) {
      const { y } = input.pointerTap;
      for (let i = 0; i < this.options.length; i++) {
        const oy = 60 + i * 36;
        if (y >= oy && y <= oy + 30) {
          this.selected = i;
          this.confirm();
          return;
        }
      }
      if (y >= 174) {
        this.audio.playSfx('click');
        this.onBack();
        return;
      }
    }

    if (input.firePressed) {
      this.confirm();
    }
  }

  private confirm(): void {
    const opt = this.options[this.selected];
    this.audio.playSfx('beep');
    this.onPickMode(opt.id);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const isWinter = this.state.selectedGame === 'winter';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 320, 200);

    // Classic Epyx Menu Frame
    ctx.fillStyle = '#2e2c9b';
    ctx.fillRect(8, 8, 304, 184);
    ctx.strokeStyle = isWinter ? '#ffffff' : '#75cec8';
    ctx.lineWidth = 2;
    ctx.strokeRect(11, 11, 298, 178);

    this.font.draw(
      ctx,
      isWinter ? 'WINTER GAMES (1985)' : 'SUMMER GAMES (1984)',
      160,
      20,
      '#edf171',
      1,
      'center'
    );
    this.font.draw(ctx, 'MODUS AUSWAEHLEN:', 160, 36, '#75cec8', 1, 'center');

    for (let i = 0; i < this.options.length; i++) {
      const opt = this.options[i];
      const y = 60 + i * 36;
      const active = i === this.selected;

      ctx.fillStyle = active ? '#706deb' : '#1b1963';
      ctx.fillRect(22, y, 276, 28);
      if (active) {
        ctx.fillStyle = '#edf171';
        ctx.fillRect(22, y, 4, 28);
      }

      this.font.draw(ctx, (active ? '> ' : '  ') + opt.label, 30, y + 5, active ? '#edf171' : '#ffffff', 1, 'left');
      this.font.draw(ctx, '  ' + opt.sub, 30, y + 16, active ? '#ffffff' : '#75cec8', 1, 'left');
    }

    this.font.draw(ctx, 'ESC / RUN-STOP = SPIELAUSWAHL', 160, 176, '#b2b2b2', 1, 'center');
  }
}
