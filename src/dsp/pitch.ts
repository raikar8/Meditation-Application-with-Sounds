/**
 * YIN pitch estimator (de Cheveigné & Kawahara, 2002) for a sustained hum.
 * Used once, before a session, to tune the tanpura's Sa to the user's own voice.
 */

export interface PitchEstimate {
  hz: number;
  /** 1 − aperiodicity at the chosen lag; > ~0.85 means a clean, voiced hum */
  clarity: number;
}

export function yin(
  frame: Float32Array,
  sampleRate: number,
  minHz = 60,
  maxHz = 600,
  threshold = 0.12,
): PitchEstimate | null {
  const maxLag = Math.min(Math.floor(sampleRate / minHz), Math.floor(frame.length / 2));
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  if (maxLag <= minLag + 2) return null;

  const W = frame.length - maxLag;
  const d = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < W; i++) {
      const diff = frame[i] - frame[i + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }

  // cumulative mean normalised difference
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    running += d[tau];
    cmnd[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }

  let tauEst = -1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) tau++;
      tauEst = tau;
      break;
    }
  }
  if (tauEst < 0) {
    // no dip under threshold: fall back to the global minimum, but report low clarity
    let best = minLag;
    for (let tau = minLag; tau <= maxLag; tau++) if (cmnd[tau] < cmnd[best]) best = tau;
    tauEst = best;
  }

  // parabolic interpolation around the dip
  let betterTau = tauEst;
  if (tauEst > 1 && tauEst < maxLag) {
    const s0 = cmnd[tauEst - 1];
    const s1 = cmnd[tauEst];
    const s2 = cmnd[tauEst + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) betterTau = tauEst + (s2 - s0) / denom;
  }

  return { hz: sampleRate / betterTau, clarity: Math.max(0, 1 - cmnd[tauEst]) };
}

/** RMS level of a frame, used to ignore silence. */
export function rms(frame: Float32Array): number {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return Math.sqrt(s / frame.length);
}

/** Median of voiced estimates; robust to the odd octave error. */
export function medianPitch(estimates: PitchEstimate[], minClarity = 0.85): number | null {
  const voiced = estimates.filter((e) => e.clarity >= minClarity).map((e) => e.hz);
  if (voiced.length < 5) return null;
  voiced.sort((a, b) => a - b);
  const mid = Math.floor(voiced.length / 2);
  return voiced.length % 2 ? voiced[mid] : (voiced[mid - 1] + voiced[mid]) / 2;
}
