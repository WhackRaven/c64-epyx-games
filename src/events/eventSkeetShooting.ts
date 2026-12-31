import type { GameAssets } from '../engine/assets';
import type { BitmapFont } from '../engine/bitmapFont';
import type { CommandConsole } from '../engine/commandConsole';
import type { SidAudioEngine } from '../audio/sidAudio';
import type { Contestant, EventResult, InputState, ScreenScene } from '../types';

interface ClayPigeon {
  active: boolean;
  hit: boolean;
  shatterTimer: number;
  fromHigh: boolean;
  t: number; // 0..1 flight progress
  duration: number;
  x: number;
  y: number;
  peakY: number;
}

/**
 * SKEET SHOOTING (Summer Games Module H: $4000-$7CF0, Entry $7000).
 * Uses 100% genuine extracted skeet_bg.png (with green grass $67E8=$05),
 * skeet_sprites.png (real crosshair, muzzle flash, clay pigeons, shatter frames),
 * exact 8 stations & 25-target sequence ($7A64-$7A8E), and exact ROM SID SFX ($7C92-$7CC5)!
 */
export class EventSkeetShooting implements ScreenScene {
  private assets: GameAssets;
  private font: BitmapFont;
  private audio: SidAudioEngine;
  private console: CommandConsole;
  private onFinish: (result: EventResult) => void;
  private onAbort: () => void;

  private contestant!: Contestant;
  private worldRecordHits = 12;

  private phase: 'intro' | 'ready' | 'pull' | 'between' | 'done' = 'intro';
  private timer = 0;

  // Crosshair position (320x200 space)
  private aimX = 160;
  private aimY = 72;
  private flashTimer = 0;

  // Authentic 25-target Olympic Skeet round driven by ROM sequence $7A64-$7A7E
  private seqIndex = 0;
  private station = 0; // 0..7
  private targetsThrown = 0;
  private hits = 0;
  private shellsLeft = 2;
  private clays: ClayPigeon[] = [];
  private statusMsg = 'PUSH BUTTON TO BEGIN';

  // Exact pixel positions of the 8 shooting stations on skeet_bg.png (derived from $7A7F/$7A87)
  private readonly STATIONS: [number, number][] = [
    [35, 108],  // Station 1 (High House side)
    [43, 122],  // Station 2
    [74, 138],  // Station 3
    [164, 148], // Station 4 (Center back)
    [248, 138], // Station 5
    [280, 122], // Station 6
    [290, 108], // Station 7 (Low House side)
    [164, 108], // Station 8 (Center middle)
  ];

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

  public configure(contestant: Contestant, worldRecordHits: number): void {
    this.contestant = contestant;
    this.worldRecordHits = worldRecordHits;
  }

  public enter(): void {
    this.phase = 'intro';
    this.timer = 0;
    this.aimX = 160;
    this.aimY = 68;
    this.flashTimer = 0;
    this.seqIndex = 0;
    this.station = 0;
    this.targetsThrown = 0;
    this.hits = 0;
    this.shellsLeft = 2;
    this.clays = [];
    this.statusMsg = 'PUSH BUTTON TO BEGIN';

    this.audio.stopMusic();
    this.console.showLoadSummerModule('H', 'SKEET SHOOTING ($7000)', '$4000-$7CF0');
  }

  public update(dt: number, input: InputState): void {
    this.timer += dt;
    if (this.flashTimer > 0) this.flashTimer -= dt;

    if (input.backPressed) {
      this.audio.playSfx('click');
      this.onAbort();
      return;
    }

    // Smooth, crisp crosshair movement in all active phases
    const aimSpeed = 168;
    if (input.left) this.aimX -= aimSpeed * dt;
    if (input.right) this.aimX += aimSpeed * dt;
    if (input.up) this.aimY -= aimSpeed * dt;
    if (input.down) this.aimY += aimSpeed * dt;
    this.aimX = Math.max(18, Math.min(302, this.aimX));
    this.aimY = Math.max(14, Math.min(138, this.aimY));

    if (this.phase === 'intro') {
      if (this.timer > 0.25 && (input.firePressed || input.pointerTap)) {
        this.audio.playSfx('skeetReady');
        this.phase = 'ready';
        this.timer = 0;
        this.statusMsg = `STATION ${this.station + 1} - FIRE TO PULL!`;
      }
      return;
    }

    if (this.phase === 'ready') {
      if (this.timer > 0.35 && (input.firePressed || input.pointerTap)) {
        this.launchNextFromSequence();
      }
      return;
    }

    if (this.phase === 'pull') {
      // Allow tapping directly on a flying clay pigeon on touchscreen/mouse OR firing with joystick + FIRE!
      let triggerShot = input.firePressed;
      if (input.pointerTap && input.pointerTap.y < 168) {
        this.aimX = Math.max(18, Math.min(302, input.pointerTap.x));
        this.aimY = Math.max(14, Math.min(138, input.pointerTap.y));
        triggerShot = true;
      }

      if (triggerShot && this.shellsLeft > 0) {
        this.fireShot();
      }

      // Update flying clays & shatter animations
      let anyAlive = false;
      for (const c of this.clays) {
        if (c.hit) {
          c.shatterTimer += dt;
          if (c.shatterTimer < 0.36) anyAlive = true;
          continue;
        }
        if (!c.active) continue;
        c.t += dt / c.duration;
        if (c.t >= 1.0) {
          c.active = false;
        } else {
          anyAlive = true;
          // Parabolic flight from High House (left, x=18, y=94) or Low House (right, x=302, y=102)
          const startX = c.fromHigh ? 18 : 302;
          const endX = c.fromHigh ? 308 : 12;
          const startY = c.fromHigh ? 92 : 100;
          const endY = c.fromHigh ? 96 : 92;
          c.x = startX + (endX - startX) * c.t;
          const linY = startY + (endY - startY) * c.t;
          const arc = 4 * c.t * (1 - c.t) * (linY - c.peakY);
          c.y = linY - arc;
        }
      }

      if (!anyAlive) {
        this.phase = 'between';
        this.timer = 0;
      }
      return;
    }

    if (this.phase === 'between') {
      if (this.timer > 0.55) {
        if (this.targetsThrown >= 25 || this.seqIndex >= this.assets.rom.skeet.shotSequence.length) {
          this.phase = 'done';
          this.timer = 0;
          this.audio.playSfx('skeetOver');
          this.statusMsg = 'PUSH BUTTON TO EXIT SKEET SHOOTING';
        } else {
          this.phase = 'ready';
          this.timer = 0;
          this.statusMsg = `STATION ${this.station + 1} - FIRE TO PULL!`;
        }
      }
      return;
    }

    if (this.phase === 'done') {
      if (this.timer > 1.2 && (input.firePressed || input.pointerTap)) {
        this.onFinish({
          contestantId: this.contestant.id,
          value: this.hits,
          displayText: `${this.hits}/25`,
          newWorldRecord: this.hits > this.worldRecordHits,
        });
      }
    }
  }

  private launchNextFromSequence(): void {
    const seq = this.assets.rom.skeet.shotSequence;
    // Advance past any station-change markers (0x00)
    while (this.seqIndex < seq.length && seq[this.seqIndex] === 0) {
      this.seqIndex++;
      if (this.targetsThrown > 0 && this.station < 7) {
        this.station++;
        this.audio.playSfx('beep');
      }
    }
    if (this.seqIndex >= seq.length || this.targetsThrown >= 25) {
      this.phase = 'done';
      this.timer = 0;
      this.audio.playSfx('skeetOver');
      return;
    }

    const code = seq[this.seqIndex++];
    // ROM bitmask: bit 2 ($04) = High House, bit 1 ($02) = Low House, $06 = DOUBLE!
    this.clays = [];
    const speedFactor = this.station === 7 ? 0.85 : 1.0; // Station 8 center is quicker, just like Olympic Skeet!
    if (code & 0x04) {
      this.clays.push({
        active: true,
        hit: false,
        shatterTimer: 0,
        fromHigh: true,
        t: 0,
        duration: (1.55 + Math.random() * 0.2) * speedFactor,
        x: 18,
        y: 92,
        peakY: 28 + Math.random() * 20,
      });
      this.targetsThrown++;
    }
    if (code & 0x02) {
      this.clays.push({
        active: true,
        hit: false,
        shatterTimer: 0,
        fromHigh: false,
        t: 0,
        duration: (1.6 + Math.random() * 0.2) * speedFactor,
        x: 302,
        y: 100,
        peakY: 36 + Math.random() * 22,
      });
      this.targetsThrown++;
    }

    this.shellsLeft = 2;
    this.phase = 'pull';
    this.timer = 0;
    this.statusMsg =
      code === 6 ? `STATION ${this.station + 1}: DOUBLE!` : code === 4 ? `STATION ${this.station + 1}: HIGH HOUSE` : `STATION ${this.station + 1}: LOW HOUSE`;
  }

  private fireShot(): void {
    this.shellsLeft--;
    this.flashTimer = 0.09;
    this.audio.playSfx('shotgun');

    // Authentic shotgun spread check matching the 24x21 crosshair ring (~15px radius)
    let scored = false;
    for (const c of this.clays) {
      if (!c.active || c.hit) continue;
      const dist = Math.hypot(c.x - this.aimX, c.y - this.aimY);
      if (dist <= 16) {
        c.hit = true;
        c.active = false;
        c.shatterTimer = 0;
        this.hits++;
        scored = true;
        break; // One clay per shell (or tight spread)
      }
    }
    if (scored) {
      this.audio.playSfx('clayHit');
    }
  }

  private drawSkeetSprite(ctx: CanvasRenderingContext2D, idx: number, cx: number, cy: number): void {
    ctx.drawImage(this.assets.images.skeetSprites, idx * 24, 0, 24, 21, Math.round(cx - 12), Math.round(cy - 10), 24, 21);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 1. Real 320x200 Skeet Range Bitmap from Module H ($4000, green grass $67E8=$05)
    ctx.drawImage(this.assets.images.skeetBg, 0, 0);

    // 2. Highlight active shooting station on the semicircular field
    const [sx, sy] = this.STATIONS[this.station] ?? this.STATIONS[0];
    ctx.fillStyle = '#edf171';
    ctx.fillRect(sx - 5, sy - 2, 10, 4);
    ctx.fillStyle = '#813338';
    ctx.fillRect(sx - 3, sy - 8, 6, 6);

    // 3. Flying Clay Pigeons & Real 4-Frame ROM Shatter Animations
    for (const c of this.clays) {
      if (c.hit && c.shatterTimer < 0.36) {
        const frame = 4 + Math.min(3, Math.floor(c.shatterTimer / 0.09));
        this.drawSkeetSprite(ctx, frame, c.x, c.y);
      } else if (c.active) {
        // Alternate flat ($7597 = idx 2) & angled ($75BA = idx 3) clay sprite
        const sp = c.t < 0.35 || c.t > 0.65 ? 3 : 2;
        this.drawSkeetSprite(ctx, sp, c.x, c.y);
      }
    }

    // 4. Shotgun Muzzle Flash (real ROM sprite #1) & Crosshair Ring (real ROM sprite #0)
    if (this.flashTimer > 0) {
      this.drawSkeetSprite(ctx, 1, this.aimX, this.aimY);
    }
    this.drawSkeetSprite(ctx, 0, this.aimX, this.aimY);

    // 5. Authentic Bottom Black C64 HUD Bar (y=172..200) matching ROM $79E8-$7A40
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 172, 320, 28);

    const country = this.assets.rom.countries[this.contestant.countryId];
    ctx.drawImage(this.assets.images.flags, country.flagCol * 80, country.flagRow * 40, 80, 40, 6, 175, 18, 9);
    this.font.draw(ctx, this.contestant.name.slice(0, 9), 28, 176, '#75cec8', 1, 'left');
    this.font.draw(ctx, `TARGETS:${String(this.targetsThrown).padStart(2, '0')}`, 116, 176, '#ffffff', 1, 'left');
    this.font.draw(ctx, `HITS:${String(this.hits).padStart(2, '0')}`, 216, 176, '#edf171', 1, 'left');

    // Shells indicator (2 shells)
    for (let s = 0; s < 2; s++) {
      ctx.fillStyle = s < this.shellsLeft ? '#c46c71' : '#4a4a4a';
      ctx.fillRect(298 + s * 8, 176, 5, 8);
    }

    this.font.draw(ctx, this.statusMsg, 160, 189, '#a9ff9f', 1, 'center');

    // Intro overlay
    if (this.phase === 'intro') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.80)';
      ctx.fillRect(24, 34, 272, 122);
      ctx.strokeStyle = '#edf171';
      ctx.lineWidth = 2;
      ctx.strokeRect(25, 35, 270, 120);

      this.font.draw(ctx, 'SKEET SHOOTING', 160, 44, '#edf171', 1, 'center');
      this.font.draw(ctx, `SPIELER: ${this.contestant.name}`, 160, 58, '#75cec8', 1, 'center');
      this.font.draw(ctx, '8 STATIONEN - 25 TONTAUBEN', 160, 74, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'FIRE = PULL & SCHIESSEN', 160, 90, '#ffffff', 1, 'center');
      this.font.draw(ctx, 'JOYSTICK / KLICK = ZIELEN', 160, 104, '#a9ff9f', 1, 'center');
      this.font.draw(ctx, `WORLD RECORD: ${this.worldRecordHits} HITS`, 160, 120, '#edf171', 1, 'center');
      this.font.draw(ctx, 'PRESS FIRE / KLICK TO BEGIN', 160, 138, '#75cec8', 1, 'center');
    }
  }
}
