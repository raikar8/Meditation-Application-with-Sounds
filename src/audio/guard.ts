/**
 * Loudness guard — the last stage before the headphones.
 *
 * Crescendos raise blood pressure and heart rate; silence lowers them below baseline
 * (Bernardi et al. 2006, 2009). So every level change here is a slow glide, peaks are
 * limited, and the output can be folded to mono for a single speaker.
 */

/** Gentlest allowed glide for any user-facing level change (time constant, s). */
export const LEVEL_TIME_CONSTANT = 0.6;

/** Max rate of a level rise implied by a time constant, in dB/s, for a step of `stepDb`. */
export function maxRiseDbPerSecond(stepDb: number, timeConstant: number): number {
  // a first-order glide's steepest slope is at its start: step / tau
  return stepDb / timeConstant;
}

export class LoudnessGuard {
  readonly input: GainNode;
  private limiter: DynamicsCompressorNode;
  private volume: GainNode;
  private fader: GainNode;
  private mono: GainNode;
  private stereoOut: GainNode;

  constructor(private ctx: AudioContext) {
    this.input = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.005;
    this.limiter.release.value = 0.4;
    this.volume = ctx.createGain();
    this.volume.gain.value = 0.7;
    this.fader = ctx.createGain();
    this.fader.gain.value = 0;

    // two parallel outputs; only one is audible at a time
    this.stereoOut = ctx.createGain();
    this.mono = ctx.createGain();
    this.mono.channelCount = 1;
    this.mono.channelCountMode = 'explicit';
    this.mono.channelInterpretation = 'speakers';
    this.mono.gain.value = 0;

    this.input.connect(this.limiter).connect(this.volume).connect(this.fader);
    this.fader.connect(this.stereoOut).connect(ctx.destination);
    this.fader.connect(this.mono).connect(ctx.destination);
  }

  setVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v));
    this.volume.gain.setTargetAtTime(clamped, this.ctx.currentTime, LEVEL_TIME_CONSTANT);
  }

  setMono(mono: boolean): void {
    const t = this.ctx.currentTime;
    this.mono.gain.setTargetAtTime(mono ? 1 : 0, t, 0.3);
    this.stereoOut.gain.setTargetAtTime(mono ? 0 : 1, t, 0.3);
  }

  /** Fade the whole mix in or out over roughly `seconds`. */
  fadeTo(level: number, seconds: number, when = this.ctx.currentTime): void {
    holdAt(this.fader.gain, when);
    this.fader.gain.setTargetAtTime(level, when, seconds / 4);
  }
}

/** Freeze a param at its current value from `when`, so a new glide starts smoothly. */
export function holdAt(param: AudioParam, when: number): void {
  const p = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (typeof p.cancelAndHoldAtTime === 'function') {
    p.cancelAndHoldAtTime(when);
  } else {
    param.cancelScheduledValues(when);
    param.setValueAtTime(param.value, when);
  }
}
