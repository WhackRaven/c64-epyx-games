import type { InputState } from '../types';

export type TouchPadMode = 'stick' | 'dpad' | 'waggle';

/**
 * Unified Commodore 64 Joystick Port 2 Input Manager.
 * Combines Keyboard, Virtual Competition Pro 8-Way Touch Stick,
 * Precision 8-Way Tactile D-Pad, Ergonomic Alternating Rüttel-Pads,
 * Quick Keys, Canvas Taps, Haptic Microswitch Feedback, and Gamepad API.
 */
export class InputManager {
  private keys = new Set<string>();
  private touchDir = { up: false, down: false, left: false, right: false };
  private dpadDir = { up: false, down: false, left: false, right: false };
  private waggleDir = { left: false, right: false };
  private touchFire = false;
  private touchBack = false;
  private pendingDigit: number | null = null;
  private pendingPointerTap: { x: number; y: number } | null = null;

  private prev = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    back: false,
  };

  /** Edge-latched presses so sub-16ms taps (e.g. fast Escape/Fire/waggle) are never missed between RAF frames */
  private pendingPressed = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    back: false,
  };

  private stickEl: HTMLElement | null = null;
  private knobEl: HTMLElement | null = null;
  private stemEl: HTMLElement | null = null;
  private ledU: HTMLElement | null = null;
  private ledD: HTMLElement | null = null;
  private ledL: HTMLElement | null = null;
  private ledR: HTMLElement | null = null;
  private activeStickPointer: number | null = null;

  private dpadEl: HTMLElement | null = null;
  private dpadU: HTMLElement | null = null;
  private dpadD: HTMLElement | null = null;
  private dpadL: HTMLElement | null = null;
  private dpadR: HTMLElement | null = null;
  private activeDpadPointer: number | null = null;

  private preferredNavMode: 'stick' | 'dpad' = 'stick';
  private onUserGesture: () => void;

  constructor(canvas: HTMLCanvasElement, onUserGesture: () => void) {
    this.onUserGesture = onUserGesture;
    this.installIosZoomGuard();
    this.bindKeyboard();
    this.bindCanvasPointer(canvas);
    this.bindTouchControls();
  }

  /**
   * Bulletproof iPhone / iPad Safari double-tap & pinch-zoom guard.
   * iOS Safari ignores viewport user-scalable=no for rapid taps on D-Pad / game buttons
   * unless touchstart/touchend, dblclick, and gesture* events are explicitly prevented.
   */
  private installIosZoomGuard(): void {
    const prevent = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'INPUT') return;
      e.preventDefault();
    };

    // Block iOS Safari pinch-to-zoom gestures
    document.addEventListener('gesturestart', prevent, { passive: false });
    document.addEventListener('gesturechange', prevent, { passive: false });
    document.addEventListener('gestureend', prevent, { passive: false });
    document.addEventListener('dblclick', prevent, { passive: false });

    const gameControlSelector =
      '#virtual-dpad, #virtual-stick, #waggle-pads, #btn-waggle-left, #btn-waggle-right, #btn-fire, #btn-key-up, #btn-key-down, #btn-key-stop, .wing-mode-bar, #c64-canvas';

    // Directly prevent touchstart default on tactile pads (pointerdown/move/up still fire at full speed!)
    const padIds = [
      'virtual-dpad',
      'virtual-stick',
      'waggle-pads',
      'btn-waggle-left',
      'btn-waggle-right',
      'btn-fire',
      'btn-key-up',
      'btn-key-down',
      'btn-key-stop',
    ];
    for (const id of padIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.addEventListener(
        'touchstart',
        (e) => {
          this.onUserGesture();
          e.preventDefault();
        },
        { passive: false }
      );
    }

    // Prevent iOS double-tap zoom on touchend across all game controls + rapid taps anywhere else
    let lastTouchEnd = 0;
    document.addEventListener(
      'touchend',
      (e) => {
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'INPUT') return;
        const now = Date.now();
        if (target && target.closest(gameControlSelector)) {
          e.preventDefault();
        } else if (now - lastTouchEnd <= 380) {
          e.preventDefault();
        }
        lastTouchEnd = now;
      },
      { passive: false }
    );
  }

  private haptic(ms: number): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Vibration unsupported or blocked
    }
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        return;
      }
      this.onUserGesture();
      const k = e.code;
      if (
        k === 'ArrowUp' ||
        k === 'ArrowDown' ||
        k === 'ArrowLeft' ||
        k === 'ArrowRight' ||
        k === 'Space'
      ) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (k === 'ArrowUp' || k === 'KeyW') this.pendingPressed.up = true;
        if (k === 'ArrowDown' || k === 'KeyS') this.pendingPressed.down = true;
        if (k === 'ArrowLeft' || k === 'KeyA') this.pendingPressed.left = true;
        if (k === 'ArrowRight' || k === 'KeyD') this.pendingPressed.right = true;
        if (k === 'Space' || k === 'Enter' || k === 'KeyZ' || k === 'KeyX' || k === 'ControlRight') {
          this.pendingPressed.fire = true;
        }
        if (k === 'Escape' || k === 'Backspace') this.pendingPressed.back = true;
      }
      this.keys.add(k);
      if (k.startsWith('Digit') && k.length === 6) {
        const d = Number(k[5]);
        if (d >= 1 && d <= 8) this.pendingDigit = d;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchFire = false;
      this.touchBack = false;
      this.resetStick();
      this.resetDpad();
    });
  }

  private bindCanvasPointer(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.onUserGesture();
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 320;
      const y = ((e.clientY - rect.top) / rect.height) * 200;
      this.pendingPointerTap = { x, y };
    });
  }

  private bindTouchControls(): void {
    this.stickEl = document.getElementById('virtual-stick');
    this.knobEl = document.getElementById('stick-knob');
    this.stemEl = document.getElementById('stick-stem');
    this.ledU = document.getElementById('led-u');
    this.ledD = document.getElementById('led-d');
    this.ledL = document.getElementById('led-l');
    this.ledR = document.getElementById('led-r');

    // 1) Competition Pro 8-Way Virtual Joystick
    if (this.stickEl) {
      const updateStick = (clientX: number, clientY: number) => {
        if (!this.stickEl) return;
        const rect = this.stickEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        const maxR = rect.width * 0.27;
        const clamped = Math.min(dist, maxR);
        const angle = Math.atan2(dy, dx);
        const kx = Math.cos(angle) * clamped;
        const ky = Math.sin(angle) * clamped;
        if (this.knobEl) {
          this.knobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
        }
        if (this.stemEl) {
          const deg = (angle * 180) / Math.PI + 90;
          this.stemEl.style.height = `${Math.max(0, clamped).toFixed(1)}px`;
          this.stemEl.style.transform = `translate(-50%, -100%) rotate(${deg.toFixed(1)}deg)`;
        }
        const dead = rect.width * 0.085;
        const prevKey = `${this.touchDir.up}${this.touchDir.down}${this.touchDir.left}${this.touchDir.right}`;
        if (dist > dead) {
          const deg = (angle * 180) / Math.PI;
          const nRight = deg > -67.5 && deg < 67.5;
          const nDown = deg > 22.5 && deg < 157.5;
          const nLeft = deg > 112.5 || deg < -112.5;
          const nUp = deg < -22.5 && deg > -157.5;
          if (nUp && !this.touchDir.up) this.pendingPressed.up = true;
          if (nDown && !this.touchDir.down) this.pendingPressed.down = true;
          if (nLeft && !this.touchDir.left) this.pendingPressed.left = true;
          if (nRight && !this.touchDir.right) this.pendingPressed.right = true;
          this.touchDir.right = nRight;
          this.touchDir.down = nDown;
          this.touchDir.left = nLeft;
          this.touchDir.up = nUp;
        } else {
          this.touchDir.up = this.touchDir.down = this.touchDir.left = this.touchDir.right = false;
        }
        const nextKey = `${this.touchDir.up}${this.touchDir.down}${this.touchDir.left}${this.touchDir.right}`;
        if (nextKey !== prevKey && nextKey.includes('true')) {
          this.haptic(10);
        }
        this.syncStickLeds();
      };

      this.stickEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onUserGesture();
        this.activeStickPointer = e.pointerId;
        this.stickEl!.setPointerCapture(e.pointerId);
        this.stickEl!.classList.add('active');
        updateStick(e.clientX, e.clientY);
      });
      this.stickEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.activeStickPointer) return;
        e.preventDefault();
        updateStick(e.clientX, e.clientY);
      });
      const endStick = (e: PointerEvent) => {
        if (e.pointerId !== this.activeStickPointer) return;
        this.activeStickPointer = null;
        this.stickEl!.classList.remove('active');
        this.resetStick();
      };
      this.stickEl.addEventListener('pointerup', endStick);
      this.stickEl.addEventListener('pointercancel', endStick);
    }

    // 2) Precision 8-Way Tactile C64 D-Pad (continuous slide + diagonal support)
    this.dpadEl = document.getElementById('virtual-dpad');
    this.dpadU = document.getElementById('dpad-u');
    this.dpadD = document.getElementById('dpad-d');
    this.dpadL = document.getElementById('dpad-l');
    this.dpadR = document.getElementById('dpad-r');
    if (this.dpadEl) {
      const updateDpad = (clientX: number, clientY: number) => {
        if (!this.dpadEl) return;
        const rect = this.dpadEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        const dead = rect.width * 0.1;
        const prevKey = `${this.dpadDir.up}${this.dpadDir.down}${this.dpadDir.left}${this.dpadDir.right}`;
        if (dist > dead) {
          const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          const nRight = deg > -67.5 && deg < 67.5;
          const nDown = deg > 22.5 && deg < 157.5;
          const nLeft = deg > 112.5 || deg < -112.5;
          const nUp = deg < -22.5 && deg > -157.5;
          if (nUp && !this.dpadDir.up) this.pendingPressed.up = true;
          if (nDown && !this.dpadDir.down) this.pendingPressed.down = true;
          if (nLeft && !this.dpadDir.left) this.pendingPressed.left = true;
          if (nRight && !this.dpadDir.right) this.pendingPressed.right = true;
          this.dpadDir.right = nRight;
          this.dpadDir.down = nDown;
          this.dpadDir.left = nLeft;
          this.dpadDir.up = nUp;
        } else {
          this.dpadDir.up = this.dpadDir.down = this.dpadDir.left = this.dpadDir.right = false;
        }
        const nextKey = `${this.dpadDir.up}${this.dpadDir.down}${this.dpadDir.left}${this.dpadDir.right}`;
        if (nextKey !== prevKey && nextKey.includes('true')) {
          this.haptic(10);
        }
        this.syncDpadVisuals();
      };

      this.dpadEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onUserGesture();
        this.activeDpadPointer = e.pointerId;
        this.dpadEl!.setPointerCapture(e.pointerId);
        updateDpad(e.clientX, e.clientY);
      });
      this.dpadEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.activeDpadPointer) return;
        e.preventDefault();
        updateDpad(e.clientX, e.clientY);
      });
      const endDpad = (e: PointerEvent) => {
        if (e.pointerId !== this.activeDpadPointer) return;
        this.activeDpadPointer = null;
        this.resetDpad();
      };
      this.dpadEl.addEventListener('pointerup', endDpad);
      this.dpadEl.addEventListener('pointercancel', endDpad);
    }

    // 3-Mode Toggle: Competition Pro Stick <-> Cross D-Pad <-> Alternating Rüttel-Pads
    const btnStick = document.getElementById('btn-pad-stick');
    const btnDpad = document.getElementById('btn-pad-dpad');
    const btnWaggle = document.getElementById('btn-pad-waggle');
    const wagglePads = document.getElementById('waggle-pads');

    const activateMode = (mode: TouchPadMode, userClicked: boolean) => {
      if (userClicked && (mode === 'stick' || mode === 'dpad')) {
        this.preferredNavMode = mode;
      }
      btnStick?.classList.toggle('active', mode === 'stick');
      btnDpad?.classList.toggle('active', mode === 'dpad');
      btnWaggle?.classList.toggle('active', mode === 'waggle');
      btnStick?.setAttribute('aria-selected', String(mode === 'stick'));
      btnDpad?.setAttribute('aria-selected', String(mode === 'dpad'));
      btnWaggle?.setAttribute('aria-selected', String(mode === 'waggle'));

      this.stickEl?.classList.toggle('hidden', mode !== 'stick');
      this.dpadEl?.classList.toggle('hidden', mode !== 'dpad');
      wagglePads?.classList.toggle('hidden', mode !== 'waggle');

      if (mode !== 'stick') this.resetStick();
      if (mode !== 'dpad') this.resetDpad();
      if (mode !== 'waggle') this.waggleDir.left = this.waggleDir.right = false;
    };

    const bindModeChip = (btn: HTMLElement | null, mode: TouchPadMode) => {
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onUserGesture();
        activateMode(mode, true);
        btn.blur();
      });
      btn.addEventListener('click', (e) => {
        this.onUserGesture();
        activateMode(mode, e.isTrusted);
        btn.blur();
      });
    };

    bindModeChip(btnStick, 'stick');
    bindModeChip(btnDpad, 'dpad');
    bindModeChip(btnWaggle, 'waggle');

    // Bind alternating Rüttel buttons + FIRE + C64 Quick Keys (multi-touch friendly!)
    const bindHoldBtn = (id: string, vibrateMs: number, onChange: (down: boolean) => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onUserGesture();
        el.setPointerCapture(e.pointerId);
        el.classList.add('pressed');
        if (vibrateMs > 0) this.haptic(vibrateMs);
        onChange(true);
      });
      const release = (e: PointerEvent) => {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
        el.classList.remove('pressed');
        onChange(false);
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
    };

    bindHoldBtn('btn-waggle-left', 10, (d) => {
      this.waggleDir.left = d;
      if (d) this.pendingPressed.left = true;
    });
    bindHoldBtn('btn-waggle-right', 10, (d) => {
      this.waggleDir.right = d;
      if (d) this.pendingPressed.right = true;
    });
    bindHoldBtn('btn-fire', 16, (d) => {
      this.touchFire = d;
      if (d) this.pendingPressed.fire = true;
    });
    bindHoldBtn('btn-key-up', 8, (d) => {
      this.touchDir.up = d;
      if (d) this.pendingPressed.up = true;
    });
    bindHoldBtn('btn-key-down', 8, (d) => {
      this.touchDir.down = d;
      if (d) this.pendingPressed.down = true;
    });
    bindHoldBtn('btn-key-stop', 12, (d) => {
      this.touchBack = d;
      if (d) this.pendingPressed.back = true;
    });
  }

  private resetStick(): void {
    this.touchDir.up = this.touchDir.down = this.touchDir.left = this.touchDir.right = false;
    if (this.knobEl) this.knobEl.style.transform = 'translate(0px, 0px)';
    if (this.stemEl) this.stemEl.style.height = '0px';
    this.syncStickLeds();
  }

  private resetDpad(): void {
    this.dpadDir.up = this.dpadDir.down = this.dpadDir.left = this.dpadDir.right = false;
    this.syncDpadVisuals();
  }

  private syncStickLeds(): void {
    this.ledU?.classList.toggle('on', this.touchDir.up);
    this.ledD?.classList.toggle('on', this.touchDir.down);
    this.ledL?.classList.toggle('on', this.touchDir.left);
    this.ledR?.classList.toggle('on', this.touchDir.right);
  }

  private syncDpadVisuals(): void {
    this.dpadU?.classList.toggle('on', this.dpadDir.up);
    this.dpadD?.classList.toggle('on', this.dpadDir.down);
    this.dpadL?.classList.toggle('on', this.dpadDir.left);
    this.dpadR?.classList.toggle('on', this.dpadDir.right);
  }

  /** Switch mobile pad mode programmatically (e.g., auto-select Rüttel-Pads for 100m Dash or D-Pad for Boulder Dash) */
  public setPadMode(mode: TouchPadMode, explicit = false): void {
    const resolved = !explicit && mode === 'stick' ? this.preferredNavMode : mode;
    const id =
      resolved === 'waggle'
        ? 'btn-pad-waggle'
        : resolved === 'dpad'
          ? 'btn-pad-dpad'
          : 'btn-pad-stick';
    document.getElementById(id)?.click();
  }

  public poll(): InputState {
    // Poll standard Gamepad if connected
    let gpUp = false;
    let gpDown = false;
    let gpLeft = false;
    let gpRight = false;
    let gpFire = false;
    let gpBack = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      if (gp.axes[0] < -0.45 || gp.buttons[14]?.pressed) gpLeft = true;
      if (gp.axes[0] > 0.45 || gp.buttons[15]?.pressed) gpRight = true;
      if (gp.axes[1] < -0.45 || gp.buttons[12]?.pressed) gpUp = true;
      if (gp.axes[1] > 0.45 || gp.buttons[13]?.pressed) gpDown = true;
      if (gp.buttons[0]?.pressed || gp.buttons[1]?.pressed || gp.buttons[2]?.pressed) gpFire = true;
      if (gp.buttons[8]?.pressed || gp.buttons[9]?.pressed) gpBack = true;
    }

    const up = this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.touchDir.up || this.dpadDir.up || gpUp;
    const down = this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.touchDir.down || this.dpadDir.down || gpDown;
    const left =
      this.keys.has('ArrowLeft') ||
      this.keys.has('KeyA') ||
      this.touchDir.left ||
      this.dpadDir.left ||
      this.waggleDir.left ||
      gpLeft;
    const right =
      this.keys.has('ArrowRight') ||
      this.keys.has('KeyD') ||
      this.touchDir.right ||
      this.dpadDir.right ||
      this.waggleDir.right ||
      gpRight;
    const fire =
      this.keys.has('Space') ||
      this.keys.has('Enter') ||
      this.keys.has('KeyZ') ||
      this.keys.has('KeyX') ||
      this.keys.has('ControlRight') ||
      this.touchFire ||
      gpFire;
    const back = this.keys.has('Escape') || this.keys.has('Backspace') || this.touchBack || gpBack;

    const state: InputState = {
      up,
      down,
      left,
      right,
      fire,
      back,
      upPressed: (up && !this.prev.up) || this.pendingPressed.up,
      downPressed: (down && !this.prev.down) || this.pendingPressed.down,
      leftPressed: (left && !this.prev.left) || this.pendingPressed.left,
      rightPressed: (right && !this.prev.right) || this.pendingPressed.right,
      firePressed: (fire && !this.prev.fire) || this.pendingPressed.fire,
      backPressed: (back && !this.prev.back) || this.pendingPressed.back,
      digitPressed: this.pendingDigit,
      pointerTap: this.pendingPointerTap,
    };

    this.prev = { up, down, left, right, fire, back };
    this.pendingPressed = { up: false, down: false, left: false, right: false, fire: false, back: false };
    this.pendingDigit = null;
    this.pendingPointerTap = null;
    return state;
  }
}
