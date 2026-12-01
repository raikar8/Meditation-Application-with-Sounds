/**
 * Nadī — a gentle river, synthesised so the app needs no recordings yet.
 *
 * Two layers per ear, with independent noise so the stereo image is wide and
 * decorrelated (it then surrounds the listener):
 *   flow   — pink noise, low-passed: the broad body of moving water
 *   babble — band-limited noise with slow random swells (< 2 Hz): ripples over stones
 *
 * Nature sounds reduce stress (meta-analysis g = −0.60; water sounds best for
 * positive affect: Buxton et al. 2021, PNAS). The loop is crossfaded so it never clicks.
 */
import { normalise, rng } from './util';

function onePoleLowpass(x: Float32Array, fc: number, sr: number): Float32Array {
  const a = Math.exp((-2 * Math.PI * fc) / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y = (1 - a) * x[i] + a * y;
    x[i] = y;
  }
  return x;
}

function onePoleHighpass(x: Float32Array, fc: number, sr: number): Float32Array {
  const a = Math.exp((-2 * Math.PI * fc) / sr);
  let lp = 0;
  for (let i = 0; i < x.length; i++) {
    lp = (1 - a) * x[i] + a * lp;
    x[i] = x[i] - lp;
  }
  return x;
}

function pinkNoise(len: number, random: () => number): Float32Array {
  // Paul Kellet's economical pink filter
  const out = new Float32Array(len);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  return out;
}

/** Slowest-to-fastest swell rates used for the babble layer (all well under 10 Hz). */
export const BABBLE_RATES_HZ = [0.23, 0.61, 1.37, 1.9];

function renderChannel(len: number, sr: number, seed: number): Float32Array {
  const random = rng(seed);
  const flow = onePoleLowpass(pinkNoise(len, random), 650, sr);
  const babble = new Float32Array(len);
  for (let i = 0; i < len; i++) babble[i] = random() * 2 - 1;
  onePoleHighpass(babble, 500, sr);
  onePoleLowpass(babble, 2800, sr);
  const phases = BABBLE_RATES_HZ.map(() => random() * 2 * Math.PI);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let m = 0;
    for (let k = 0; k < BABBLE_RATES_HZ.length; k++) m += Math.sin(2 * Math.PI * BABBLE_RATES_HZ[k] * t + phases[k]);
    const env = 0.25 + 0.75 * Math.max(0, m / BABBLE_RATES_HZ.length + 0.2);
    babble[i] *= env;
  }
  normalise(flow, 1);
  normalise(babble, 1);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = 0.72 * flow[i] + 0.28 * babble[i];
  return out;
}

/** Equal-power crossfade of the tail into the head → seamless loop of `seconds`. */
export function makeSeamless(x: Float32Array, loopLen: number, xfade: number): Float32Array {
  const out = x.slice(0, loopLen);
  for (let i = 0; i < xfade; i++) {
    const p = i / xfade;
    out[i] = x[i] * Math.sin((Math.PI / 2) * p) + x[loopLen + i] * Math.cos((Math.PI / 2) * p);
  }
  return out;
}

export function renderRiver(sampleRate: number, seconds = 16, seed = 3): [Float32Array, Float32Array] {
  const loopLen = Math.floor(seconds * sampleRate);
  const xfade = Math.floor(1.5 * sampleRate);
  const L = makeSeamless(renderChannel(loopLen + xfade, sampleRate, seed), loopLen, xfade);
  const R = makeSeamless(renderChannel(loopLen + xfade, sampleRate, seed + 101), loopLen, xfade);
  // shared peak normalisation keeps the balance between ears
  let m = 0;
  for (let i = 0; i < loopLen; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.8 / (m || 1);
  for (let i = 0; i < loopLen; i++) {
    L[i] *= g;
    R[i] *= g;
  }
  return [L, R];
}
