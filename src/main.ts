import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/tiro-devanagari-sanskrit/400.css';
import './styles.css';

import { CLOSING_SILENCE, DEFAULT_SETTINGS, NadaEngine, type EngineSettings, type Layer } from './audio/engine';
import { MAX_RATE, MIN_RATE, periodSeconds } from './audio/breath-clock';
import { foldToSaRange, nameOf, saChoices, type FirstString } from './dsp/swara';
import { createLotus, MALA_BEADS } from './ui/lotus';
import { EVIDENCE } from './data/evidence';
import type { SpatialMode } from './audio/spatial';

// ---------- persisted preferences (best effort; storage may be unavailable) ----------
const STORE_KEY = 'nada.settings.v1';
interface Prefs {
  settings: EngineSettings;
  minutes: number;
  theme: 'day' | 'night';
}

function loadPrefs(): Prefs {
  const hour = new Date().getHours();
  const fallback: Prefs = {
    settings: structuredClone(DEFAULT_SETTINGS),
    minutes: 10,
    theme: hour >= 6 && hour < 18 ? 'day' : 'night',
  };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      settings: { ...fallback.settings, ...p.settings, levels: { ...fallback.settings.levels, ...p.settings?.levels } },
      minutes: p.minutes ?? fallback.minutes,
      theme: p.theme ?? fallback.theme,
    };
  } catch {
    return fallback;
  }
}

function savePrefs() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ settings: engine.settings, minutes, theme }));
  } catch {
    /* storage unavailable: fine */
  }
}

const prefs = loadPrefs();
// ?theme=night or ?theme=day overrides (handy for links and screenshots)
const urlTheme = new URLSearchParams(location.search).get('theme');
if (urlTheme === 'day' || urlTheme === 'night') prefs.theme = urlTheme;
let minutes = prefs.minutes;
let theme = prefs.theme;
const engine = new NadaEngine(prefs.settings);

// ---------- helpers ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function pressOne(group: HTMLElement, match: (b: HTMLButtonElement) => boolean) {
  group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(match(b))));
}

function onSeg(group: HTMLElement, handler: (b: HTMLButtonElement) => void) {
  group.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || !group.contains(b)) return;
    handler(b);
    pressOne(group, (x) => x === b);
    savePrefs();
  });
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const toDev = (n: number) => String(n).replace(/[0-9]/g, (d) => '०१२३४५६७८९'[Number(d)]);

// ---------- theme ----------
function applyTheme(t: 'day' | 'night') {
  theme = t;
  document.documentElement.dataset.nadaTheme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'day' ? '#F6EBD9' : '#141A33');
  pressOne(document.querySelector('.theme-toggle') as HTMLElement, (b) => b.dataset.setTheme === t);
}
applyTheme(theme);
onSeg(document.querySelector('.theme-toggle') as HTMLElement, (b) => applyTheme(b.dataset.setTheme as 'day' | 'night'));

// ---------- lotus ----------
const lotus = createLotus($('lotus'));

// ---------- breath ----------
const rate = $<HTMLInputElement>('rate');
const rateOut = $<HTMLOutputElement>('rate-out');
rate.min = String(MIN_RATE);
rate.max = String(MAX_RATE);
rate.value = String(engine.settings.breath.rate);
const showRate = () => {
  const r = Number(rate.value);
  rateOut.textContent = `${r.toFixed(1)} / min · ${periodSeconds(r).toFixed(1)} s`;
};
showRate();
rate.addEventListener('input', () => {
  showRate();
  engine.setBreath({ ...engine.settings.breath, rate: Number(rate.value) });
  savePrefs();
});

const ratio = $('ratio');
pressOne(ratio, (b) => Math.abs(Number(b.dataset.fi) - engine.settings.breath.inhaleFraction) < 0.01);
onSeg(ratio, (b) => engine.setBreath({ ...engine.settings.breath, inhaleFraction: Number(b.dataset.fi) }));

// ---------- tanpura ----------
const sa = $<HTMLSelectElement>('sa');
const humOption = document.createElement('option');
function fillSa() {
  sa.innerHTML = '';
  for (const c of saChoices()) {
    const o = document.createElement('option');
    o.value = c.hz.toFixed(2);
    o.textContent = `${c.label} · ${c.hz.toFixed(1)} Hz`;
    sa.append(o);
  }
  const current = engine.settings.saHz;
  const match = [...sa.options].find((o) => Math.abs(Number(o.value) - current) < 0.05);
  if (match) {
    match.selected = true;
  } else {
    setHumOption(current);
  }
}
function setHumOption(hz: number) {
  const n = nameOf(hz);
  humOption.value = hz.toFixed(2);
  humOption.textContent = `Your hum · ${hz.toFixed(1)} Hz (near ${n.western} · ${n.harmonium})`;
  if (!humOption.parentElement) sa.prepend(humOption);
  humOption.selected = true;
}
fillSa();

let retuning: Promise<void> = Promise.resolve();
function retune() {
  retuning = retuning.then(() => engine.setTuning(Number(sa.value), engine.settings.firstString));
  savePrefs();
}
sa.addEventListener('change', retune);

const first = $('first');
pressOne(first, (b) => b.dataset.first === engine.settings.firstString);
onSeg(first, (b) => {
  retuning = retuning.then(() => engine.setTuning(engine.settings.saHz, b.dataset.first as FirstString));
});

const humBtn = $<HTMLButtonElement>('hum');
const humMeter = $('hum-meter');
const humOut = $('hum-out');
humBtn.addEventListener('click', async () => {
  humBtn.disabled = true;
  humMeter.hidden = false;
  humOut.textContent = 'Hum a comfortable, steady "mmm" for 3 seconds…';
  try {
    const hz = await engine.listenForHum(3, (lvl) => {
      (humMeter.firstElementChild as HTMLElement).style.width = `${Math.round(lvl * 100)}%`;
    });
    if (!hz) {
      humOut.textContent = 'No steady hum heard. Try again a little louder, closer to the microphone.';
    } else {
      const folded = foldToSaRange(hz);
      const n = nameOf(folded);
      const cents = n.cents === 0 ? 'in tune' : `${n.cents > 0 ? '+' : ''}${n.cents} cents`;
      humOut.innerHTML = `Heard ${hz.toFixed(1)} Hz. Sa set to <strong>${folded.toFixed(1)} Hz</strong>, near ${n.western} · ${n.harmonium} (<span class="dev" lang="hi">${n.harmoniumDev}</span>), ${cents}.`;
      setHumOption(folded);
      retune();
    }
  } catch {
    humOut.textContent = 'The microphone is not available here. Pick Sa from the list instead.';
  } finally {
    humBtn.disabled = false;
    humMeter.hidden = true;
  }
});

// ---------- levels ----------
for (const layer of ['tanpura', 'bowl', 'river'] as Layer[]) {
  const input = $<HTMLInputElement>(`lvl-${layer}`);
  input.value = String(engine.settings.levels[layer]);
  input.addEventListener('input', () => {
    engine.setLevel(layer, Number(input.value));
    savePrefs();
  });
}

const bowlEvery = $('bowl-every');
pressOne(bowlEvery, (b) => Number(b.dataset.every) === engine.settings.bowlEvery);
onSeg(bowlEvery, (b) => engine.setBowlEvery(Number(b.dataset.every)));

const spatial = $('spatial');
pressOne(spatial, (b) => b.dataset.spatial === engine.settings.spatial);
onSeg(spatial, (b) => engine.setSpatial(b.dataset.spatial as SpatialMode));

const reverb = $<HTMLInputElement>('reverb');
reverb.value = String(engine.settings.reverb);
reverb.addEventListener('input', () => {
  engine.setReverb(Number(reverb.value));
  savePrefs();
});

const volume = $<HTMLInputElement>('volume');
volume.value = String(engine.settings.volume);
volume.addEventListener('input', () => {
  engine.setVolume(Number(volume.value));
  savePrefs();
});

// ---------- session ----------
const duration = $('duration');
pressOne(duration, (b) => Number(b.dataset.min) === minutes);
onSeg(duration, (b) => {
  minutes = Number(b.dataset.min);
});

const go = $<HTMLButtonElement>('go');
const prompt = $('prompt');
const count = $('count');
const timer = $('timer');

function setPrompt(dev: string, en: string) {
  const [d, e] = prompt.children as unknown as HTMLElement[];
  if (d.textContent !== dev) d.textContent = dev;
  if (e.textContent !== en) e.textContent = en;
}

function setGo(dev: string, en: string, disabled = false) {
  const [d, e] = go.children as unknown as HTMLElement[];
  d.textContent = dev;
  e.textContent = en;
  go.disabled = disabled;
}

let wakeLock: { release: () => Promise<void> } | null = null;
async function holdScreen(on: boolean) {
  try {
    if (on && 'wakeLock' in navigator) {
      wakeLock = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen');
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    /* not supported or not allowed */
  }
}

engine.onStatus = (s) => {
  switch (s) {
    case 'loading':
      setGo('तैयारी', 'Tuning the tanpura…', true);
      break;
    case 'playing':
      setGo('समापन', 'Close gently');
      holdScreen(true);
      break;
    case 'closing':
      setGo('समापन', 'Closing…', true);
      setPrompt('ॐ शान्तिः', 'Let the sound fade');
      break;
    case 'silence':
      setGo('मौन', 'Silence', true);
      break;
    case 'idle':
      setGo('आरम्भ', 'Begin');
      holdScreen(false);
      if (!silenceDone) setPrompt('तैयार हों तो आरम्भ करें', 'Begin when you are ready');
      lotus.reset();
      timer.innerHTML = '&nbsp;';
      break;
  }
};

let silenceDone = false;
go.addEventListener('click', async () => {
  if (engine.status === 'playing') {
    engine.close();
    return;
  }
  if (engine.status !== 'idle') return;
  silenceDone = false;
  count.innerHTML = '&nbsp;';
  await engine.start(minutes > 0 ? minutes : null);
});

// ---------- animation loop: everything visual follows the audio clock ----------
function frame() {
  const st = engine.status;
  if (st === 'playing') {
    const b = engine.breathState();
    if (b) {
      lotus.update(b.openness, b.count);
      if (b.name === 'inhale') setPrompt('श्वास लें', 'Breathe in');
      else setPrompt('श्वास छोड़ें', 'Breathe out');
      const bead = b.count % MALA_BEADS;
      const rounds = Math.floor(b.count / MALA_BEADS);
      count.textContent = `श्वास ${toDev(b.count)} · मनका ${toDev(bead)}/${toDev(MALA_BEADS)}${rounds ? ` · माला ${toDev(rounds)}` : ''}  ·  breath ${b.count}`;
    }
    const rem = engine.remaining();
    timer.textContent = rem === null ? 'Open session' : `${fmt(rem)} remaining`;
  } else if (st === 'closing' || st === 'silence') {
    const elapsed = engine.silenceElapsed();
    const left = Math.max(0, Math.ceil(CLOSING_SILENCE + 14 - elapsed));
    lotus.update(Math.max(0, 0.5 - elapsed / 30), 0);
    timer.textContent = `Silence · ${fmt(left)}`;
    if (st === 'silence') setPrompt('ॐ शान्तिः', 'Rest in the silence');
    if (left === 0) {
      silenceDone = true;
      setPrompt('ॐ शान्तिः शान्तिः शान्तिः', 'Session complete');
      engine.finishSilence();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- evidence ----------
const list = $('evidence');
for (const e of EVIDENCE) {
  const li = document.createElement('li');
  li.textContent = `${e.claim} `;
  const a = document.createElement('a');
  a.href = e.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = e.source;
  li.append(a);
  list.append(li);
}
