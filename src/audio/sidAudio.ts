import type { RawSidTrack, RomData, SidSong, SkeetSfxEntry } from '../types';

/**
 * Authentic 3-Voice Commodore 64 SID 6581 Web Audio Engine.
 * Plays exact 1984/1985 Epyx Opening Fanfares, all 18 National Anthems,
 * and real 50Hz captured SID register streams from all 15 library ROMs!
 */
export class SidAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private pulseWave: PeriodicWave | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private romData: RomData | null = null;
  private librarySids: Record<string, RawSidTrack> = {};

  private enabled = true;
  private activeSongToken = 0;
  private activeTimers: number[] = [];
  private activeNodes: Set<AudioScheduledSourceNode> = new Set();

  public setRomData(data: RomData): void {
    this.romData = data;
  }

  public setLibrarySids(sids: Record<string, RawSidTrack>): void {
    this.librarySids = sids;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.stopMusic();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(on ? 0.28 : 0, this.ctx.currentTime, 0.015);
    }
  }

  /** Must be called inside a user gesture to unlock browser AudioContext */
  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.28 : 0;

      // Subtle lowpass filter mimicking warm 6581 SID output character
      const warmth = this.ctx.createBiquadFilter();
      warmth.type = 'lowpass';
      warmth.frequency.value = 6200;
      warmth.Q.value = 0.7;

      this.masterGain.connect(warmth);
      warmth.connect(this.ctx.destination);

      this.pulseWave = this.createPulseWave(this.ctx, 0.25); // Matches ROM $D403/$D40A/$D411 = $0400 (25% pulse width)
      this.noiseBuffer = this.createSidNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createPulseWave(ctx: AudioContext, duty: number): PeriodicWave {
    const harmonics = 32;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      // Fourier series of pulse wave with given duty cycle
      const coeff = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
      imag[n] = coeff;
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  private createSidNoiseBuffer(ctx: AudioContext): AudioBuffer {
    // 23-bit LFSR mimicking C64 SID noise generator
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lfsr = 0x7ffff8;
    for (let i = 0; i < len; i++) {
      if ((i & 3) === 0) {
        const bit = ((lfsr >> 22) ^ (lfsr >> 17)) & 1;
        lfsr = ((lfsr << 1) | bit) & 0x7fffff;
      }
      data[i] = ((lfsr & 0xff) / 127.5) - 1;
    }
    return buf;
  }

  public stopMusic(): void {
    this.activeSongToken++;
    for (const id of this.activeTimers) {
      window.clearTimeout(id);
    }
    this.activeTimers = [];
    for (const node of this.activeNodes) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    this.activeNodes.clear();
  }

  public playOpeningSong(index = 0, onComplete?: () => void): void {
    if (!this.romData) return;
    const song = this.romData.openingSongs[index] ?? this.romData.openingSongs[0];
    if (song) {
      this.playSidSong(song, false, onComplete);
    }
  }

  public playWinterOpeningSong(index = 0, onComplete?: () => void): void {
    if (!this.romData) return;
    const song = this.romData.winterOpeningSongs?.[index] ?? this.romData.openingSongs[0];
    if (song) {
      this.playSidSong(song, false, onComplete);
    }
  }

  public playAnthem(countryId: number, maxSeconds?: number): void {
    if (!this.romData) return;
    const country = this.romData.countries[countryId];
    if (!country) return;
    const song = this.romData.anthems[String(country.anthemSong)];
    if (!song) return;
    this.playSidSong(song, false, undefined, maxSeconds);
  }

  /** Play a real 50Hz captured SID register recording from the unpacked C64 library ROMs */
  public playLibrarySid(slug: string, loop = true): void {
    const track = this.librarySids[slug];
    if (!track || track.ev.length < 4) return;
    this.stopMusic();
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const token = this.activeSongToken;
    const ctx = this.ctx;
    const frameSec = 1 / (track.fps || 50);
    const startWall = ctx.currentTime + 0.04;

    // Group contiguous gated segments per voice and schedule crisp 6581 voices!
    const activeNote: ({ startF: number; hz: number; wave: number } | null)[] = [null, null, null];
    const waveMap = ['sawtooth', 'triangle', 'sawtooth', 'pulse', 'noise'];
    const adsr = { attack: 0.006, decay: 0.04, sustain: 0.65, release: 0.05 };

    const flushVoice = (v: number, endF: number) => {
      const n = activeNote[v];
      if (!n || n.hz <= 0) return;
      const dur = Math.max(0.035, (endF - n.startF) * frameSec);
      const t0 = startWall + n.startF * frameSec;
      if (n.wave === 4) {
        this.triggerNoiseBurst(t0, Math.min(0.18, dur), Math.max(300, n.hz * 2.5), 0.16);
      } else {
        this.scheduleVoice(n.hz, waveMap[n.wave] ?? 'pulse', t0, dur, adsr, v === 0 ? 0.2 : 0.17);
      }
      activeNote[v] = null;
    };

    for (const [f, v, hz, wave, gate] of track.ev) {
      if (v < 0 || v > 2) continue;
      if (gate === 0 || hz <= 0) {
        flushVoice(v, f);
      } else {
        flushVoice(v, f);
        activeNote[v] = { startF: f, hz, wave };
      }
    }
    for (let v = 0; v < 3; v++) flushVoice(v, track.frames);

    const totalMs = Math.max(500, track.frames * frameSec * 1000);
    if (loop) {
      const tid = window.setTimeout(() => {
        if (token !== this.activeSongToken) return;
        this.playLibrarySid(slug, true);
      }, totalMs);
      this.activeTimers.push(tid);
    }
  }

  public playSidSong(song: SidSong, loop = false, onComplete?: () => void, maxSeconds?: number): void {
    this.stopMusic();
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const token = this.activeSongToken;
    const ctx = this.ctx;
    const frameSec = 1 / 60; // Exact NTSC 60Hz ROM timing verified from frequency table ($070C = 109.97 Hz = A2)
    let cursor = ctx.currentTime + 0.04;
    const startWall = cursor;

    for (const step of song.steps) {
      const durSec = Math.max(0.05, step.d * frameSec);
      if (maxSeconds !== undefined && cursor - startWall >= maxSeconds) {
        break;
      }
      // Exact ROM behavior ($7A94: CMP #$05 -> gate off 5 frames before step ends)
      const gateSec = Math.max(0.03, (step.d - 5) * frameSec);

      for (let v = 0; v < 3; v++) {
        const hz = step.f[v];
        if (hz <= 0) continue;
        this.scheduleVoice(hz, song.waveforms[v], cursor, gateSec, song.adsr, v === 2 ? 0.24 : 0.28);
      }
      cursor += durSec;
    }

    const totalMs = Math.max(50, (cursor - ctx.currentTime) * 1000);
    const tid = window.setTimeout(() => {
      if (token !== this.activeSongToken) return;
      if (loop) {
        this.playSidSong(song, true, onComplete, maxSeconds);
      } else if (onComplete) {
        onComplete();
      }
    }, totalMs);
    this.activeTimers.push(tid);
  }

  private scheduleVoice(
    hz: number,
    waveform: string,
    startTime: number,
    gateDur: number,
    adsr: SidSong['adsr'],
    peakGain: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (waveform === 'pulse' && this.pulseWave) {
      osc.setPeriodicWave(this.pulseWave);
    } else if (waveform === 'sawtooth' || waveform === 'triangle' || waveform === 'square') {
      osc.type = waveform;
    } else {
      osc.type = 'sawtooth';
    }
    osc.frequency.setValueAtTime(hz, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + adsr.attack);
    env.gain.linearRampToValueAtTime(peakGain * adsr.sustain, startTime + adsr.attack + adsr.decay);
    env.gain.setValueAtTime(peakGain * adsr.sustain, startTime + gateDur);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + gateDur + adsr.release);

    osc.connect(env);
    env.connect(this.masterGain);
    this.activeNodes.add(osc);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      osc.disconnect();
      env.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + gateDur + adsr.release + 0.02);
  }

  /** Play exact Skeet Shooting ROM SFX table ($7C92 / $7C96 / $7CB3) */
  private playSkeetTable(entries: SkeetSfxEntry[], wave: 'noise' | 'sawtooth'): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.005;
    for (const e of entries) {
      const dur = Math.max(0.03, e.frames / 60);
      if (wave === 'noise') {
        this.triggerNoiseBurst(t, dur, Math.max(220, e.hz * 3.5), 0.7);
      } else {
        this.scheduleVoice(e.hz, 'sawtooth', t, dur * 0.88, { attack: 0.004, decay: 0.02, sustain: 0.7, release: 0.04 }, 0.34);
      }
      t += dur;
    }
  }

  private triggerNoiseBurst(startTime: number, dur: number, filterHz: number, gainLevel: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, filterHz * 0.35), startTime + dur);
    filter.Q.value = 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gainLevel, startTime);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  public playSfx(
    name:
      | 'click'
      | 'diskSeek'
      | 'gunshot'
      | 'shotgun'
      | 'clayHit'
      | 'skeetReady'
      | 'skeetOver'
      | 'falseStart'
      | 'step'
      | 'polePlant'
      | 'cheer'
      | 'fail'
      | 'beep'
      | 'splash'
      | 'rifle'
      | 'ski'
      | 'ice'
  ): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    switch (name) {
      case 'shotgun':
        if (this.romData?.skeet.sfx.shotgun.length) {
          this.playSkeetTable(this.romData.skeet.sfx.shotgun, 'noise');
        } else {
          this.triggerNoiseBurst(now, 0.35, 950, 0.75);
        }
        break;
      case 'skeetReady':
        if (this.romData?.skeet.sfx.readyFanfare.length) {
          this.playSkeetTable(this.romData.skeet.sfx.readyFanfare, 'sawtooth');
        }
        break;
      case 'skeetOver':
        if (this.romData?.skeet.sfx.roundOver.length) {
          this.playSkeetTable(this.romData.skeet.sfx.roundOver, 'sawtooth');
        }
        break;
      case 'clayHit':
        this.triggerNoiseBurst(now, 0.14, 2400, 0.45);
        this.scheduleVoice(660, 'pulse', now + 0.02, 0.06, { attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.03 }, 0.28);
        this.scheduleVoice(990, 'pulse', now + 0.08, 0.08, { attack: 0.002, decay: 0.02, sustain: 0.6, release: 0.04 }, 0.28);
        break;
      case 'gunshot':
        this.triggerNoiseBurst(now, 0.26, 1400, 0.85);
        break;
      case 'rifle':
        this.triggerNoiseBurst(now, 0.12, 2200, 0.65);
        break;
      case 'splash':
        this.triggerNoiseBurst(now, 0.32, 780, 0.52);
        this.triggerNoiseBurst(now + 0.06, 0.28, 420, 0.38);
        break;
      case 'ski':
        this.triggerNoiseBurst(now, 0.08, 1600, 0.16);
        break;
      case 'ice':
        this.triggerNoiseBurst(now, 0.06, 3200, 0.14);
        break;
      case 'falseStart':
        this.scheduleVoice(140, 'sawtooth', now, 0.22, { attack: 0.005, decay: 0.03, sustain: 0.8, release: 0.05 }, 0.45);
        this.scheduleVoice(110, 'sawtooth', now + 0.24, 0.34, { attack: 0.005, decay: 0.03, sustain: 0.8, release: 0.08 }, 0.45);
        break;
      case 'step':
        this.triggerNoiseBurst(now, 0.035, 520, 0.16);
        break;
      case 'polePlant':
        this.scheduleVoice(190, 'triangle', now, 0.09, { attack: 0.003, decay: 0.04, sustain: 0.5, release: 0.04 }, 0.42);
        this.scheduleVoice(310, 'pulse', now + 0.05, 0.12, { attack: 0.005, decay: 0.05, sustain: 0.4, release: 0.06 }, 0.26);
        break;
      case 'cheer':
        this.triggerNoiseBurst(now, 0.9, 1100, 0.34);
        this.scheduleVoice(523.25, 'pulse', now, 0.1, { attack: 0.005, decay: 0.02, sustain: 0.6, release: 0.04 }, 0.25);
        this.scheduleVoice(659.25, 'pulse', now + 0.11, 0.1, { attack: 0.005, decay: 0.02, sustain: 0.6, release: 0.04 }, 0.25);
        this.scheduleVoice(783.99, 'pulse', now + 0.22, 0.24, { attack: 0.005, decay: 0.02, sustain: 0.7, release: 0.12 }, 0.28);
        break;
      case 'fail':
        this.scheduleVoice(220, 'sawtooth', now, 0.14, { attack: 0.005, decay: 0.03, sustain: 0.7, release: 0.05 }, 0.32);
        this.scheduleVoice(165, 'sawtooth', now + 0.16, 0.28, { attack: 0.005, decay: 0.03, sustain: 0.7, release: 0.1 }, 0.32);
        break;
      case 'beep':
        this.scheduleVoice(880, 'pulse', now, 0.07, { attack: 0.002, decay: 0.01, sustain: 0.7, release: 0.02 }, 0.22);
        break;
      case 'click':
        this.scheduleVoice(520, 'pulse', now, 0.025, { attack: 0.001, decay: 0.01, sustain: 0.5, release: 0.01 }, 0.18);
        break;
      case 'diskSeek':
        this.triggerNoiseBurst(now, 0.022, 320, 0.12);
        break;
    }
  }
}
