import { describe, expect, it } from 'vitest';
import type { Status } from '../../core/agent';
import { Crowd, isSeated, type Guest, type Surroundings } from './crowd';
import { OUTSIDE, ROOM, SEATS, SPOTS, TENNIS_ENDS } from './layout';
import { findPath, isFree } from './walkways';

const CALM: Surroundings = { viewer: { x: 8, z: 14 }, talkingTo: null, walker: null, still: false };
const guest = (id: string, status: Status, more: Partial<Guest> = {}): Guest => ({
  id,
  status,
  parentId: null,
  project: null,
  ...more,
});
const team = (size: number, status: Status) =>
  Array.from({ length: size }, (_, i) => guest(`a${i}`, status));

function run(crowd: Crowd, seconds: number, check?: () => void, around = CALM) {
  for (let t = 0; t < seconds; t += 1 / 30) {
    crowd.update(1 / 30, around);
    check?.();
  }
}
const person = (crowd: Crowd, id: string) => crowd.people.get(id)!;

describe('the floor plan', () => {
  it('lets people reach every place from the door', () => {
    for (const place of [...SEATS, ...SPOTS, ...TENNIS_ENDS]) {
      expect(isFree(place.access), place.id).toBe(true);
      const path = findPath(OUTSIDE, place.access);
      expect(path.length, place.id).toBeLessThan(25);
      let from = { x: OUTSIDE.x, z: OUTSIDE.z };
      for (const to of path) {
        for (let t = 0; t <= 1; t += 0.05) {
          const at = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
          expect(isFree(at, 0.2), `${place.id} at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`).toBe(true);
        }
        from = to;
      }
    }
  });
});

describe('Crowd', () => {
  it('shows everybody in place at first, and lets later ones in through the door', () => {
    const crowd = new Crowd();
    crowd.sync([guest('a', 'working')]);
    expect(person(crowd, 'a')).toMatchObject({ settled: 1, at: { kind: 'desk' } });

    crowd.sync([guest('a', 'working'), guest('b', 'working')]);
    run(crowd, 0.1);
    expect(person(crowd, 'b').x).toBeLessThan(ROOM.west);
    run(crowd, 20);
    expect(person(crowd, 'b')).toMatchObject({ settled: 1, at: { kind: 'desk' } });
  });

  it('gives everybody a seat of their own when there are more agents than desks', () => {
    const crowd = new Crowd();
    crowd.sync(team(30, 'working'));
    run(crowd, 1);
    const places = [...crowd.people.values()].map((p) => p.at!);
    expect(new Set(places).size).toBe(30);
    const count = (kind: string) => places.filter((p) => p.kind === kind).length;
    expect([count('desk'), count('meeting'), count('lounge')]).toEqual([16, 8, 6]);
  });

  it('keeps everybody even when all seats are taken', () => {
    const crowd = new Crowd();
    crowd.sync(team(70, 'working'));
    run(crowd, 1);
    const places = [...crowd.people.values()].map((p) => p.at!);
    expect(new Set(places).size).toBe(70);
  });

  it('brings 30 people in on foot without walking through anything or anybody', () => {
    const crowd = new Crowd();
    crowd.sync([guest('first', 'idle')]);
    crowd.sync([guest('first', 'idle'), ...team(30, 'working')]);
    let closest = Infinity;
    run(crowd, 75, () => {
      const upright = [...crowd.people.values()].filter((p) => !isSeated(p));
      upright.forEach((p, i) => {
        if (p.at === null) expect(isFree(p, 0.19), `${p.id} ${p.x} ${p.z}`).toBe(true);
        for (const q of upright.slice(i + 1)) {
          closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z));
        }
      });
    });
    expect(closest).toBeGreaterThan(0.3);
    const onTheWay = [...crowd.people.values()].filter((p) => p.at !== p.goal);
    expect(onTheWay.filter(({ guest }) => guest.status === 'working')).toEqual([]);
  });

  it('keeps moving for a long time with a full office at leisure', () => {
    const crowd = new Crowd();
    crowd.sync(team(24, 'idle'));
    const lastArrival = new Map<string, number>();
    let now = 0;
    let longestWalk = 0;
    let everybodyHasAPlace = true;
    run(crowd, 240, () => {
      now += 1 / 30;
      const goals = new Set([...crowd.people.values()].map((p) => p.goal));
      everybodyHasAPlace &&= goals.size === crowd.people.size;
      for (const p of crowd.people.values()) {
        if (p.at !== null) lastArrival.set(p.id, now);
        longestWalk = Math.max(longestWalk, now - (lastArrival.get(p.id) ?? 0));
      }
    });
    // Checked once at the end: an assertion per person and frame takes longer than the simulation.
    expect(everybodyHasAPlace).toBe(true);
    expect(longestWalk).toBeLessThan(35);
  });

  it('puts work before leisure at once and returns to the same desk', () => {
    const crowd = new Crowd();
    crowd.sync([guest('a', 'working'), guest('b', 'working')]);
    const { desk } = person(crowd, 'a');
    crowd.sync([guest('a', 'idle'), guest('b', 'working')]);
    run(crowd, 15);
    expect(person(crowd, 'a').goal).not.toBe(desk);
    crowd.sync([guest('a', 'working'), guest('b', 'working')]);
    expect(person(crowd, 'a').goal).toBe(desk);
    run(crowd, 20);
    expect(person(crowd, 'a')).toMatchObject({ at: desk, settled: 1 });
  });

  it('seats a subagent near its parent', () => {
    const crowd = new Crowd();
    crowd.sync([...team(7, 'working'), guest('sub', 'working', { parentId: 'a5' })]);
    const [parent, sub] = [person(crowd, 'a5'), person(crowd, 'sub')];
    expect(Math.hypot(parent.x - sub.x, parent.z - sub.z)).toBeLessThan(2.6);
  });

  it('gets up and turns to the user while waiting for an answer', () => {
    const crowd = new Crowd();
    crowd.sync([guest('a', 'waiting')]);
    run(crowd, 2);
    const a = person(crowd, 'a');
    expect(a.risen).toBe(1);
    expect(Math.sin(a.heading - Math.atan2(CALM.viewer!.x - a.x, CALM.viewer!.z - a.z))).toBeCloseTo(0);
  });

  it('walks out of the door when an agent disappears', () => {
    const crowd = new Crowd();
    crowd.sync([guest('a', 'working'), guest('b', 'working')]);
    crowd.sync([guest('b', 'working')]);
    run(crowd, 2);
    expect(crowd.people.has('a')).toBe(true);
    let last = { x: 0, z: 0 };
    run(crowd, 20, () => (last = crowd.people.get('a') ?? last));
    expect(crowd.people.has('a')).toBe(false);
    expect(last.x).toBeLessThan(ROOM.west);
  });

  it('turns to the user while talking and back to work afterwards', () => {
    const crowd = new Crowd();
    crowd.sync([guest('a', 'working')]);
    run(crowd, 1);
    const a = person(crowd, 'a');
    const viewer = { x: a.x - Math.sin(a.heading) * 2, z: a.z - Math.cos(a.heading) * 2 };
    const towards = () => Math.cos(a.heading - Math.atan2(viewer.x - a.x, viewer.z - a.z));
    run(crowd, 3, undefined, { ...CALM, viewer, talkingTo: 'a' });
    expect(towards()).toBeGreaterThan(0.99);
    run(crowd, 3);
    expect(towards()).toBeLessThan(-0.99);
  });

  it('plays table tennis only in pairs, and both leave when one gets work', () => {
    const crowd = new Crowd();
    const atTable = () => [...crowd.people.values()].filter((p) => p.goal.kind === 'tennis');
    crowd.sync([guest('a', 'idle'), guest('w', 'working')]);
    run(crowd, 120, () => expect(atTable()).toEqual([]));

    crowd.sync([guest('a', 'idle'), guest('b', 'idle'), guest('w', 'working')]);
    let played = false;
    run(crowd, 40, () => {
      expect([0, 2]).toContain(atTable().length);
      if (crowd.play) {
        played = true;
        expect(atTable().every((p) => p.at === p.goal && p.settled === 1)).toBe(true);
      }
    });
    expect(played).toBe(true);
    expect(crowd.play).not.toBeNull();

    crowd.sync([guest('a', 'idle'), guest('b', 'working'), guest('w', 'working')]);
    run(crowd, 0.1);
    expect(atTable()).toEqual([]);
    expect(crowd.play).toBeNull();
  });

  it('moves nobody step by step when motion is reduced', () => {
    const crowd = new Crowd();
    crowd.sync(team(2, 'idle'));
    crowd.sync([...team(2, 'idle'), guest('new', 'working')]);
    run(crowd, 60, () => expect([...crowd.people.values()].every((p) => p.settled === 1)).toBe(true), {
      ...CALM,
      still: true,
    });
    expect(crowd.play).toBeNull();
  });
});
