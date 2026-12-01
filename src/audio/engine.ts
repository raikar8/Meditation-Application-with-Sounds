/**
 * Nāda sound engine (Phase 1).
 *
 *   breath clock ─┬─► tanpura (4 strings, gentle swell with the breath)
 *                 ├─► singing bowl (struck at the start of an inhale)
 *                 ├─► temple bell (marks the start and end of a session)
 *                 └─► river bed (continuous)
 *        every source ─► spatial voice (HRTF, drifts with breath) ─┬─► dry ─┐
 *                                                                  └─► chamber reverb ─┴─► loudness guard ─► out
 *
 * Scheduling uses the standard Web Audio look-ahead pattern: a short timer looks
 * 0.4 s ahead and books every event on the audio clock, so timing never drifts.
 */
import { BreathClock, type BreathSettings, type BreathState } from './breath-clock';
import { holdAt, LEVEL_TIME_CONSTANT, LoudnessGuard } from './guard';
import { renderChamberIR } from './reverb';
import { SpatialVoice, type Placement, type SpatialMode } from './spatial';
import { CYCLE_REST, PLUCK_GAP, renderTanpuraString } from '../synth/tanpura';
import { BELL_PARTIALS, BOWL_PARTIALS, renderModal } from '../synth/modal';
import { renderRiver } from '../synth/river';
import { tanpuraStrings, type FirstString } from '../dsp/swara';
import { medianPitch, rms, yin, type PitchEstimate } from '../dsp/pitch';

export type Layer = 'tanpura' | 'bowl' | 'river';
export type EngineStatus = 'idle' | 'loading' | 'playing' | 'closing' | 'silence';

export interface EngineSettings {
  breath: BreathSettings;
  saHz: number;
  firstString: FirstString;
  /** strike the bowl every N breaths; 0 = never */
  bowlEvery: number;
  levels: Record<Layer, number>;
  reverb: number;
  volume: number;
  spatial: SpatialMode;
}

export const DEFAULT_SETTINGS: EngineSettings = {
  breath: { rate: 6, inhaleFraction: 0.4 },
  saHz: 138.59, // C♯3 · Kālī 1, a comfortable male tonic
  firstString: 'Pa',
  bowlEvery: 2,
  levels: { tanpura: 0.55, bowl: 0.4, river: 0.22 },
  reverb: 0.35,
  volume: 0.7,
  spatial: 'headphones',
};

/** Seconds of silence held at the end of every session before it is complete. */
export const CLOSING_SILENCE = 60;

const STRING_PLACES: Placement[] = [
  { azimuth: -28, elevation: 0, distance: 1.8 },
  { azimuth: -9, elevation: 0, distance: 1.7 },
  { azimuth: 9, elevation: 0, distance: 1.7 },
  { azimuth: 28, elevation: -5, distance: 1.9 },
];
const BOWL_PLACE: Placement = { azimuth: 0, elevation: -10, distance: 1.4 };
const BELL_PLACE: Placement = { azimuth: -40, elevation: 15, distance: 3.5 };
const RIVER_PLACES: Placement[] = [
  { azimuth: -115, elevation: -5, distance: 3 },
  { azimuth: 115, elevation: -5, distance: 3 },
];

export class NadaEngine {
  settings: EngineSettings;
  status: EngineStatus = 'idle';
  onStatus: (s: EngineStatus) => void = () => {};

  private ctx: AudioContext | null = null;
  private guard!: LoudnessGuard;
  private dry!: GainNode;
  private wetSend!: GainNode;
  private layerGain!: Record<Layer, GainNode>;
  private tanpuraSwell!: GainNode;
  private bellGain!: GainNode;
  private stringVoices: SpatialVoice[] = [];
  private bowlVoice!: SpatialVoice;
  private bellVoice!: SpatialVoice;
  private riverVoices: SpatialVoice[] = [];

  private stringBuffers: AudioBuffer[] = [];
  private bowlBuffer: AudioBuffer | null = null;
  private bellBuffer: AudioBuffer | null = null;
  private riverSource: AudioBufferSourceNode | null = null;

  private clock: BreathClock | null = null;
  private timer: number | undefined;
  private nextPluck = 0;
  private pluckIndex = 0;
  private scheduledUntil = 0;
  private inhaleCount = 0;
  private sessionEnd = Infinity;
  private closingAt = 0;
  private live: AudioScheduledSourceNode[] = [];
  /** increments on every start, so a late timer from an old session never touches a new one */
  private session = 0;

  constructor(settings: EngineSettings = DEFAULT_SETTINGS) {
    this.settings = structuredClone(settings);
  }

  get audioTime(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private setStatus(s: EngineStatus) {
    this.status = s;
    this.onStatus(s);
  }

  /** Build the graph and render all sounds. Must be called from a user gesture. */
  async prepare(): Promise<void> {
    if (this.ctx) return;
    this.setStatus('loading');
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    this.guard = new LoudnessGuard(ctx);
    this.guard.setVolume(this.settings.volume);
    this.guard.setMono(this.settings.spatial === 'speaker');

    this.dry = ctx.createGain();
    this.wetSend = ctx.createGain();
    this.wetSend.gain.value = this.settings.reverb;
    const convolver = ctx.createConvolver();
    convolver.normalize = false;
    convolver.buffer = await renderChamberIR(ctx.sampleRate);
    const wetTrim = ctx.createGain();
    wetTrim.gain.value = 0.25;
    this.dry.connect(this.guard.input);
    this.wetSend.connect(convolver).connect(wetTrim).connect(this.guard.input);

    const mix = ctx.createGain();
    mix.connect(this.dry);
    mix.connect(this.wetSend);

    this.layerGain = {
      tanpura: ctx.createGain(),
      bowl: ctx.createGain(),
      river: ctx.createGain(),
    };
    for (const layer of Object.keys(this.layerGain) as Layer[]) {
      this.layerGain[layer].gain.value = this.settings.levels[layer];
    }
    this.tanpuraSwell = ctx.createGain();
    this.tanpuraSwell.connect(this.layerGain.tanpura).connect(mix);
    this.layerGain.bowl.connect(mix);
    this.layerGain.river.connect(mix);
    this.bellGain = ctx.createGain();
    this.bellGain.gain.value = 0.35;
    this.bellGain.connect(mix);

    this.stringVoices = STRING_PLACES.map((p) => {
      const v = new SpatialVoice(ctx, p);
      v.output.connect(this.tanpuraSwell);
      return v;
    });
    this.bowlVoice = new SpatialVoice(ctx, BOWL_PLACE);
    this.bowlVoice.output.connect(this.layerGain.bowl);
    this.bellVoice = new SpatialVoice(ctx, BELL_PLACE);
    this.bellVoice.output.connect(this.bellGain);
    this.riverVoices = RIVER_PLACES.map((p) => {
      const v = new SpatialVoice(ctx, p);
      v.output.connect(this.layerGain.river);
      return v;
    });
    this.applySpatialMode();

    await this.renderTonalBuffers();
    const sr = ctx.sampleRate;
    this.bellBuffer = this.toBuffer([renderModal(1046.5, BELL_PARTIALS, sr, { seconds: 8, attackMs: 14, seed: 5 })]);
    this.riverSource = null;
    this.riverBuffer = this.toBuffer(renderRiver(sr));
    this.setStatus('idle');
  }

  private riverBuffer: AudioBuffer | null = null;

  private toBuffer(channels: Float32Array[]): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
    channels.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    return buf;
  }

  /** (Re)render the tuned sounds: tanpura strings and bowl follow Sa. */
  private async renderTonalBuffers(): Promise<void> {
    const sr = this.ctx!.sampleRate;
    const freqs = tanpuraStrings(this.settings.saHz, this.settings.firstString);
    // the two middle Sa strings are tuned a hair apart, as real strings are
    const detune = [1, 1, 1.0012, 1];
    const buffers: AudioBuffer[] = [];
    for (let i = 0; i < freqs.length; i++) {
      // yield to the UI between strings
      await new Promise((r) => setTimeout(r, 0));
      buffers.push(this.toBuffer([renderTanpuraString(freqs[i] * detune[i], sr, { seed: 17 + i })]));
    }
    this.stringBuffers = buffers;
    await new Promise((r) => setTimeout(r, 0));
    this.bowlBuffer = this.toBuffer([
      renderModal(this.settings.saHz * 4, BOWL_PARTIALS, sr, { seconds: 26, attackMs: 22, seed: 9 }),
    ]);
  }

  async start(sessionMinutes: number | null): Promise<void> {
    await this.prepare();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') await ctx.resume();
    if (this.status === 'playing') return;
    this.stopSources();
    this.session++;

    const t0 = ctx.currentTime + 0.25;
    this.clock = new BreathClock(this.settings.breath, t0 + 1.5);
    this.nextPluck = t0 + 2;
    this.pluckIndex = 0;
    this.scheduledUntil = t0;
    this.inhaleCount = 0;
    this.sessionEnd = sessionMinutes ? t0 + sessionMinutes * 60 : Infinity;

    this.guard.fadeTo(1, 6, t0);
    this.playOnce(this.bellBuffer, this.bellVoice.input, t0 + 0.2, 1);

    const river = ctx.createBufferSource();
    river.buffer = this.riverBuffer;
    river.loop = true;
    const split = ctx.createChannelSplitter(2);
    river.connect(split);
    split.connect(this.riverVoices[0].input, 0);
    split.connect(this.riverVoices[1].input, 1);
    river.start(t0);
    this.riverSource = river;

    this.setStatus('playing');
    this.timer = window.setInterval(() => this.tick(), 50);
    this.tick();
  }

  /** Begin the closing: a last bell, a long fade, then held silence. */
  close(): void {
    if (!this.ctx || this.status !== 'playing') return;
    const t = this.ctx.currentTime;
    this.setStatus('closing');
    this.closingAt = t;
    this.playOnce(this.bellBuffer, this.bellVoice.input, t + 0.1, 1);
    this.guard.fadeTo(0, 12, t + 1.5);
    const id = this.session;
    window.setTimeout(() => {
      if (id !== this.session) return;
      this.stopSources();
      if (this.status === 'closing') this.setStatus('silence');
    }, 14000);
  }

  /** Immediate but still gentle stop (3 s fade). */
  stop(): void {
    if (!this.ctx) return;
    this.guard.fadeTo(0, 3);
    const id = this.session;
    window.clearInterval(this.timer);
    window.setTimeout(() => {
      if (id === this.session) this.stopSources();
    }, 3500);
    this.setStatus('idle');
  }

  finishSilence(): void {
    if (this.status === 'silence') this.setStatus('idle');
  }

  private stopSources() {
    window.clearInterval(this.timer);
    this.timer = undefined;
    const t = this.ctx?.currentTime ?? 0;
    for (const s of this.live) {
      try {
        s.stop(t + 0.05);
      } catch {
        /* already stopped */
      }
    }
    this.live = [];
    try {
      this.riverSource?.stop(t + 0.05);
    } catch {
      /* already stopped */
    }
    this.riverSource = null;
  }

  /** Seconds remaining in the session, or null for an open session. */
  remaining(): number | null {
    if (!this.ctx || !isFinite(this.sessionEnd)) return null;
    return Math.max(0, this.sessionEnd - this.ctx.currentTime);
  }

  silenceElapsed(): number {
    if (!this.ctx) return 0;
    return this.ctx.currentTime - this.closingAt;
  }

  breathState(): BreathState | null {
    if (!this.ctx || !this.clock) return null;
    return this.clock.stateAt(this.ctx.currentTime);
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.clock || this.status !== 'playing') return;
    const now = ctx.currentTime;
    const horizon = now + 0.4;

    if (now >= this.sessionEnd) {
      this.close();
      return;
    }

    // tanpura: Pa – Sa – Sa – low Sa, then a rest, forever
    while (this.nextPluck < horizon) {
      const i = this.pluckIndex % 4;
      this.playOnce(this.stringBuffers[i], this.stringVoices[i].input, this.nextPluck, i === 3 ? 0.95 : 0.8);
      this.pluckIndex++;
      this.nextPluck += i === 3 ? PLUCK_GAP + CYCLE_REST : PLUCK_GAP;
    }

    // breath events
    for (const b of this.clock.boundariesBetween(this.scheduledUntil, horizon)) {
      const swell = this.tanpuraSwell.gain;
      holdAt(swell, b.time);
      swell.setTargetAtTime(b.name === 'inhale' ? 1.0 : 0.84, b.time, 1.0); // ≈ 1.5 dB swell
      for (const v of [...this.stringVoices, this.bowlVoice, ...this.riverVoices]) v.breathe(b.name, b.time);
      if (b.name === 'inhale') {
        const every = this.settings.bowlEvery;
        if (every > 0 && this.inhaleCount % every === 0) {
          this.playOnce(this.bowlBuffer, this.bowlVoice.input, b.time, 1);
        }
        this.inhaleCount++;
      }
    }
    this.scheduledUntil = horizon;
    this.clock.stateAt(now); // let pending rate changes take effect at boundaries
  }

  private playOnce(buffer: AudioBuffer | null, dest: AudioNode, when: number, gain: number) {
    if (!buffer || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest);
    src.start(when);
    this.live.push(src);
    src.onended = () => {
      this.live = this.live.filter((s) => s !== src);
      g.disconnect();
    };
  }

  // ---- live setters (all changes glide) ----

  setBreath(b: BreathSettings): void {
    this.settings.breath = b;
    this.clock?.update(b);
  }

  setLevel(layer: Layer, v: number): void {
    this.settings.levels[layer] = v;
    if (this.ctx) this.layerGain[layer].gain.setTargetAtTime(v, this.ctx.currentTime, LEVEL_TIME_CONSTANT);
  }

  setReverb(v: number): void {
    this.settings.reverb = v;
    if (this.ctx) this.wetSend.gain.setTargetAtTime(v, this.ctx.currentTime, LEVEL_TIME_CONSTANT);
  }

  setVolume(v: number): void {
    this.settings.volume = v;
    if (this.ctx) this.guard.setVolume(v);
  }

  setBowlEvery(n: number): void {
    this.settings.bowlEvery = n;
  }

  setSpatial(mode: SpatialMode): void {
    this.settings.spatial = mode;
    if (this.ctx) {
      this.applySpatialMode();
      this.guard.setMono(mode === 'speaker');
    }
  }

  private applySpatialMode() {
    for (const v of [...this.stringVoices, this.bowlVoice, this.bellVoice, ...this.riverVoices]) {
      v.setMode(this.settings.spatial);
    }
  }

  async setTuning(saHz: number, first: FirstString): Promise<void> {
    this.settings.saHz = saHz;
    this.settings.firstString = first;
    if (this.ctx) await this.renderTonalBuffers();
  }

  /**
   * Listen to the user's hum for `seconds` and return its median pitch in Hz,
   * or null if no steady hum was heard.
   */
  async listenForHum(seconds = 3, onLevel?: (level: number) => void): Promise<number | null> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = this.ctx ?? new AudioContext();
    const owned = !this.ctx;
    if (ctx.state !== 'running') await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    src.connect(analyser);
    const frame = new Float32Array(analyser.fftSize);
    const estimates: PitchEstimate[] = [];
    const endAt = performance.now() + seconds * 1000;
    await new Promise<void>((resolve) => {
      const id = window.setInterval(() => {
        analyser.getFloatTimeDomainData(frame);
        const level = rms(frame);
        onLevel?.(Math.min(1, level * 8));
        if (level > 0.01) {
          const e = yin(frame, ctx.sampleRate, 70, 500);
          if (e) estimates.push(e);
        }
        if (performance.now() >= endAt) {
          window.clearInterval(id);
          resolve();
        }
      }, 60);
    });
    src.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    if (owned) await ctx.close();
    return medianPitch(estimates);
  }
}
