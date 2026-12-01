/**
 * Modal synthesis for struck metal: the Himalayan singing bowl (pātra) and the temple
 * bell (ghaṇṭā).
 *
 * A hand-hammered bowl is never perfectly round, so every vibration mode splits into
 * a pair ("doublet") a few Hz apart, and the pair beats. Measured bowls show beat rates
 * of ~1.4–6.7 Hz and ring for ~50 s (Imbery et al., DAGA 2014; Kim & Choi 2023).
 * Partial ratios follow the measured 260 mm bowl of Kim & Choi (1 : 2.28 : 3.88 …).
 *
 * All beats are kept below 10 Hz — far from the 30–150 Hz "roughness" band that
 * the amygdala treats as alarming (Arnal et al. 2015).
 */
import { fadeIn, normalise, rng, t60ToTau } from './util';

export interface Partial {
  ratio: number;
  amp: number;
  /** seconds to decay by 60 dB */
  t60: number;
  /** doublet split in Hz (the audible beat rate); 0 = single mode */
  beat: number;
}

export const BOWL_PARTIALS: Partial[] = [
  { ratio: 1, amp: 1.0, t60: 38, beat: 1.4 },
  { ratio: 2.28, amp: 0.5, t60: 24, beat: 2.3 },
  { ratio: 3.88, amp: 0.28, t60: 15, beat: 3.4 },
  { ratio: 5.72, amp: 0.14, t60: 9, beat: 4.9 },
  { ratio: 7.9, amp: 0.07, t60: 6, beat: 6.7 },
];

/** A small brass temple bell: brighter, shorter, still with gentle doublet shimmer. */
export const BELL_PARTIALS: Partial[] = [
  { ratio: 1, amp: 1.0, t60: 7, beat: 0.9 },
  { ratio: 2.41, amp: 0.6, t60: 4.5, beat: 1.7 },
  { ratio: 4.12, amp: 0.38, t60: 3, beat: 2.6 },
  { ratio: 5.93, amp: 0.22, t60: 2, beat: 3.5 },
  { ratio: 8.27, amp: 0.12, t60: 1.2, beat: 4.4 },
];

export interface ModalOptions {
  seconds: number;
  /** soft-mallet onset time in ms; longer = gentler */
  attackMs: number;
  seed?: number;
}

export function renderModal(
  f0: number,
  partials: Partial[],
  sampleRate: number,
  opts: ModalOptions,
): Float32Array {
  const random = rng(opts.seed ?? 11);
  const len = Math.floor(opts.seconds * sampleRate);
  const out = new Float32Array(len);
  const nyq = sampleRate / 2;

  for (const p of partials) {
    const f = f0 * p.ratio;
    if (f + p.beat >= nyq * 0.95) continue;
    const tau = t60ToTau(p.t60);
    const freqs = p.beat > 0 ? [f, f + p.beat] : [f];
    const amp = p.amp / freqs.length;
    for (const fr of freqs) {
      const w = (2 * Math.PI * fr) / sampleRate;
      const cw = Math.cos(w);
      const sw = Math.sin(w);
      const ph = random() * 2 * Math.PI;
      let re = Math.cos(ph);
      let im = Math.sin(ph);
      const decayPerSample = Math.exp(-1 / (tau * sampleRate));
      let env = amp;
      for (let i = 0; i < len; i++) {
        const r = re * cw - im * sw;
        im = re * sw + im * cw;
        re = r;
        out[i] += im * env;
        env *= decayPerSample;
        if ((i & 4095) === 0) {
          const g = 1 / Math.hypot(re, im);
          re *= g;
          im *= g;
        }
      }
    }
  }
  fadeIn(out, Math.floor((opts.attackMs / 1000) * sampleRate));
  return normalise(out, 0.8);
}

/** Fastest amplitude-modulation rate a partial set produces (its largest doublet split). */
export function maxBeatHz(partials: Partial[]): number {
  return partials.reduce((m, p) => Math.max(m, p.beat), 0);
}
