import type { Person } from '../plan/crowd';
import { DOOR, ROOM, type Point } from '../plan/layout';
import { isFree, slide } from '../plan/walkways';
import type { Stride } from './keys';

export const EYE_LEVEL = 1.56;
const PACE = 2.3;
const RUN = 4.2;
const TURN = 2;
const NOD = 1.1;
/** The user takes up a little more room than the figures, so the camera never ends up inside a wall. */
const WIDTH = 0.26;
/** Between the user and somebody else. */
const APART = 0.55;
const REACH = 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** The user on foot. `heading` is where they look, 0 is south; `pitch` is up. */
export class Walker implements Point {
  x = ROOM.west + 0.9;
  z: number = DOOR.z;
  heading = Math.PI / 2;
  pitch = -0.05;
  /** What is held down, by key or button. */
  readonly held = new Map<string, Stride>();

  look(dx: number, dy: number) {
    this.heading -= dx;
    this.pitch = Math.min(1.2, Math.max(-1.2, this.pitch - dy));
  }

  /** How far the arrow keys turn the head in this time: to the right and down. */
  nod(dt: number): readonly [dx: number, dy: number] {
    return [this.#pull('lookRight', 'lookLeft') * TURN * dt, this.#pull('lookDown', 'lookUp') * NOD * dt];
  }

  step(dt: number, people: Iterable<Point>) {
    const ahead = this.#pull('ahead', 'back');
    const aside = this.#pull('right', 'left');
    if (!ahead && !aside) return;
    const share = ((this.#has('run') ? RUN : PACE) * dt) / Math.hypot(ahead, aside);
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const x = this.x + (sin * ahead - cos * aside) * share;
    const z = this.z + (cos * ahead + sin * aside) * share;
    let next: Point = slide(this, { x: Math.max(x, ROOM.west + WIDTH), z }, WIDTH);
    for (const person of people) {
      const [before, after] = [distance(this, person), distance(next, person)];
      if (after >= APART || after >= before) continue;
      // Around them, if there is room. Somebody who came too close can always be left.
      const reach = Math.min(APART, before) / (after || 1);
      const around = { x: person.x + (next.x - person.x) * reach, z: person.z + (next.z - person.z) * reach };
      next = isFree(around, WIDTH) ? around : this;
    }
    [this.x, this.z] = [next.x, next.z];
  }

  /** The person the user stands in front of. */
  facing(people: Iterable<Person>): Person | null {
    let best: Person | null = null;
    let least = REACH;
    for (const person of people) {
      const away = distance(this, person);
      const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
      const straight = ((person.x - this.x) * sin + (person.z - this.z) * cos) / (away || 1);
      if (away < least && straight > 0.75) [best, least] = [person, away];
    }
    return best;
  }

  #has(stride: Stride) {
    return [...this.held.values()].includes(stride);
  }
  #pull(one: Stride, other: Stride) {
    return Number(this.#has(one)) - Number(this.#has(other));
  }
}
