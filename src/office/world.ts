import type { Agent } from '../core/agent';
import { Orbit } from './camera/orbit';
import { Walker } from './camera/walk';
import type { Figure } from './figure/figure';
import { Crowd } from './plan/crowd';

/** What the parts of the office share from frame to frame, outside of React. */
export interface World {
  crowd: Crowd;
  figures: Map<string, Figure>;
  /** The latest agents by id. Somebody on the way out is no longer in here. */
  agents: Map<string, Agent>;
  /** Seconds of office time; stands still while the page is hidden. */
  clock: number;
  /** The camera outside. */
  orbit: Orbit;
  walker: Walker;
  /** Whether the user was walking before they looked through somebody's eyes. */
  onFoot: boolean;
  /** How far the user turns the head they look through. */
  glance: { heading: number; pitch: number };
  /** Whose monitor is close enough to be read: the person in front of the user, or the one they look through. */
  reading: string | null;
  /** The labels in the page and the space they take up. */
  tags: Map<string, TagElement>;
  bubble: HTMLElement | null;
}
export interface TagElement {
  element: HTMLElement;
  width: number;
  height: number;
  /** Eased, so that labels slide instead of jumping. */
  up: number;
  small: boolean;
  /** Where the person is drawn, in pixels; `null` when out of sight. */
  body: { x: number; top: number; bottom: number; distance: number } | null;
}

export const createWorld = (): World => ({
  crowd: new Crowd(),
  figures: new Map(),
  agents: new Map(),
  clock: 0,
  orbit: new Orbit(1.6),
  walker: new Walker(),
  onFoot: false,
  glance: { heading: 0, pitch: 0 },
  reading: null,
  tags: new Map(),
  bubble: null,
});

/** The agent drawn at this point of the picture. */
export function agentAt(world: World, { x, y }: { x: number; y: number }): string | null {
  let found: string | null = null;
  let nearest = Infinity;
  for (const [id, { body }] of world.tags) {
    if (!body || body.distance > nearest) continue;
    const half = Math.max(12, (body.bottom - body.top) * 0.24);
    if (Math.abs(x - body.x) > half || y < body.top - 24 || y > body.bottom + 6) continue;
    [found, nearest] = [id, body.distance];
  }
  return found;
}
