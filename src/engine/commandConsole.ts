import type { SidAudioEngine } from '../audio/sidAudio';

interface QueuedCommand {
  text: string;
  kind: 'input' | 'system' | 'comment';
  typed?: boolean;
  delayMs?: number;
}

/**
 * Authentic Commodore 64 BASIC V2 / 1541 Disk Drive Command Console.
 * Automatically types and displays the real C64 commands matching SUMMER1B.D64 / WINTGAM0.D64
 * without requiring manual typing by the user.
 */
export class CommandConsole {
  private logEl: HTMLElement;
  private driveLedEl: HTMLElement | null;
  private diskLabelEl: HTMLElement | null;
  private audio: SidAudioEngine;

  private history: { text: string; kind: 'input' | 'system' | 'comment' }[] = [];
  private queue: QueuedCommand[] = [];
  private activeTimer: number | null = null;
  private typingText = '';
  private typingKind: 'input' | 'system' | 'comment' = 'input';

  constructor(audio: SidAudioEngine) {
    this.audio = audio;
    this.logEl = document.getElementById('cmd-log')!;
    this.driveLedEl = document.getElementById('drive-led');
    this.diskLabelEl = document.getElementById('cmd-disk-label');
  }

  public setDiskLabel(label: string): void {
    if (this.diskLabelEl) {
      this.diskLabelEl.textContent = label;
    }
  }

  public clearAndRun(commands: QueuedCommand[]): void {
    if (this.activeTimer !== null) {
      window.clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    this.queue = [...commands];
    this.typingText = '';
    this.processNext();
  }

  public push(commands: QueuedCommand[]): void {
    this.queue.push(...commands);
    if (this.activeTimer === null && this.typingText === '') {
      this.processNext();
    }
  }

  private setBusy(busy: boolean): void {
    this.driveLedEl?.classList.toggle('busy', busy);
  }

  private processNext(): void {
    if (this.queue.length === 0) {
      this.setBusy(false);
      this.typingText = '';
      this.render();
      return;
    }

    const next = this.queue.shift()!;
    const isDrive = next.text.includes('LOAD') || next.text.includes('SEARCHING') || next.text.includes('LOADING');
    this.setBusy(isDrive);

    if (next.typed) {
      this.typingKind = next.kind;
      let idx = 0;
      const typeChar = () => {
        idx++;
        this.typingText = next.text.slice(0, idx);
        this.render();
        if (idx < next.text.length) {
          this.activeTimer = window.setTimeout(typeChar, 22);
        } else {
          this.history.push({ text: next.text, kind: next.kind });
          if (this.history.length > 6) this.history.shift();
          this.typingText = '';
          this.render();
          this.activeTimer = window.setTimeout(() => this.processNext(), next.delayMs ?? 120);
        }
      };
      typeChar();
    } else {
      if (isDrive) this.audio.playSfx('diskSeek');
      this.history.push({ text: next.text, kind: next.kind });
      if (this.history.length > 6) this.history.shift();
      this.render();
      this.activeTimer = window.setTimeout(() => this.processNext(), next.delayMs ?? 140);
    }
  }

  private render(): void {
    const visible = this.history.slice(-3);
    const linesHtml = visible
      .map((l) => `<div class="cmd-line cmd-${l.kind}">${this.escapeHtml(l.text)}</div>`)
      .join('');
    const typingHtml =
      this.typingText.length > 0
        ? `<div class="cmd-line cmd-${this.typingKind}">${this.escapeHtml(this.typingText)}<span class="cmd-cursor"></span></div>`
        : `<div class="cmd-line cmd-system">READY.<span class="cmd-cursor"></span></div>`;

    // Show READY cursor only when idle and last line isn't already READY.
    const showCursorOnLast =
      this.typingText.length === 0 && visible.length > 0 && visible[visible.length - 1].text === 'READY.';
    if (showCursorOnLast) {
      const rest = visible
        .slice(0, -1)
        .map((l) => `<div class="cmd-line cmd-${l.kind}">${this.escapeHtml(l.text)}</div>`)
        .join('');
      this.logEl.innerHTML = `${rest}<div class="cmd-line cmd-system">READY.<span class="cmd-cursor"></span></div>`;
    } else if (this.typingText.length > 0) {
      this.logEl.innerHTML = linesHtml + typingHtml;
    } else {
      this.logEl.innerHTML = linesHtml + `<div class="cmd-line cmd-system"><span class="cmd-cursor"></span></div>`;
    }
  }

  private escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Preset Authentic C64 Disk Command Sequences matching the actual D64 directories!
  public showBootSequence(): void {
    this.setDiskLabel('DRIVE #8: IDLE');
    this.history = [];
    this.clearAndRun([
      { text: '**** COMMODORE 64 BASIC V2 ****', kind: 'system', delayMs: 90 },
      { text: '64K RAM SYSTEM  38911 BASIC BYTES FREE', kind: 'system', delayMs: 90 },
      { text: 'READY.', kind: 'system', delayMs: 120 },
      { text: 'LOAD "$",8', kind: 'input', typed: true, delayMs: 120 },
      { text: '0 "SUMMER GAMES" XX  /  "WINTER GAMES"', kind: 'comment', delayMs: 60 },
    ]);
  }

  public showLoadSummerMain(): void {
    this.setDiskLabel('DISK: SUMMER1B.D64');
    this.clearAndRun([
      { text: 'LOAD "SUMMER GAMES",8,1', kind: 'input', typed: true, delayMs: 140 },
      { text: 'SEARCHING FOR SUMMER GAMES  LOADING', kind: 'system', delayMs: 180 },
      { text: 'RUN  ; SYS 2060 -> $1100 (LEVELSQUEEZER)', kind: 'input', typed: true, delayMs: 100 },
    ]);
  }

  public showLoadSummerModule(letter: string, label: string, runtimeRange: string): void {
    this.setDiskLabel(`SUMMER1B.D64  [${letter}]`);
    this.clearAndRun([
      { text: `LOAD "${letter}",8,1  ; ${label}`, kind: 'input', typed: true, delayMs: 140 },
      { text: `LOADING ${letter} -> EPYX RLE ${runtimeRange}`, kind: 'comment', delayMs: 120 },
      { text: 'READY.', kind: 'system', delayMs: 60 },
    ]);
  }

  public showLoadWinterMain(): void {
    this.setDiskLabel('DISK: WINTGAM0.D64');
    this.clearAndRun([
      { text: 'LOAD "WINTER GAMES",8,1', kind: 'input', typed: true, delayMs: 140 },
      { text: 'SEARCHING FOR WINTER GAMES  LOADING', kind: 'system', delayMs: 180 },
      { text: 'RUN  ; SYS 2059 -> $1000 (EPYX WINTER)', kind: 'input', typed: true, delayMs: 100 },
    ]);
  }

  public showLoadWinterModule(num: string, label: string, runtimeRange: string): void {
    this.setDiskLabel(`WINTGAM0.D64  [${num}]`);
    this.clearAndRun([
      { text: `LOAD "${num}",8,1  ; ${label}`, kind: 'input', typed: true, delayMs: 140 },
      { text: `LOADING ${num} -> C64 RAM ${runtimeRange}`, kind: 'comment', delayMs: 120 },
      { text: 'READY.', kind: 'system', delayMs: 60 },
    ]);
  }

  public showCloudflareRoom(code: string, action: string): void {
    this.setDiskLabel(`NET: ROOM ${code}`);
    this.clearAndRun([
      { text: `OPEN 2,2,0,"WSS://ROOM/${code}"`, kind: 'input', typed: true, delayMs: 120 },
      { text: `ONLINE LIVE LOBBY: ${action}`, kind: 'comment', delayMs: 100 },
      { text: 'READY.', kind: 'system', delayMs: 60 },
    ]);
  }

  public showLibraryBoot(): void {
    this.setDiskLabel('1541 LIBRARY: 20 DISKS');
    this.history = [];
    this.clearAndRun([
      { text: '**** COMMODORE 64 BASIC V2 ****', kind: 'system', delayMs: 70 },
      { text: '64K RAM SYSTEM  38911 BASIC BYTES FREE', kind: 'system', delayMs: 70 },
      { text: 'LOAD "$",8  ; 20 ORIGINAL ROMS', kind: 'input', typed: true, delayMs: 90 },
      { text: 'READY.', kind: 'system', delayMs: 50 },
    ]);
  }

  public showLoadLibraryGame(diskFile: string, prgName: string, note: string): void {
    this.setDiskLabel(`DISK: ${diskFile}`);
    this.clearAndRun([
      { text: `LOAD "${prgName}",8,1`, kind: 'input', typed: true, delayMs: 120 },
      { text: `SEARCHING FOR ${prgName}  LOADING`, kind: 'system', delayMs: 140 },
      { text: `RUN  ; ${note}`, kind: 'comment', delayMs: 80 },
    ]);
  }
}
