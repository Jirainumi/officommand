import { FURNITURE } from './layout';
import { randomFrom } from './random';

/**
 * Table tennis is a game for two. A match exists only as a pair: both are invited at the same moment, the ball
 * waits until both have arrived, and when it ends for one it ends for the other.
 */
export interface Match {
  players: readonly [string, string];
  /** `null` while they are still on their way. */
  startedAt: number | null;
  shots: Shot[];
}

/** Seconds. */
export const PAUSE_BETWEEN_MATCHES = 45;
const LENGTH = 50;

export class TennisTable {
  match: Match | null = null;
  #freeFrom = 0;
  #count = 0;

  /**
   * @param available everybody who has nothing else to do right now, players included
   * @param ready whether somebody stands at the table
   */
  update(now: number, available: readonly string[], ready: (id: string) => boolean): void {
    const { match } = this;
    if (match) {
      const over = match.startedAt !== null && now - match.startedAt >= duration(match.shots);
      if (over || !match.players.every((id) => available.includes(id))) {
        this.match = null;
        this.#freeFrom = now + PAUSE_BETWEEN_MATCHES;
      } else if (match.startedAt === null && match.players.every(ready)) {
        match.startedAt = now;
      }
    } else if (now >= this.#freeFrom && available.length >= 2) {
      const first = this.#count % available.length;
      const players = [available[first]!, available[(first + 1) % available.length]!] as const;
      this.#count++;
      this.match = { players, startedAt: null, shots: planShots(this.#count) };
    }
  }

  /** Which end of the table somebody plays at, or -1. */
  sideOf(id: string): number {
    return this.match ? this.match.players.indexOf(id) : -1;
  }
}

/** The ball on its way from one player to the other. `side` is the one who hits: 0 north, 1 south. */
interface Shot {
  at: number;
  side: 0 | 1;
  from: number;
  bounce: number;
  to: number;
  /** Nobody reaches the ball, the rally is over. */
  missed: boolean;
}

/** Where players hit the ball: distance from the net and height. */
export const HIT = { z: 1.42, y: 1.02 } as const;
const BOUNCE_Z = 0.72;
const BALL = 0.02;
const TABLE = FURNITURE.tennis.height + BALL;
const GRAVITY = 9.8;
/** From racket to table, and from table to racket. The ball keeps its speed along the table. */
const FLIGHT = 0.5;
const RETURN = (FLIGHT * (HIT.z - BOUNCE_Z)) / (HIT.z + BOUNCE_Z);
const STROKE = FLIGHT + RETURN;
const PICK_UP = 1.7;
/** How far a player shifts towards the side the ball went to. */
const RECOVER = 0.3;

const ease = (p: number) => {
  const t = Math.min(1, Math.max(0, p));
  return t * t * (3 - 2 * t);
};

export function planShots(seed: number): Shot[] {
  const random = randomFrom(seed);
  const shots: Shot[] = [];
  let at = 1;
  let side: 0 | 1 = 0;
  while (at < LENGTH) {
    let from = 0;
    const strokes = 5 + Math.floor(random() * 9);
    for (let i = 1; i <= strokes; i++) {
      const to = (random() - 0.5) * 0.9;
      shots.push({ at, side, from, bounce: from + (to - from) * 0.75, to, missed: i === strokes });
      from = to;
      side = side === 0 ? 1 : 0;
      at += STROKE;
    }
    at += PICK_UP;
  }
  return shots;
}

export const duration = (shots: readonly Shot[]): number => shots.at(-1)!.at + PICK_UP + STROKE;

export interface Play {
  /** Relative to the middle of the table. */
  ball: { x: number; y: number; z: number };
  /** Where the players have to be, sideways, and how far their stroke is: 0 waiting, 1 hitting. */
  players: [{ x: number; swing: number }, { x: number; swing: number }];
}

export function playAt(shots: readonly Shot[], t: number): Play {
  let index = shots.findLastIndex((shot) => shot.at <= t);
  if (index < 0) index = 0;
  const shot = shots[index]!;
  const next = shots[index + 1];
  const flown = Math.max(0, t - shot.at);

  const swing = (side: 0 | 1) => {
    const hits = [shot, next].filter((s) => s?.side === side).map((s) => Math.abs(t - s!.at));
    return Math.max(0, 1 - Math.min(...hits, 1) / 0.2);
  };
  const previous = shots[index - 1];
  const stroke = ease(flown / STROKE);
  // After a miss both walk back to the middle.
  const back = shot.missed ? 1 - ease((flown - STROKE) / PICK_UP) : 1;
  const waited = previous && !previous.missed ? previous.to * RECOVER : 0;
  const hitter = (shot.from + (shot.to * RECOVER - shot.from) * stroke) * back;
  const receiver = (waited + (shot.to - waited) * stroke) * back;
  const [north, south] = shot.side === 0 ? [hitter, receiver] : [receiver, hitter];
  const players: Play['players'] = [
    { x: north, swing: swing(0) },
    { x: south, swing: swing(1) },
  ];

  // During the pause after a miss the next player already holds the ball.
  if (next && shot.missed && t > next.at - 0.9) {
    const z = next.side === 0 ? -HIT.z : HIT.z;
    return { ball: { x: next.from, y: HIT.y, z }, players };
  }
  return { ball: ballOn(shot, flown), players };
}

function ballOn(shot: Shot, flown: number): Play['ball'] {
  const direction = shot.side === 0 ? 1 : -1;
  const speed = (HIT.z + BOUNCE_Z) / FLIGHT;
  const z = direction * (flown * speed - HIT.z);
  if (flown <= FLIGHT) {
    const p = flown / FLIGHT;
    return { x: shot.from + (shot.bounce - shot.from) * p, y: arc(HIT.y, TABLE, FLIGHT, flown), z };
  }
  const p = (flown - FLIGHT) / RETURN;
  const x = shot.bounce + (shot.to - shot.bounce) * p;
  const up = arc(TABLE, HIT.y, RETURN, flown - FLIGHT);
  if (flown <= STROKE || !shot.missed) return { x, y: up, z };
  // Past the player the ball drops to the floor and rolls to a stop.
  const rolled = Math.min(1, (flown - STROKE) / 0.7);
  return {
    x: shot.to,
    y: Math.max(BALL, HIT.y - 0.5 * GRAVITY * (flown - STROKE) ** 2),
    z: direction * (HIT.z + rolled * (2 - rolled) * 0.8),
  };
}

/** Height after `t` seconds of a free flight from `a` that is at `b` after `total` seconds. */
const arc = (a: number, b: number, total: number, t: number) =>
  a + ((b - a) / total + 0.5 * GRAVITY * total) * t - 0.5 * GRAVITY * t * t;
