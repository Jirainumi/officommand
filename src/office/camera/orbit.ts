import type { CameraMove } from '../../client';
import { ROOM, type Point } from '../plan/layout';
import { FIELD_OF_VIEW, frameOffice, HOME, LEVEL } from './framing';
import { pointAt, shortest, type Pose } from './pose';

interface View extends Point {
  turn: number;
  tilt: number;
  distance: number;
}

const DEGREE = Math.PI / 180;
export const TILT = { min: 18 * DEGREE, max: 72 * DEGREE } as const;
/** How much closer and farther than at home. */
export const ZOOM = { in: 5, out: 2 } as const;
/** To somebody. */
const CLOSE = 3.5;

const STEP = { turn: 45 * DEGREE, zoom: 4 / 3, pan: 0.2 } as const;
/** A key that is held down goes on after this many seconds, and takes one step in as many. */
const HOLD = 0.35;

/** How quickly the picture follows. A drag has to stay under the finger, a step may be watched. */
const PACE = { drag: 12, step: 7 } as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The camera outside: turns around a point in the office. Changes move the goal, the picture glides after it. */
export class Orbit {
  /** Keys that are held down, by their place on the keyboard. */
  readonly held = new Map<string, { move: CameraMove; seconds: number }>();
  /** Under a finger or the mouse. */
  isHeld = false;
  #aspect: number;
  #home: ReturnType<typeof frameOffice>;
  #goal: View;
  #view: View;
  #pace: number = PACE.step;

  constructor(aspect: number) {
    this.#aspect = aspect;
    this.#home = frameOffice(aspect);
    this.#goal = { ...HOME, ...this.#home };
    this.#view = { ...this.#goal };
  }

  /** The picture has another shape. Only the home view goes along; a view the user chose stays as it is. */
  resize(aspect: number, isHome: boolean) {
    if (aspect === this.#aspect) return;
    this.#aspect = aspect;
    this.#home = frameOffice(aspect);
    if (isHome) Object.assign(this.#goal, this.#home);
  }

  reset() {
    const { turn } = this.#goal;
    this.#change(PACE.step, { ...HOME, ...this.#home, turn: turn + shortest(HOME.turn - turn) });
  }

  /** Closer, but never farther away, and from the present angle. */
  approach() {
    this.#change(PACE.step, { distance: Math.min(this.#goal.distance, this.#home.distance / CLOSE) });
  }

  lookAt({ x, z }: Point) {
    this.#goal.x = clamp(x, ROOM.west, ROOM.east);
    this.#goal.z = clamp(z, ROOM.north, ROOM.south);
  }

  turn(turn: number, tilt: number, pace: number = PACE.drag) {
    const goal = this.#goal;
    this.#change(pace, { turn: goal.turn + turn, tilt: clamp(goal.tilt + tilt, TILT.min, TILT.max) });
  }

  /** By itself, without disturbing what glides. */
  drift(turn: number) {
    this.#goal.turn += turn;
    this.#view.turn += turn;
  }

  /** `around` stays where it is in the picture. */
  zoom(factor: number, around: Point = this.#goal, pace: number = PACE.drag) {
    const { x, z, distance } = this.#goal;
    // After a change of the window the present distance may be outside the limits. That must not cause a jump.
    const min = Math.min(distance, this.#home.distance / ZOOM.in);
    const max = Math.max(distance, this.#home.distance * ZOOM.out);
    const next = clamp(distance / factor, min, max);
    const share = next / distance;
    this.#change(pace, { distance: next });
    this.lookAt({ x: around.x + (x - around.x) * share, z: around.z + (z - around.z) * share });
  }

  /** Metres to the right and away from the camera. */
  pan(right: number, away: number, pace: number = PACE.drag) {
    const { x, z, turn } = this.#goal;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    this.#pace = pace;
    this.lookAt({ x: x + right * cos - away * sin, z: z - right * sin - away * cos });
  }

  /** Moves the office along with a finger, from one point of the picture to another. */
  drag(from: Point, to: Point) {
    this.#pace = PACE.drag;
    this.lookAt({ x: this.#goal.x + from.x - to.x, z: this.#goal.z + from.z - to.z });
  }

  /** The spot in the office at a point of the picture; both from -1 to 1. */
  spotAt(x: number, y: number): Point {
    return pointAt(poseOf(this.#goal), x, y, this.#aspect, LEVEL);
  }

  step(move: CameraMove, share = 1) {
    const { distance } = this.#goal;
    const width = 2 * distance * Math.tan((FIELD_OF_VIEW * DEGREE) / 2) * this.#aspect;
    const metres = STEP.pan * width * share;
    const pace = PACE.step;
    switch (move) {
      case 'left':
        return this.pan(-metres, 0, pace);
      case 'right':
        return this.pan(metres, 0, pace);
      case 'up':
        return this.pan(0, metres, pace);
      case 'down':
        return this.pan(0, -metres, pace);
      case 'closer':
        return this.zoom(STEP.zoom ** share, undefined, pace);
      case 'farther':
        return this.zoom(STEP.zoom ** -share, undefined, pace);
      // The way the front of the office goes, as when it is dragged.
      case 'turnLeft':
        return this.turn(STEP.turn * share, 0, pace);
      case 'turnRight':
        return this.turn(-STEP.turn * share, 0, pace);
    }
  }

  update(dt: number, still: boolean) {
    for (const key of this.held.values()) {
      key.seconds += dt;
      if (key.seconds > HOLD) this.step(key.move, dt / HOLD);
    }
    if (still) return this.arrive();
    const share = 1 - Math.exp(-dt * this.#pace);
    const [view, goal] = [this.#view, this.#goal];
    for (const key of ['x', 'z', 'turn', 'tilt'] as const) view[key] += (goal[key] - view[key]) * share;
    view.distance *= (goal.distance / view.distance) ** share;
  }

  /** No more gliding. */
  arrive() {
    this.#view = { ...this.#goal };
  }

  get goal(): Readonly<View> {
    return this.#goal;
  }
  get pose(): Pose {
    return poseOf(this.#view);
  }

  #change(pace: number, view: Partial<View>) {
    this.#pace = pace;
    Object.assign(this.#goal, view);
  }
}

const poseOf = ({ x, z, turn, tilt, distance }: View): Pose => ({
  target: [x, LEVEL, z],
  turn,
  tilt,
  distance,
  fov: FIELD_OF_VIEW,
});
