import { describe, expect, it } from 'vitest';
import { DOOR, ROOM } from '../plan/layout';
import { isFree } from '../plan/walkways';
import type { Stride } from './keys';
import { Walker } from './walk';

const walking = (...strides: Stride[]) => {
  const walker = new Walker();
  strides.forEach((stride) => walker.held.set(stride, stride));
  return walker;
};

describe('Walker', () => {
  it('starts inside and is stopped by walls and furniture', () => {
    const walker = walking('ahead');
    expect(isFree(walker)).toBe(true);
    for (let i = 0; i < 900; i++) {
      walker.look(Math.sin(i / 40) * 0.05, 0);
      walker.step(1 / 30, []);
      expect(isFree(walker)).toBe(true);
    }
    expect(walker.x).toBeGreaterThan(ROOM.west);
  });

  it('goes where it looks, to the right with D, and faster with Shift', () => {
    const start = new Walker();
    const [ahead, right, run] = [walking('ahead'), walking('right'), walking('ahead', 'run')];
    for (const walker of [ahead, right, run]) walker.step(0.05, []);
    expect(ahead.x).toBeGreaterThan(start.x);
    expect(ahead.z).toBeCloseTo(start.z);
    expect(right.z).toBeGreaterThan(start.z);
    expect(run.x - start.x).toBeGreaterThan((ahead.x - start.x) * 1.5);
  });

  it('is stopped by people, but can always leave somebody who came too close', () => {
    const walker = walking('ahead');
    const person = { x: walker.x + 1.2, z: DOOR.z };
    for (let i = 0; i < 90; i++) walker.step(1 / 30, [person]);
    expect(person.x - walker.x).toBeGreaterThan(0.5);
    expect(person.x - walker.x).toBeLessThan(0.7);

    const close = { x: walker.x + 0.3, z: walker.z };
    const { x } = walker;
    walker.held.clear();
    walker.held.set('KeyS', 'back');
    walker.step(1 / 30, [close]);
    expect(walker.x).toBeLessThan(x);
  });

  it('turns and nods with the arrow keys', () => {
    const walker = walking('lookRight', 'lookUp');
    const { heading, pitch, x } = walker;
    walker.look(...walker.nod(0.1));
    walker.step(0.1, []);
    expect(walker.heading).toBeLessThan(heading);
    expect(walker.pitch).toBeGreaterThan(pitch);
    expect(walker.x).toBe(x);
  });
});
