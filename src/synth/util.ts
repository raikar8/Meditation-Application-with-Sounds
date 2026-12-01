/** Small deterministic PRNG (mulberry32) so every render of a sound is identical. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Scale a signal so its absolute peak equals `peak`. */
export function normalise(x: Float32Array, peak = 0.9): Float32Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  if (m > 0) {
    const g = peak / m;
    for (let i = 0; i < x.length; i++) x[i] *= g;
  }
  return x;
}

/** Raised-cosine fade-in over `n` samples (soft onsets: no sudden attacks). */
export function fadeIn(x: Float32Array, n: number): Float32Array {
  const len = Math.min(n, x.length);
  for (let i = 0; i < len; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / len);
  return x;
}

/** Raised-cosine fade-out over the last `n` samples. */
export function fadeOut(x: Float32Array, n: number): Float32Array {
  const len = Math.min(n, x.length);
  const start = x.length - len;
  for (let i = 0; i < len; i++) x[start + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / len);
  return x;
}

/** Convert T60 (time to decay 60 dB) to an exponential time constant. */
export function t60ToTau(t60: number): number {
  return t60 / Math.log(1000);
}
