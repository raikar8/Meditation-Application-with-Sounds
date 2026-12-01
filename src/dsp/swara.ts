/**
 * Swara (pitch) helpers.
 *
 * The tanpura is tuned to the chanter's Sa (tonic). Indian musicians often name the
 * tonic by harmonium key: white keys are "Safed" (सफ़ेद) and black keys "Kālī" (काली),
 * counted from C. E.g. C = Safed 1, C♯ = Kālī 1, D = Safed 2.
 *
 * Drone strings use just-intonation ratios, as a tanpura is tuned by ear to beat-free
 * consonance: Pa = 3/2, Ma = 4/3, Ni = 15/8.
 */

export const WESTERN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const HARMONIUM = [
  'Safed 1', 'Kālī 1', 'Safed 2', 'Kālī 2', 'Safed 3', 'Safed 4',
  'Kālī 3', 'Safed 5', 'Kālī 4', 'Safed 6', 'Kālī 5', 'Safed 7',
] as const;
const HARMONIUM_DEV = [
  'सफ़ेद १', 'काली १', 'सफ़ेद २', 'काली २', 'सफ़ेद ३', 'सफ़ेद ४',
  'काली ३', 'सफ़ेद ५', 'काली ४', 'सफ़ेद ६', 'काली ५', 'सफ़ेद ७',
] as const;

export type FirstString = 'Pa' | 'Ma' | 'Ni';

export const FIRST_STRING_RATIO: Record<FirstString, number> = {
  Pa: 3 / 2,
  Ma: 4 / 3,
  Ni: 15 / 8,
};

/** A4 = 440 Hz equal temperament; MIDI 69. */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export interface PitchName {
  midi: number;
  western: string;
  harmonium: string;
  harmoniumDev: string;
  /** deviation of the input from the named note, in cents */
  cents: number;
}

export function nameOf(hz: number): PitchName {
  const exact = hzToMidi(hz);
  const midi = Math.round(exact);
  const pc = ((midi % 12) + 12) % 12;
  return {
    midi,
    western: WESTERN[pc],
    harmonium: HARMONIUM[pc],
    harmoniumDev: HARMONIUM_DEV[pc],
    cents: Math.round((exact - midi) * 100),
  };
}

/** Sa choices offered in the UI: one octave of the madhya register, C3…B3. */
export function saChoices(): { midi: number; hz: number; label: string }[] {
  const out = [];
  for (let midi = 48; midi < 60; midi++) {
    const n = nameOf(midiToHz(midi));
    out.push({ midi, hz: midiToHz(midi), label: `${n.western} · ${n.harmonium}` });
  }
  return out;
}

/**
 * The four tanpura strings in traditional plucking order:
 * first string (mandra Pa/Ma/Ni, below Sa), Sa, Sa, and kharaj (low) Sa an octave down.
 */
export function tanpuraStrings(saHz: number, first: FirstString): number[] {
  const firstHz = (saHz * FIRST_STRING_RATIO[first]) / 2;
  return [firstHz, saHz, saHz, saHz / 2];
}

/**
 * Fold a detected hum pitch into the madhya Sa register (C3–B3 ≈ 130–247 Hz),
 * so a very low or very high hum still yields a usable tonic.
 */
export function foldToSaRange(hz: number): number {
  let f = hz;
  const lo = midiToHz(47.5);
  const hi = midiToHz(59.5);
  while (f < lo) f *= 2;
  while (f >= hi) f /= 2;
  return f;
}
