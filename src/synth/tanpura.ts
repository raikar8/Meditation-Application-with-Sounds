/**
 * Tanpura string synthesis.
 *
 * A tanpura's buzzing brightness comes from the jawari bridge: the string grazes a
 * curved bridge, which pumps energy into high harmonics; as the pluck decays the
 * grazing point moves and the emphasised harmonics sweep downwards (Raman 1921;
 * van Walstijn et al. 2014). We model this spectrally:
 *
 *   amp_n(t) = (1/n) · e^(−t/τ_n) · [1 + J · exp(−(n − c(t))² / 2σ²)]
 *   c(t)     = c_end + (c_start − c_end) · e^(−t/τ_sweep)
 *
 * i.e. a harmonic series with a moving spectral peak ("formant") that glides from
 * around the 24th harmonic down to the 7th. Additive synthesis with recursive
 * oscillators keeps it cheap enough for phones.
 */
import { fadeIn, fadeOut, normalise, rng } from './util';

export interface TanpuraStringOptions {
  seconds?: number;
  /** overall string sustain time constant, s */
  sustain?: number;
  /** jawari emphasis depth */
  jawari?: number;
  seed?: number;
}

export function renderTanpuraString(
  f0: number,
  sampleRate: number,
  opts: TanpuraStringOptions = {},
): Float32Array {
  const seconds = opts.seconds ?? 8;
  const sustain = opts.sustain ?? 3.2;
  const J = opts.jawari ?? 4;
  const random = rng(opts.seed ?? 7);

  const N = Math.max(1, Math.min(40, Math.floor(Math.min(9000, sampleRate * 0.45) / f0)));
  const len = Math.floor(seconds * sampleRate);
  const out = new Float32Array(len);

  const cStart = Math.min(24, N);
  const cEnd = Math.min(7, N);
  const tauSweep = 1.7;
  const sigma = 3;
  const BLOCK = 128;

  // recursive (rotation) oscillators: one complex phasor per harmonic
  const cosW = new Float64Array(N);
  const sinW = new Float64Array(N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const tau = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const n = k + 1;
    const w = (2 * Math.PI * f0 * n) / sampleRate;
    cosW[k] = Math.cos(w);
    sinW[k] = Math.sin(w);
    const ph = random() * 2 * Math.PI;
    re[k] = Math.cos(ph);
    im[k] = Math.sin(ph);
    tau[k] = sustain / (1 + 0.05 * (n - 1));
  }

  const ampAt = (k: number, t: number): number => {
    const n = k + 1;
    const c = cEnd + (cStart - cEnd) * Math.exp(-t / tauSweep);
    const jaw = 1 + J * Math.exp(-((n - c) * (n - c)) / (2 * sigma * sigma));
    return (1 / n) * Math.exp(-t / tau[k]) * jaw;
  };

  const a0 = new Float64Array(N);
  const a1 = new Float64Array(N);
  for (let start = 0; start < len; start += BLOCK) {
    const end = Math.min(len, start + BLOCK);
    const t0 = start / sampleRate;
    const t1 = end / sampleRate;
    for (let k = 0; k < N; k++) {
      a0[k] = ampAt(k, t0);
      a1[k] = ampAt(k, t1);
    }
    const span = end - start;
    for (let i = start; i < end; i++) {
      const frac = (i - start) / span;
      let s = 0;
      for (let k = 0; k < N; k++) {
        // advance phasor
        const r = re[k] * cosW[k] - im[k] * sinW[k];
        const m = re[k] * sinW[k] + im[k] * cosW[k];
        re[k] = r;
        im[k] = m;
        s += im[k] * (a0[k] + (a1[k] - a0[k]) * frac);
      }
      out[i] = s;
    }
    // renormalise phasors occasionally to stop numerical drift
    for (let k = 0; k < N; k++) {
      const g = 1 / Math.hypot(re[k], im[k]);
      re[k] *= g;
      im[k] *= g;
    }
  }

  fadeIn(out, Math.floor(0.012 * sampleRate)); // finger-pad pluck, not a hard pick
  fadeOut(out, Math.floor(0.5 * sampleRate));
  return normalise(out, 0.8);
}

/** Seconds between plucks within one tanpura cycle, and the rest before repeating. */
export const PLUCK_GAP = 1.25;
export const CYCLE_REST = 1.6;
export const CYCLE_SECONDS = 3 * PLUCK_GAP + CYCLE_REST + PLUCK_GAP;
