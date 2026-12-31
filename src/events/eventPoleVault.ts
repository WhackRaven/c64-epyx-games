import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

export interface PoleVaultOnlineOpts {
  isOnline: boolean;
  isHost: boolean;
  hostName: string;
  lockedStartHeightIdx?: number;
  onHostConfirmHeight?: (heightIdx: number) => void;
}

/**
 * POLE VAULT (Summer Games Module C: $4000-$CB00, Entry $6FE0).
 * Uses 100% genuine extracted polevault_bg.png (white clouds $D021=$01),
 * polevault_vaulter.png ($7000-$77C0), polevault_poles.png ($8000-$AFFF),
 * and the exact ROM bar heights table ($C91C: 4.00m..6.20m) & grip options!
 *
 * Online Live-Room Fairness:
 * - Only the Room Creator (Host) selects the opening bar height for the whole room.
 * - All Guests see a waiting screen until the Host confirms.
 * - Once started, every player climbs the exact same automatic +1 height ladder!
 */
export class EventPoleVault implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordM = 4.5;
  private onlineOpts: PoleVaultOnlineOpts = { isOnline: false, isHost: true, hostName: 'HOST' };

  private heightIdx = 0; // Index into ROM heights (4.00 .. 6.20m)
  private gripIdx = 1; // 0 = LOW, 1 = MED, 2 = HIGH
  private triesLeft = 3;
  private bestCleared = 0;

  private phase:
    | 'waiting_host_height'
    | 'setup_height'
    | 'setup_grip'
    | 'runup'
    | 'plant_bend'
    | 'swing_up'
    | 'air_clear'
    | 'result' = 'setup_height';
  private timer = 0;
  private hostSubmittedHeight = false;

  // Vault physics
  private vaulterX = 24;
  private vaulterY = 148;
  private runSpeed = 48; // px/s
  private lastWaggle: 'L' | 'R' | null = null;
  private plantQuality = 0; // 0..1
  private bendProgress = 0; // 0..1
  private pullQuality = 0;
  private pushTriggered = false;

  private peakHeightM = 0;
  private vx = 0;
  private vy = 0;
  private barKnocked = false;
  private barFallY = 0;
  private lastVaultGood = false;
  private feedbackMsg = '';

  constructor(
    assets: GameAssets,
    font: BitmapFont,
    audio: SidAudioEngine,
    cmdConsole: CommandConsole,
    onFinish: (result: EventResult) => void,
    onAbort: () => void
  ) {
    this.assets = assets;
    this.font = font;
    this.audio = audio;
    this.console = cmdConsole;
    this.onFinish = onFinish;
    this.onAbort = onAbort;
  }

  public configure(contestant: Contestant, worldRecordM: number, onlineOpts?: PoleVaultOnlineOpts): void {
    this.contestant = contestant;
    this.worldRecordM = worldRecordM;
    this.onlineOpts = onlineOpts ?? { isOnline: false, isHost: true, hostName: 'HOST' };
  }

  /** Called when the Live-Room Server broadcasts the Host's chosen starting bar height! */
  public applyRoomStartHeight(heightIdx: number): void {
    const heights = this.assets.rom.poleVault.heights;
    this.heightIdx = Math.max(0, Math.min(heights.length - 1, heightIdx));
    this.onlineOpts.lockedStartHeightIdx = this.heightIdx;
    this.gripIdx = this.recommendedGripForHeight(this.currentBarHeight());
    this.hostSubmittedHeight = false;
    this.triesLeft = 3;
    this.bestCleared = 0;
    this.resetJump();
    this.phase = 'setup_grip';
    this.timer = 0;
    this.audio.playSfx('beep');
  }

  public updateHostInfo(isHost: boolean, hostName: string): void {
    this.onlineOpts.isHost = isHost;
    this.onlineOpts.hostName = hostName;
    if (this.phase === 'waiting_host_height' && isHost) {
      // Host role transferred to us while waiting -> let us choose the height!
      this.phase = 'setup_height';
      this.hostSubmittedHeight = false;
    }
  }

  private recommendedGripForHeight(h: number): number {
    if (h >= 5.3) return 2;
    if (h >= 4.5) return 1;
    return 0;
  }

  public enter(): void {
    this.heightIdx = this.onlineOpts.lockedStartHeightIdx ?? 0;
    this.gripIdx = this.recommendedGripForHeight(this.currentBarHeight());
    this.triesLeft = 3;
    this.bestCleared = 0;
    this.hostSubmittedHeight = false;
    this.timer = 0;
    this.resetJump();
    this.audio.stopMusic();
    this.console.showLoadSummerModule('C', 'POLE VAULT ($6FE0)', '$4000-$CB00');

    if (this.onlineOpts.isOnline) {
      if (this.onlineOpts.lockedStartHeightIdx !== undefined) {
        this.phase = 'setup_grip';
      } else if (this.onlineOpts.isHost) {
        this.phase = 'setup_height';
      } else {
        this.phase = 'waiting_host_height';
      }
    } else {
      this.phase = 'setup_height';
    }
  }

  private resetJump(): void {
    this.vaulterX = 18;
    this.vaulterY = 146;
    this.runSpeed = 52;
    this.lastWaggle = null;
    this.plantQuality = 0;
    this.bendProgress = 0;
    this.pullQuality = 0;
    this.pushTriggered = false;
    this.peakHeightM = 0;
    this.vx = 0;
    this.vy = 0;
    this.barKnocked = false;
    this.barFallY = 0;
    this.feedbackMsg = '';
  }

  private currentBarHeight(): number {
    return this.assets.rom.poleVault.heights[this.heightIdx] ?? 4.0;
  }

  /** Map real bar height (4.00m..6.20m) onto exact pixel Y along the white standards (y=114 down to y=60) */
  private barPixelY(): number {
    const h = this.currentBarHeight();
    const t = Math.max(0, Math.min(1, (h - 4.0) / 2.2));
    return Math.round(114 - t * 52);
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;

    if (input.backPressed && !this.onlineOpts.isOnline) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    if (this.phase === 'waiting_host_height') {
      // Guests wait cleanly until the Room Creator locks the starting bar height!
      return;
    }

    const heights = this.assets.rom.poleVault.heights;

    if (this.phase === 'setup_height') {
      if (this.hostSubmittedHeight) return;
      if (input.upPressed || input.rightPressed) {
        this.heightIdx = Math.min(heights.length - 1, this.heightIdx + 1);
        this.audio.playSfx('click');
      } else if (input.downPressed || input.leftPressed) {
        const minIdx = heights.findIndex((h) => h > this.bestCleared);
        this.heightIdx = Math.max(Math.max(0, minIdx), this.heightIdx - 1);
        this.audio.playSfx('click');
      } else if (input.firePressed || input.pointerTap) {
        this.audio.playSfx('beep');
        if (this.onlineOpts.isOnline && this.onlineOpts.isHost && this.onlineOpts.onHostConfirmHeight) {
          this.hostSubmittedHeight = true;
          this.onlineOpts.onHostConfirmHeight(this.heightIdx);
        } else {
          this.gripIdx = this.recommendedGripForHeight(this.currentBarHeight());
          this.phase = 'setup_grip';
          this.timer = 0;
        }
      }
      return;
    }

    if (this.phase === 'setup_grip') {
      if (input.upPressed || input.rightPressed) {
        this.gripIdx = Math.min(2, this.gripIdx + 1);
        this.audio.playSfx('click');
      } else if (input.downPressed || input.leftPressed) {
        this.gripIdx = Math.max(0, this.gripIdx - 1);
        this.audio.playSfx('click');
      } else if (input.firePressed || input.pointerTap) {
        this.audio.playSfx('beep');
        this.resetJump();
        this.phase = 'runup';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'runup') {
      if ((input.leftPressed && this.lastWaggle !== 'L') || (input.rightPressed && this.lastWaggle !== 'R')) {
        this.lastWaggle = input.leftPressed ? 'L' : 'R';
        this.runSpeed = Math.min(115, this.runSpeed + 11);
        this.audio.playSfx('step');
      } else if (input.right) {
        this.runSpeed = Math.min(92, this.runSpeed + 28 * dt);
      }
      this.runSpeed = Math.max(54, this.runSpeed - 12 * dt);
      this.vaulterX += this.runSpeed * dt;

      if (input.downPressed || input.firePressed || input.pointerTap) {
        const distFromIdeal = Math.abs(this.vaulterX - 202);
        if (this.vaulterX >= 150 && this.vaulterX <= 224) {
          this.plantQuality = Math.max(0.2, 1.0 - distFromIdeal / 48);
          this.audio.playSfx('polePlant');
          this.phase = 'plant_bend';
          this.bendProgress = 0;
          this.timer = 0;
          return;
        } else {
          this.failAttempt('TOO EARLY - FAULT!');
          return;
        }
      }

      if (this.vaulterX > 224) {
        this.failAttempt('MISSED PLANT BOX!');
      }
      return;
    }

    if (this.phase === 'plant_bend') {
      this.bendProgress += dt * 1.45;
      this.vaulterX = 202 + this.bendProgress * 22;
      this.vaulterY = 146 - Math.sin(this.bendProgress * Math.PI * 0.5) * 32;

      if ((input.upPressed || input.firePressed || input.pointerTap) && this.bendProgress > 0.3) {
        this.pullQuality = Math.max(0.3, 1.0 - Math.abs(this.bendProgress - 0.82) * 1.9);
        this.launchIntoSwing();
        return;
      }

      if (this.bendProgress >= 1.08) {
        this.pullQuality = 0.25;
        this.launchIntoSwing();
      }
      return;
    }

    if (this.phase === 'swing_up') {
      this.timer += dt;
      const riseDur = 0.72;
      const t = Math.min(1, this.timer / riseDur);
      const gripBonus = [4.65, 5.45, 6.35][this.gripIdx];
      const speedRatio = Math.min(1, (this.runSpeed - 48) / 62);
      this.peakHeightM =
        3.55 +
        (gripBonus - 3.55) * (0.42 * speedRatio + 0.33 * this.plantQuality + 0.25 * this.pullQuality);

      const peakPixelY = Math.round(114 - ((this.peakHeightM - 4.0) / 2.2) * 52);
      this.vaulterX = 224 + t * 24;
      this.vaulterY = 114 - t * (114 - peakPixelY);

      if ((input.firePressed || input.pointerTap) && t >= 0.45) {
        this.pushTriggered = true;
        const apexBonus = Math.max(0, 1 - Math.abs(t - 0.88) * 3.0) * 0.28;
        this.peakHeightM += apexBonus;
        this.enterAirClear();
        return;
      }

      if (t >= 1.0) {
        this.enterAirClear();
      }
      return;
    }

    if (this.phase === 'air_clear') {
      this.vaulterX += this.vx * dt;
      this.vy += 175 * dt;
      this.vaulterY += this.vy * dt;

      if (this.barKnocked) {
        this.barFallY = Math.min(166, this.barFallY + 140 * dt);
      }

      const barY = this.barPixelY();
      if (!this.barKnocked && Math.abs(this.vaulterX - 250) < 10) {
        if (this.vaulterY + 6 > barY || this.peakHeightM < this.currentBarHeight()) {
          this.barKnocked = true;
          this.barFallY = barY;
          this.audio.playSfx('fail');
        }
      }

      if (this.vaulterY >= 152) {
        this.vaulterY = 152;
        if (!this.barKnocked && this.peakHeightM >= this.currentBarHeight()) {
          this.bestCleared = this.currentBarHeight();
          this.lastVaultGood = true;
          this.feedbackMsg = `GOOD VAULT! ${this.bestCleared.toFixed(2)}M`;
          this.audio.playSfx('cheer');
        } else {
          this.triesLeft--;
          this.lastVaultGood = false;
          this.feedbackMsg = `FAILED ATTEMPT! (${this.triesLeft} LEFT)`;
          this.audio.playSfx('fail');
        }
        this.phase = 'result';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'result') {
      if (this.barKnocked) {
        this.barFallY = Math.min(166, this.barFallY + 140 * dt);
      }
      if (this.timer > 1.1 && (input.firePressed || input.pointerTap)) {
        if (this.lastVaultGood) {
          this.triesLeft = 3;
          if (this.heightIdx < heights.length - 1) {
            this.heightIdx++;
            this.gripIdx = this.recommendedGripForHeight(this.currentBarHeight());
            // In Online Room mode, everyone climbs the exact same fixed ladder (no skipping heights!)
            this.phase = this.onlineOpts.isOnline ? 'setup_grip' : 'setup_height';
            this.timer = 0;
          } else {
            this.finishEvent();
          }
        } else if (this.triesLeft <= 0) {
          this.finishEvent();
        } else {
          this.phase = 'setup_grip';
          this.timer = 0;
        }
      }
    }
  }

  private launchIntoSwing(): void {
    this.phase = 'swing_up';
    this.timer = 0;
  }

  private enterAirClear(): void {
    this.phase = 'air_clear';
    this.vx = this.pushTriggered ? 42 : 28;
    this.vy = this.pushTriggered ? -36 : -14;
    if (this.peakHeightM < this.currentBarHeight()) {
      this.barKnocked = true;
      this.barFallY = this.barPixelY();
      this.audio.playSfx('fail');
    }
  }

  private failAttempt(msg: string): void {
    this.triesLeft--;
    this.lastVaultGood = false;
    this.feedbackMsg = msg;
    this.audio.playSfx('fail');
    this.phase = 'result';
    this.timer = 0;
  }

  private finishEvent(): void {
    this.onFinish({
      contestantId: this.contestant.id,
      value: this.bestCleared,
      displayText: this.bestCleared > 0 ? `${this.bestCleared.toFixed(2)}M` : 'NO HT',
      disqualified: this.bestCleared === 0,
      newWorldRecord: this.bestCleared > this.worldRecordM,
    });
  }

  private drawVaulterSprite(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number): void {
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.polevaultVaulter, sx, sy, 24, 21, Math.round(x - 12), Math.round(y - 12), 24, 21);
  }

  private drawPoleSprite(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number): void {
    const sx = (idx % 16) * 24;
    const sy = Math.floor(idx / 16) * 21;
    ctx.drawImage(this.assets.images.polevaultPoles, sx, sy, 24, 21, Math.round(x), Math.round(y), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.assets.images.polevaultBg, 0, 0);

    ctx.fillStyle = this.phase === 'runup' && this.vaulterX > 170 ? '#a9ff9f' : '#edf171';
    ctx.fillRect(194, 161, 20, 4);

    const barY = this.barKnocked ? Math.round(this.barFallY) : this.barPixelY();
    ctx.fillStyle = '#edf171';
    ctx.fillRect(243, barY, 18, 2);

    if (this.phase === 'runup') {
      const legFrames = [31, 32, 33, 34, 35, 36, 37];
      const legPose = legFrames[Math.floor(this.vaulterX * 0.25) % legFrames.length];
      this.drawVaulterSprite(ctx, 0, this.vaulterX, 144);
      this.drawVaulterSprite(ctx, legPose, this.vaulterX, 159);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.vaulterX - 8, 149);
      ctx.lineTo(this.vaulterX + 46, 143);
      ctx.stroke();
    } else if (this.phase === 'plant_bend') {
      this.drawVaulterSprite(ctx, 0, this.vaulterX, this.vaulterY - 6);
      this.drawVaulterSprite(ctx, 37, this.vaulterX, this.vaulterY + 9);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(214, 162);
      const bendCtrlX = 214 + this.bendProgress * 28;
      const bendCtrlY = 148 - this.bendProgress * 22;
      ctx.quadraticCurveTo(bendCtrlX, bendCtrlY, this.vaulterX + 2, this.vaulterY - 4);
      ctx.stroke();
      const poleIdx = 112 + Math.min(14, Math.floor(this.bendProgress * 14));
      this.drawPoleSprite(ctx, poleIdx, 206, this.vaulterY - 4);
    } else if (this.phase === 'swing_up') {
      const swingIdx = Math.min(8, 3 + Math.floor(this.timer * 7));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(214, 162);
      ctx.lineTo(this.vaulterX, this.vaulterY);
      ctx.stroke();
      this.drawVaulterSprite(ctx, swingIdx, this.vaulterX, this.vaulterY);
      this.drawVaulterSprite(ctx, 40, this.vaulterX, this.vaulterY - 12);
    } else if (this.phase === 'air_clear' || this.phase === 'result') {
      const airPose = this.vaulterY >= 150 ? 45 : 43;
      this.drawVaulterSprite(ctx, airPose, this.vaulterX, this.vaulterY);
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(6, 6, 152, 34);
    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 10, 10, 18, 9);
    this.font.draw(ctx, this.contestant.name.slice(0, 10), 32, 11, '#ffffff', 1, 'left');
    const tryLabel = this.triesLeft === 3 ? '1ST TRY' : this.triesLeft === 2 ? '2ND TRY' : 'LAST TRY';
    this.font.draw(ctx, `BAR:${this.currentBarHeight().toFixed(2)}M  ${tryLabel}`, 10, 22, '#edf171', 1, 'left');
    this.font.draw(ctx, `BEST:${this.bestCleared.toFixed(2)}M WR:${this.worldRecordM.toFixed(2)}`, 10, 31, '#75cec8', 1, 'left');

    // Guest Waiting Screen while Host picks the shared Pole Vault opening height!
    if (this.phase === 'waiting_host_height') {
      const dots = '.'.repeat((Math.floor(this.timer * 2.2) % 3) + 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.86)';
      ctx.fillRect(24, 46, 272, 108);
      ctx.strokeStyle = '#75cec8';
      ctx.lineWidth = 2;
      ctx.strokeRect(25, 47, 270, 106);

      this.font.draw(ctx, 'POLE VAULT - RAUM SETUP', 160, 58, '#edf171', 1, 'center');
      this.font.draw(ctx, `HOST (${this.onlineOpts.hostName}) WAEHLT`, 160, 80, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'DIE START-HOEHE FUER ALLE!', 160, 94, '#ffffff', 1, 'center');
      ctx.fillStyle = '#2e2c9b';
      ctx.fillRect(46, 116, 228, 22);
      this.font.draw(ctx, `WARTE AUF HOST${dots}`, 160, 123, '#a9ff9f', 1, 'center');
    }

    if (this.phase === 'setup_height' || this.phase === 'setup_grip') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.84)';
      ctx.fillRect(28, 46, 264, 108);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(29, 47, 262, 106);

      if (this.phase === 'setup_height') {
        this.font.draw(
          ctx,
          this.onlineOpts.isOnline ? 'HOST: START-HOEHE (ALLE)' : 'SET BAR HEIGHT',
          160,
          56,
          '#edf171',
          1,
          'center'
        );
        this.font.draw(ctx, `<  ${this.currentBarHeight().toFixed(2)} METERS  >`, 160, 82, '#ffffff', 1, 'center');
        this.font.draw(ctx, 'UP/DOWN = HOEHE AENDERN', 160, 106, '#75cec8', 1, 'center');
        this.font.draw(
          ctx,
          this.hostSubmittedHeight
            ? 'SENDE AN RAUM...'
            : this.onlineOpts.isOnline
              ? 'FIRE = FUER ALLE STARTEN'
              : 'PRESS FIRE / KLICK = OK',
          160,
          128,
          '#a9ff9f',
          1,
          'center'
        );
      } else {
        this.font.draw(
          ctx,
          `BAR ${this.currentBarHeight().toFixed(2)}M - POLE GRIP`,
          160,
          56,
          '#edf171',
          1,
          'center'
        );
        const grips = this.assets.rom.poleVault.grips;
        for (let i = 0; i < grips.length; i++) {
          const y = 74 + i * 16;
          const sel = i === this.gripIdx;
          if (sel) {
            ctx.fillStyle = '#2e2c9b';
            ctx.fillRect(54, y - 2, 212, 13);
          }
          this.font.draw(ctx, (sel ? '> ' : '  ') + grips[i], 160, y, sel ? '#edf171' : '#ffffff', 1, 'center');
        }
        this.font.draw(ctx, 'FIRE = ANLAUF STARTEN', 160, 132, '#a9ff9f', 1, 'center');
      }
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 184, 320, 16);

    if (this.phase === 'runup') {
      this.font.draw(ctx, 'SPD', 6, 188, '#75cec8', 1, 'left');
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(36, 189, 70, 6);
      ctx.fillStyle = '#a9ff9f';
      ctx.fillRect(36, 189, Math.round(((this.runSpeed - 48) / 67) * 70), 6);
      const inBox = this.vaulterX >= 174 && this.vaulterX <= 220;
      this.font.draw(
        ctx,
        inBox ? 'JETZT FIRE / DOWN!' : 'RUETTELN -> BOX: FIRE',
        214,
        188,
        inBox ? '#edf171' : '#ffffff',
        1,
        'center'
      );
    } else if (this.phase === 'plant_bend') {
      this.font.draw(ctx, 'PULL UP: PRESS UP / FIRE!', 160, 188, '#edf171', 1, 'center');
    } else if (this.phase === 'swing_up') {
      this.font.draw(ctx, 'PUSH OFF AT APEX: FIRE!', 160, 188, '#a9ff9f', 1, 'center');
    } else if (this.phase === 'result') {
      this.font.draw(
        ctx,
        `${this.feedbackMsg} (FIRE)`,
        160,
        188,
        this.lastVaultGood ? '#a9ff9f' : '#c46c71',
        1,
        'center'
      );
    } else if (this.phase === 'waiting_host_height') {
      this.font.draw(ctx, 'WARTE AUF RAUMERSTELLER...', 160, 188, '#75cec8', 1, 'center');
    } else {
      this.font.draw(ctx, 'POLE VAULT - SUMMER GAMES', 160, 188, '#75cec8', 1, 'center');
    }
  }
}
