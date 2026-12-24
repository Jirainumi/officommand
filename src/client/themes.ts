/** Names are in the common texts under `theme.<id>`; what a theme looks like is defined by the office. */
export const THEMES = [
  'night',
  'leather',
  'mediterranean',
  'nordic',
  'pastel',
  'classic',
] as const;
export type Theme = (typeof THEMES)[number];
