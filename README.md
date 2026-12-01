# नाद · Nāda

A breath-paced sound meditation app with an Indian soul: a tanpura tuned to your own voice, a Himalayan singing bowl, a temple bell and a river, placed around you in spatial audio and moving with your breath.

**Phase 1: the sound engine.** Every sound is synthesised live in the browser, so there are no audio files and no network calls.

## What it does

- **One breath clock drives everything.** Set your rate (4.5–7 breaths/min, default 6) and in:out ratio. The lotus opens on the inhale and closes on the exhale, the tanpura swells gently, the bowl is struck at the start of an inhale, and every sound drifts slightly closer as you breathe in.
- **Tanpura (तानपूरा).** Four strings (Pa/Ma/Ni, Sa, Sa, low Sa) in just intonation, with a modelled *jawari* buzz whose brightness sweeps down as each pluck decays.
- **Tune Sa to your hum.** Hum for 3 seconds. A YIN pitch tracker finds your note and names it the way a harmonium player would (e.g. *Kālī 1*, काली १).
- **Singing bowl (पात्र).** Modal synthesis with split "doublet" partials that beat at 1.4–6.7 Hz and ring for about 40 s, matching measured bowls.
- **River (नदी).** A decorrelated stereo water bed placed behind you.
- **Space (आकाश).** HRTF panning for headphones and a mono fold-down for speakers. A stone-chamber reverb whose bass rings about 10× longer than its treble.
- **Loudness guard (सीमा).** A limiter, glides on every level change, and no modulation above 10 Hz.
- **Sessions** of 5, 10 or 20 minutes, or open-ended. Each opens with a temple bell, closes with a bell and a slow fade, and ends with a minute of silence: ॐ शान्तिः.
- **Indian visual language.** Chandan/kesar dawn and indigo/diya-gold dusk palettes, Tiro Devanagari Sanskrit and Mukta type, a Bagru-style block-print border, a kolam dot grid, a lotus pacer with a diya at its heart, and a 27-bead mala that lights one bead per breath.

## Why these choices

Each design rule traces to research; the in-app "Why these sounds?" panel cites them (`src/data/evidence.ts`):

| Rule | Evidence |
| --- | --- |
| Pace sound at ~6 breaths/min | Bernardi et al., *BMJ* 2001 (rosary and mantra both slowed breathing to ~6/min) |
| Let each person pick a rate in 4.5–6.5 | Shaffer & Meehan, *Front. Neurosci.* 2020 |
| Inhale:exhale ratio is only a comfort setting | Meehan & Shaffer, *Appl. Psychophysiol. Biofeedback* 2024 |
| No modulation in the 30–150 Hz "roughness" band | Arnal et al., *Curr. Biol.* 2015 |
| Water sounds as the nature bed | Buxton et al., *PNAS* 2021 |
| Slow glides and closing silence | Bernardi et al., *Heart* 2006 |

Deliberately **not** used: 432 Hz or Solfeggio tunings, binaural beats and chakra frequencies, because no good evidence supports them. Nāda is a practice aid, not a medical device.

## Run it

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests for the DSP and breath clock
npm run build        # production build in dist/ (deployed to GitHub Pages)
npm run build:single # one self-contained HTML file in dist-single/
```

## Layout

```
src/
  audio/   breath-clock.ts · engine.ts · spatial.ts · reverb.ts · guard.ts
  synth/   tanpura.ts · modal.ts (bowl, bell) · river.ts · util.ts
  dsp/     pitch.ts (YIN) · swara.ts (Sa, harmonium names, tanpura tuning)
  ui/      lotus.ts (lotus, diya, mala)
  data/    evidence.ts
tests/     breath clock, swara/pitch, synthesis and safety limits
```

## Roadmap

1. **Sound engine** (this release)
2. **Breath sessions:** resonance-rate calibration, Prāṇa and Prakṛti sessions, offline PWA install
3. **Japa and sensing:** hum and chant analysis, mala counting from the mic, long-mantra mode (vocal, whisper, mental), check-ins
4. **Experiments:** personal A/B weeks, HRV chest strap, kolam gallery, Hindi interface

## Deploying

The included GitHub Actions workflow builds, tests and publishes to GitHub Pages on every push to `main`. To turn it on, go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
