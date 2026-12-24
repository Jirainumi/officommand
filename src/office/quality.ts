import type { Settings } from '../client/settings';

export interface Quality {
  /** Most device pixels per CSS pixel. */
  pixels: number;
  /** Side of the shadow map; 0 turns real shadows off. */
  shadowMap: number;
}

export const QUALITY: Record<Settings['quality'], Quality> = {
  low: { pixels: 1, shadowMap: 0 },
  medium: { pixels: 1.5, shadowMap: 2048 },
  high: { pixels: 2, shadowMap: 4096 },
};
