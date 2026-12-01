/**
 * Chamber reverb: a synthetic impulse response whose bass rings far longer than its
 * treble, like a small stone temple chamber. Measured in Malta's Ħal Saflieni
 * Hypogeum: T20 ≈ 14.6 s at 63 Hz falling to 1.8 s at 4 kHz (Till, Huddersfield).
 * We use a gentler, more practical version of that slope (~10:1).
 */

export interface Band {
  fc: number;
  t60: number;
}

export const CHAMBER_BANDS: Band[] = [
  { fc: 63, t60: 6.0 },
  { fc: 125, t60: 5.0 },
  { fc: 250, t60: 4.0 },
  { fc: 500, t60: 3.0 },
  { fc: 1000, t60: 2.2 },
  { fc: 2000, t60: 1.5 },
  { fc: 4000, t60: 0.9 },
  { fc: 8000, t60: 0.6 },
];

export function bassToTrebleRatio(bands: Band[]): number {
  const lo = bands[0].t60;
  const hi = bands[bands.length - 1].t60;
  return lo / hi;
}

/** Render a decorrelated stereo impulse response with an OfflineAudioContext. */
export async function renderChamberIR(sampleRate: number, bands: Band[] = CHAMBER_BANDS): Promise<AudioBuffer> {
  const seconds = Math.max(...bands.map((b) => b.t60)) + 0.2;
  const len = Math.ceil(seconds * sampleRate);
  const off = new OfflineAudioContext(2, len, sampleRate);
  const preDelay = 0.018;

  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const b of bands) {
    const noise = off.createBuffer(2, len, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = noise.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = rand() * 2 - 1;
    }
    const src = off.createBufferSource();
    src.buffer = noise;
    const bp = off.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = b.fc;
    bp.Q.value = 1.1;
    const env = off.createGain();
    env.gain.setValueAtTime(0.0001, 0);
    env.gain.linearRampToValueAtTime(1, preDelay + 0.004);
    // exponential decay reaching −60 dB exactly at T60
    env.gain.exponentialRampToValueAtTime(0.001, preDelay + b.t60);
    src.connect(bp).connect(env).connect(off.destination);
    src.start(0);
  }

  const ir = await off.startRendering();
  // normalise energy so the wet level slider means the same thing for any IR
  let energy = 0;
  for (let ch = 0; ch < ir.numberOfChannels; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) energy += d[i] * d[i];
  }
  const g = 1 / Math.sqrt(energy / ir.numberOfChannels || 1);
  for (let ch = 0; ch < ir.numberOfChannels; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] *= g;
  }
  return ir;
}
