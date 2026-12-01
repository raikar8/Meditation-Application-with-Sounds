import { describe, expect, it } from 'vitest';
import { renderTanpuraString } from '../src/synth/tanpura';
import { BELL_PARTIALS, BOWL_PARTIALS, maxBeatHz, renderModal } from '../src/synth/modal';
import { BABBLE_RATES_HZ, renderRiver } from '../src/synth/river';
import { bassToTrebleRatio, CHAMBER_BANDS } from '../src/audio/reverb';
import { inhalePlacement, toCartesian } from '../src/audio/spatial';
import { maxRiseDbPerSecond, LEVEL_TIME_CONSTANT } from '../src/audio/guard';

const SR = 16000; // small rate keeps tests fast

/** Spectral centroid of a segment by direct DFT over a few harmonics' worth of bins. */
function centroid(x: Float32Array, start: number, n: number): number {
  let num = 0;
  let den = 0;
  for (let k = 1; k < n / 2; k += 4) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const w = (2 * Math.PI * k * i) / n;
      re += x[start + i] * Math.cos(w);
      im -= x[start + i] * Math.sin(w);
    }
    const mag = Math.hypot(re, im);
    num += mag * ((k * SR) / n);
    den += mag;
  }
  return num / den;
}

function rmsOf(x: Float32Array, a: number, b: number) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / (b - a));
}

describe('tanpura jawari', () => {
  const x = renderTanpuraString(110, SR, { seconds: 5 });
  it('is normalised and finite', () => {
    let peak = 0;
    for (const v of x) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeCloseTo(0.8, 2);
  });
  it('brightness sweeps downward as the pluck decays', () => {
    const early = centroid(x, Math.floor(0.05 * SR), 1024);
    const late = centroid(x, Math.floor(3 * SR), 1024);
    expect(early).toBeGreaterThan(late * 1.3);
  });
  it('has a soft onset (no instant attack)', () => {
    expect(Math.abs(x[0])).toBeLessThan(1e-6);
    expect(rmsOf(x, 0, 20)).toBeLessThan(rmsOf(x, Math.floor(0.03 * SR), Math.floor(0.05 * SR)));
  });
});

describe('bowl and bell', () => {
  it('all beat rates stay far below the 30–150 Hz roughness band', () => {
    expect(maxBeatHz(BOWL_PARTIALS)).toBeLessThan(10);
    expect(maxBeatHz(BELL_PARTIALS)).toBeLessThan(10);
  });
  it('the bowl rings for tens of seconds', () => {
    const y = renderModal(440, BOWL_PARTIALS, SR, { seconds: 20, attackMs: 22 });
    const early = rmsOf(y, SR * 1, SR * 2);
    const late = rmsOf(y, SR * 18, SR * 19);
    const dropDb = 20 * Math.log10(early / late);
    expect(dropDb).toBeGreaterThan(10);
    expect(dropDb).toBeLessThan(40); // still clearly audible at 18 s
  });
});

describe('river', () => {
  it('loops without a click', () => {
    const [L, R] = renderRiver(SR, 4);
    for (const ch of [L, R]) {
      const jump = Math.abs(ch[ch.length - 1] - ch[0]);
      const typical = rmsOf(ch, 0, ch.length);
      expect(jump).toBeLessThan(typical * 4);
    }
  });
  it('swells slowly (all modulation < 2 Hz)', () => {
    expect(Math.max(...BABBLE_RATES_HZ)).toBeLessThan(2);
  });
  it('left and right ears are decorrelated', () => {
    const [L, R] = renderRiver(SR, 4);
    let lr = 0, ll = 0, rr = 0;
    for (let i = 0; i < L.length; i++) {
      lr += L[i] * R[i];
      ll += L[i] * L[i];
      rr += R[i] * R[i];
    }
    expect(Math.abs(lr / Math.sqrt(ll * rr))).toBeLessThan(0.3);
  });
});

describe('space and safety', () => {
  it('chamber bass rings about ten times longer than treble', () => {
    expect(bassToTrebleRatio(CHAMBER_BANDS)).toBeGreaterThanOrEqual(8);
  });
  it('places azimuth 90° to the right at +X', () => {
    const [x, y, z] = toCartesian({ azimuth: 90, elevation: 0, distance: 2 });
    expect(x).toBeCloseTo(2);
    expect(y).toBeCloseTo(0);
    expect(z).toBeCloseTo(0);
  });
  it('inhale brings sources closer and wider', () => {
    const p = inhalePlacement({ azimuth: 20, elevation: 0, distance: 2 });
    expect(p.distance).toBeLessThan(2);
    expect(p.azimuth).toBeGreaterThan(20);
  });
  it('a full 6 dB volume change rises no faster than 10 dB/s', () => {
    expect(maxRiseDbPerSecond(6, LEVEL_TIME_CONSTANT)).toBeLessThanOrEqual(10);
  });
});
