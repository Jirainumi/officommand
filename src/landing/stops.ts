import type { Agent } from '../core/agent';
import type { Shot } from '../office/OfficeView';
import { waitingAgents } from '../ui/agents';

/** Where the tour through the office halts, in order. */
export const STOPS = ['opening', 'waiting', 'team', 'free', 'screen', 'ask'] as const;
export type Stop = (typeof STOPS)[number];

const isMain = (agent: Agent) => agent.parentId === null;
const isWorking = (agent: Agent) => agent.status === 'working';
const isHere = (agent: Agent) => agent.status !== 'offline';

/**
 * Who a stop is about, by what everybody is doing right now. Those from before stay for as long as they still
 * fit, so that the camera does not wander off. Nobody means: show the whole office.
 */
export function castOf(stop: Stop, agents: readonly Agent[], before: readonly string[]): Agent[] {
  const kept = agents.filter(({ id }) => before.includes(id));
  const keepOr = (fits: (agent: Agent) => boolean, other: () => Agent[]) =>
    kept.length > 0 && kept.length === before.length && kept.every(fits) ? kept : other();
  const first = (...tests: ((agent: Agent) => boolean)[]) => {
    for (const test of tests) {
      const found = agents.find(test);
      if (found) return [found];
    }
    return [];
  };

  switch (stop) {
    case 'opening':
      return [];
    case 'waiting':
      return keepOr(({ status }) => status === 'waiting', () => waitingAgents([...agents]).slice(0, 1));
    case 'team': {
      const teams = agents
        .filter((agent) => isMain(agent) && isHere(agent))
        .map((main) => [main, ...agents.filter(({ parentId }) => parentId === main.id)]);
      const [largest] = teams.sort((a, b) => b.length - a.length);
      return largest && largest.length > 1 ? largest : first((a) => isMain(a) && isWorking(a), isWorking);
    }
    case 'free':
      return keepOr(
        ({ status }) => status === 'idle',
        () => agents.filter((agent) => isMain(agent) && agent.status === 'idle').slice(0, 2),
      );
    case 'screen':
      // Whoever has work sits in front of a screen.
      return keepOr(isWorking, () => first((a) => isMain(a) && isWorking(a), isWorking, (a) => a.status === 'done'));
    case 'ask':
      return keepOr(isHere, () => first((a) => isMain(a) && isWorking(a), (a) => isMain(a) && isHere(a)));
  }
}

type View = Pick<Shot, 'of' | 'turn' | 'tilt' | 'size'>;
const { PI } = Math;
export const VIEWS: Record<Stop, View> = {
  opening: { of: 'room', turn: -PI / 4, tilt: 0.47, size: [22.4, 12.9] },
  waiting: { of: 'people', turn: 0.5, tilt: 0.4, size: [4.6, 3.3] },
  team: { of: 'people', turn: -0.6, tilt: 0.62, size: [3.2, 2.6] },
  free: { of: 'people', turn: -0.75, tilt: 0.5, size: [3.4, 2.8] },
  screen: { of: 'screen', turn: PI / 2, tilt: 0, size: [1.35, 0.95] },
  ask: { of: 'people', turn: 0.6, tilt: 0.36, size: [4.8, 3.8] },
};

/**
 * By the shape of the window: beside the text, a little further away from it, below it, above it as on a phone, or
 * beside it again as on a phone on its side.
 */
export type Layout = 'wide' | 'middle' | 'tall' | 'narrow' | 'low';

/** The part of the picture without text. */
const BOXES = {
  wide: { opening: [0.333, 0.24, 1.07, 0.98], other: [0.42, 0.12, 0.97, 0.96] },
  middle: { opening: [0.42, 0.25, 1.08, 0.98], other: [0.46, 0.12, 0.99, 0.96] },
  tall: { opening: [-0.2, 0.34, 1.42, 0.985], other: [0.41, 0.08, 1.04, 0.88] },
  narrow: { opening: [-0.06, 0.25, 1.06, 0.99], other: [0.06, 0.2, 0.94, 0.98] },
  low: { opening: [0.46, 0.1, 1.06, 1], other: [0.5, 0.1, 1, 0.96] },
} as const;

export function shotOf(stop: Stop, agentIds: readonly string[], layout: Layout): Shot {
  const boxes = BOXES[layout];
  const view = stop === 'opening' || agentIds.length > 0 ? VIEWS[stop] : VIEWS.opening;
  return {
    ...view,
    agentIds,
    box: stop === 'opening' ? boxes.opening : boxes.other,
    // On a phone the whole office is smaller than its names.
    quiet: (layout === 'narrow' || layout === 'low') && view.of === 'room',
  };
}

/** The pictures in `stills` show this much of the opening view around its `size`. */
export const STILL_MARGIN = 1.1;

/** Where such a picture covers the opening view exactly, whatever the shape of the window. */
export function stillBox(layout: Layout) {
  const [left, top, right, bottom] = BOXES[layout].opening;
  const [width, height] = [(right - left) * STILL_MARGIN, (bottom - top) * STILL_MARGIN];
  return {
    left: `${((left + right - width) / 2) * 100}%`,
    top: `${((top + bottom - height) / 2) * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  };
}
