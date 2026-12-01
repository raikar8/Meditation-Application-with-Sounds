/**
 * Breath clock — the single timing source for every sound and visual in Nāda.
 *
 * Evidence: breathing near 6/min (0.1 Hz) maximises baroreflex resonance, and the
 * personal resonance rate lies between ~4.5 and 6.5 breaths/min (Lehrer & Gevirtz 2014;
 * Shaffer & Meehan 2020). The inhale:exhale ratio matters far less than the rate
 * (Meehan & Shaffer 2024 found no HRV difference between 1:1 and 1:2), so it is a
 * comfort setting, not a "therapy" setting.
 *
 * All functions here are pure so they can be unit-tested without an AudioContext.
 */

export const MIN_RATE = 4.5;
export const MAX_RATE = 7;

export interface BreathSettings {
  /** breaths per minute */
  rate: number;
  /** fraction of the cycle spent inhaling, 0.3–0.5 (0.5 = 1:1, 0.4 = 2:3, 0.333 = 1:2) */
  inhaleFraction: number;
}

export type BreathPhaseName = 'inhale' | 'exhale';

export interface BreathState {
  /** number of whole breaths completed since the clock started */
  count: number;
  /** position within the current breath, 0 ≤ phase < 1 */
  phase: number;
  name: BreathPhaseName;
  /** 0 = fully exhaled, 1 = fully inhaled; smooth (raised-cosine) so visuals never jerk */
  openness: number;
  /** seconds left in the current inhale or exhale */
  secondsLeftInPhase: number;
}

export function clampSettings(s: BreathSettings): BreathSettings {
  return {
    rate: Math.min(MAX_RATE, Math.max(MIN_RATE, s.rate)),
    inhaleFraction: Math.min(0.5, Math.max(0.3, s.inhaleFraction)),
  };
}

export function periodSeconds(rate: number): number {
  return 60 / rate;
}

/** Raised-cosine openness curve: eases in and out of every turn of the breath. */
export function openness(phase: number, inhaleFraction: number): number {
  if (phase < inhaleFraction) {
    return 0.5 - 0.5 * Math.cos((Math.PI * phase) / inhaleFraction);
  }
  const p = (phase - inhaleFraction) / (1 - inhaleFraction);
  return 0.5 + 0.5 * Math.cos(Math.PI * p);
}

/**
 * A breath clock whose rate can change at any time without a jump:
 * a new rate only takes effect at the start of the next breath.
 */
export class BreathClock {
  private settings: BreathSettings;
  private pending: BreathSettings | null = null;
  /** time (s) at which the current breath started */
  private breathStart: number;
  private completed = 0;

  constructor(settings: BreathSettings, startTime: number) {
    this.settings = clampSettings(settings);
    this.breathStart = startTime;
  }

  get current(): BreathSettings {
    return this.settings;
  }

  /** Queue new settings; they apply from the next breath boundary. */
  update(settings: BreathSettings): void {
    this.pending = clampSettings(settings);
  }

  /** Advance internal bookkeeping up to time t and return the state at t. */
  stateAt(t: number): BreathState {
    let period = periodSeconds(this.settings.rate);
    while (t - this.breathStart >= period) {
      this.breathStart += period;
      this.completed += 1;
      if (this.pending) {
        this.settings = this.pending;
        this.pending = null;
      }
      period = periodSeconds(this.settings.rate);
    }
    const elapsed = Math.max(0, t - this.breathStart);
    const phase = elapsed / period;
    const fi = this.settings.inhaleFraction;
    const name: BreathPhaseName = phase < fi ? 'inhale' : 'exhale';
    const phaseEnd = name === 'inhale' ? fi * period : period;
    return {
      count: this.completed,
      phase,
      name,
      openness: openness(phase, fi),
      secondsLeftInPhase: phaseEnd - elapsed,
    };
  }

  /**
   * Times of the upcoming phase boundaries (inhale starts and exhale starts) in the
   * window [from, to), assuming no settings change. Used by the audio scheduler.
   */
  boundariesBetween(from: number, to: number): { time: number; name: BreathPhaseName }[] {
    const out: { time: number; name: BreathPhaseName }[] = [];
    // work on a copy so lookahead never mutates the live clock
    let start = this.breathStart;
    let s = this.settings;
    let pending = this.pending;
    let guard = 0;
    while (start < to && guard++ < 64) {
      const period = periodSeconds(s.rate);
      const exhaleAt = start + s.inhaleFraction * period;
      if (start >= from && start < to) out.push({ time: start, name: 'inhale' });
      if (exhaleAt >= from && exhaleAt < to) out.push({ time: exhaleAt, name: 'exhale' });
      start += period;
      if (pending) {
        s = pending;
        pending = null;
      }
    }
    return out;
  }
}
