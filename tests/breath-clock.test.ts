import { describe, expect, it } from 'vitest';
import { BreathClock, openness, periodSeconds } from '../src/audio/breath-clock';

describe('breath clock', () => {
  it('6 breaths/min is a 10 s cycle (0.1 Hz)', () => {
    expect(periodSeconds(6)).toBe(10);
  });

  it('openness is 0 at the start, 1 at the turn, back to 0 at the end, and continuous', () => {
    const fi = 0.4;
    expect(openness(0, fi)).toBeCloseTo(0);
    expect(openness(fi, fi)).toBeCloseTo(1);
    expect(openness(0.999999, fi)).toBeCloseTo(0, 4);
    let prev = openness(0, fi);
    for (let p = 0.001; p < 1; p += 0.001) {
      const o = openness(p, fi);
      expect(Math.abs(o - prev)).toBeLessThan(0.01); // no jumps → visuals never jerk
      prev = o;
    }
  });

  it('reports inhale then exhale with the right split', () => {
    const c = new BreathClock({ rate: 6, inhaleFraction: 0.4 }, 0);
    expect(c.stateAt(1).name).toBe('inhale');
    expect(c.stateAt(3.9).name).toBe('inhale');
    expect(c.stateAt(4.1).name).toBe('exhale');
    expect(c.stateAt(10.5).count).toBe(1);
  });

  it('applies a new rate only from the next breath (no jump mid-breath)', () => {
    const c = new BreathClock({ rate: 6, inhaleFraction: 0.5 }, 0);
    const before = c.stateAt(3).phase;
    c.update({ rate: 5, inhaleFraction: 0.5 });
    expect(c.stateAt(3).phase).toBeCloseTo(before);
    // first breath still ends at 10 s; the second lasts 12 s
    expect(c.stateAt(10.01).count).toBe(1);
    expect(c.stateAt(21.9).count).toBe(1);
    expect(c.stateAt(22.01).count).toBe(2);
  });

  it('clamps unsafe rates', () => {
    const c = new BreathClock({ rate: 20, inhaleFraction: 0.9 }, 0);
    expect(c.current.rate).toBe(7);
    expect(c.current.inhaleFraction).toBe(0.5);
  });

  it('lists phase boundaries for the scheduler without mutating the clock', () => {
    const c = new BreathClock({ rate: 6, inhaleFraction: 0.4 }, 0);
    const b = c.boundariesBetween(0, 25);
    expect(b.map((x) => [x.name, x.time])).toEqual([
      ['inhale', 0],
      ['exhale', 4],
      ['inhale', 10],
      ['exhale', 14],
      ['inhale', 20],
      ['exhale', 24],
    ]);
    expect(c.stateAt(0.5).count).toBe(0);
  });
});
