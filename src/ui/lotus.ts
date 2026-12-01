/**
 * The breath pacer: a line-drawn lotus (kamal) that opens on the inhale and closes
 * on the exhale, a diya flame at its heart that rises and settles with the breath,
 * and a ring of 27 mala beads that lights one bead per completed breath.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
export const MALA_BEADS = 27;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** A petal pointing up from the origin: length L, half-width w. */
function petalPath(L: number, w: number): string {
  return `M0 0 C ${w * 0.95} ${-L * 0.3}, ${w * 0.75} ${-L * 0.78}, 0 ${-L} C ${-w * 0.75} ${-L * 0.78}, ${-w * 0.95} ${-L * 0.3}, 0 0 Z`;
}

export interface Lotus {
  /** openness 0–1, breaths completed */
  update(openness: number, breaths: number): void;
  reset(): void;
}

export function createLotus(host: HTMLElement): Lotus {
  const size = 420;
  const c = size / 2;
  const svg = el('svg', {
    viewBox: `0 0 ${size} ${size}`,
    class: 'lotus-svg',
    role: 'img',
    'aria-label': 'Lotus breath pacer: it opens as you breathe in and closes as you breathe out',
  });

  // soft halo
  const defs = el('defs', {});
  const halo = el('radialGradient', { id: 'halo' });
  halo.append(
    el('stop', { offset: '0%', 'stop-color': 'var(--halo)', 'stop-opacity': 0.55 }),
    el('stop', { offset: '100%', 'stop-color': 'var(--halo)', 'stop-opacity': 0 }),
  );
  const flame = el('radialGradient', { id: 'flame', cx: '50%', cy: '70%', r: '60%' });
  flame.append(
    el('stop', { offset: '0%', 'stop-color': '#FFF6D6' }),
    el('stop', { offset: '45%', 'stop-color': '#F7C64B' }),
    el('stop', { offset: '100%', 'stop-color': '#E06A1F' }),
  );
  defs.append(halo, flame);
  svg.append(defs);

  const haloCircle = el('circle', { cx: c, cy: c, r: 150, fill: 'url(#halo)' });
  svg.append(haloCircle);

  // mala: 27 beads + guru (meru) bead at the top
  const mala = el('g', { class: 'mala' });
  const R = 188;
  const beads: SVGCircleElement[] = [];
  for (let i = 0; i < MALA_BEADS; i++) {
    // leave a gap at the top for the guru bead
    const a = -Math.PI / 2 + ((i + 1) / (MALA_BEADS + 1)) * 2 * Math.PI;
    const bead = el('circle', { cx: c + R * Math.cos(a), cy: c + R * Math.sin(a), r: 6.2, class: 'bead' });
    beads.push(bead);
    mala.append(bead);
  }
  const guru = el('circle', { cx: c, cy: c - R, r: 9, class: 'bead guru' });
  const tassel = el('path', {
    d: `M${c} ${c - R - 9} l-5 -16 M${c} ${c - R - 9} l0 -18 M${c} ${c - R - 9} l5 -16`,
    class: 'tassel',
  });
  mala.append(tassel, guru);
  svg.append(mala);

  // lotus: 8 outer petals, 8 inner petals offset by half a step
  const outer = el('g', { class: 'petals outer' });
  const inner = el('g', { class: 'petals inner' });
  const outerPetals: SVGPathElement[] = [];
  const innerPetals: SVGPathElement[] = [];
  for (let i = 0; i < 8; i++) {
    const p = el('path', { d: petalPath(118, 40) });
    outer.append(p);
    outerPetals.push(p);
    const q = el('path', { d: petalPath(86, 30) });
    inner.append(q);
    innerPetals.push(q);
  }
  const lotusGroup = el('g', { transform: `translate(${c} ${c})` });
  lotusGroup.append(outer, inner);
  svg.append(lotusGroup);

  // diya: clay lamp + flame
  const diya = el('g', { transform: `translate(${c} ${c + 24})`, class: 'diya' });
  const lamp = el('path', { d: 'M-30 0 Q0 26 30 0 Q14 6 0 6 Q-14 6 -30 0 Z', class: 'lamp' });
  const wick = el('path', { d: 'M0 2 L0 -4', class: 'wick' });
  const flamePath = el('path', { d: 'M0 -4 C 10 -14, 7 -30, 0 -44 C -7 -30, -10 -14, 0 -4 Z', fill: 'url(#flame)', class: 'flame' });
  diya.append(flamePath, wick, lamp);
  svg.append(diya);

  host.append(svg);

  const update = (o: number, breaths: number) => {
    const open = Math.max(0, Math.min(1, o));
    // petals fan out and lengthen as the lotus opens
    for (let i = 0; i < 8; i++) {
      const baseA = i * 45;
      const spreadOuter = 1 + 0.16 * open;
      outerPetals[i].setAttribute(
        'transform',
        `rotate(${baseA}) scale(${0.78 + 0.22 * open} ${0.8 + 0.25 * open * spreadOuter})`,
      );
      innerPetals[i].setAttribute('transform', `rotate(${baseA + 22.5}) scale(${0.7 + 0.25 * open})`);
    }
    flamePath.setAttribute('transform', `scale(${0.85 + 0.15 * open} ${0.7 + 0.45 * open})`);
    haloCircle.setAttribute('r', String(120 + 70 * open));
    const lit = breaths % MALA_BEADS;
    const fullRounds = Math.floor(breaths / MALA_BEADS);
    beads.forEach((b, i) => b.classList.toggle('lit', i < lit));
    guru.classList.toggle('lit', fullRounds > 0);
  };

  update(0, 0);
  return {
    update,
    reset: () => update(0, 0),
  };
}
