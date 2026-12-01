/**
 * Every claim the app shows lives here, with its source, so the interface can never
 * drift from the evidence. Keep wording modest: these are reasons for the design,
 * not medical promises.
 */
export interface EvidenceItem {
  claim: string;
  source: string;
  url: string;
}

export const EVIDENCE: EvidenceItem[] = [
  {
    claim:
      'Reciting a mantra or the Ave Maria slowed breathing from about 14 to about 6 breaths a minute and raised baroreflex sensitivity. Nāda paces every sound on that rhythm.',
    source: 'Bernardi et al., BMJ 2001',
    url: 'https://pubmed.ncbi.nlm.nih.gov/11751348/',
  },
  {
    claim:
      'Each person resonates best somewhere between about 4.5 and 6.5 breaths a minute, so the rate is yours to set.',
    source: 'Shaffer & Meehan, Frontiers in Neuroscience 2020',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7578229/',
  },
  {
    claim:
      'A longer exhale is a comfort choice, not a requirement: at 6 breaths a minute, 1:1 and 1:2 ratios gave the same heart-rate variability.',
    source: 'Meehan & Shaffer, Appl. Psychophysiol. Biofeedback 2024',
    url: 'https://link.springer.com/article/10.1007/s10484-024-09637-2',
  },
  {
    claim:
      'Sound modulated at 30–150 Hz ("roughness") drives the amygdala. Every beat and swell in Nāda stays below 10 Hz.',
    source: 'Arnal et al., Current Biology 2015',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4562283/',
  },
  {
    claim: 'Nature sounds, water especially, reduce stress across dozens of studies.',
    source: 'Buxton et al., PNAS 2021',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8040792/',
  },
  {
    claim: 'Swells raise heart rate and blood pressure; silence brings them below baseline. So changes glide, and every session ends in a minute of silence.',
    source: 'Bernardi et al., Heart 2006',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC1860846/',
  },
];
