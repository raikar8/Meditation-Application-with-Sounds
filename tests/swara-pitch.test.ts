import { describe, expect, it } from 'vitest';
import { foldToSaRange, midiToHz, nameOf, tanpuraStrings } from '../src/dsp/swara';
import { medianPitch, yin } from '../src/dsp/pitch';

const SR = 48000;
function hum(f0: number, n = 4096, noise = 0): Float32Array {
  // a nasal "mmm": strong fundamental, weaker harmonics
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] =
      0.6 * Math.sin(2 * Math.PI * f0 * t) +
      0.25 * Math.sin(2 * Math.PI * 2 * f0 * t + 0.3) +
      0.1 * Math.sin(2 * Math.PI * 3 * f0 * t + 1.1) +
      noise * (Math.random() * 2 - 1);
  }
  return x;
}

describe('swara names', () => {
  it('names C♯3 as Kālī 1', () => {
    const n = nameOf(138.59);
    expect(n.western).toBe('C♯');
    expect(n.harmonium).toBe('Kālī 1');
    expect(n.harmoniumDev).toBe('काली १');
    expect(Math.abs(n.cents)).toBeLessThanOrEqual(1);
  });

  it('reports cents deviation', () => {
    const n = nameOf(midiToHz(50) * Math.pow(2, 30 / 1200));
    expect(n.western).toBe('D');
    expect(n.cents).toBe(30);
  });

  it('tunes the tanpura: mandra Pa, Sa, Sa, kharaj Sa', () => {
    const [pa, s1, s2, low] = tanpuraStrings(140, 'Pa');
    expect(pa).toBeCloseTo(105); // 140 × 3/2 ÷ 2
    expect(s1).toBe(140);
    expect(s2).toBe(140);
    expect(low).toBe(70);
  });

  it('folds any hum into the madhya Sa register', () => {
    expect(foldToSaRange(95)).toBeCloseTo(190);
    expect(foldToSaRange(440)).toBeCloseTo(220);
    expect(foldToSaRange(150)).toBeCloseTo(150);
  });
});

describe('YIN hum pitch', () => {
  for (const f0 of [98, 138.6, 196, 262]) {
    it(`finds ${f0} Hz within 0.5%`, () => {
      const e = yin(hum(f0), SR, 70, 500);
      expect(e).not.toBeNull();
      expect(Math.abs(e!.hz - f0) / f0).toBeLessThan(0.005);
      expect(e!.clarity).toBeGreaterThan(0.9);
    });
  }

  it('is robust to some noise via the median', () => {
    const ests = Array.from({ length: 30 }, () => yin(hum(150, 4096, 0.05), SR, 70, 500)!);
    const m = medianPitch(ests);
    expect(m).not.toBeNull();
    expect(Math.abs(m! - 150)).toBeLessThan(1);
  });

  it('returns null for silence-like noise', () => {
    const ests = Array.from({ length: 20 }, () => {
      const x = new Float32Array(4096).map(() => Math.random() * 2 - 1);
      return yin(x, SR, 70, 500)!;
    });
    expect(medianPitch(ests)).toBeNull();
  });
});
