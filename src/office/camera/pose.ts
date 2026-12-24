import type { Point } from '../plan/layout';

type Vector = readonly [x: number, y: number, z: number];
const { PI, sin, cos, tan, atan } = Math;

/** A camera, described from what it looks at. `turn` 0 stands in the south, a quarter turn in the east. */
export interface Pose {
  target: Vector;
  turn: number;
  /** Height above the horizon. */
  tilt: number;
  distance: number;
  /** Vertical, in degrees. */
  fov: number;
}

/** From the target to the camera, and what is right and up in the picture. */
export const axes = (turn: number, tilt: number) => ({
  back: [sin(turn) * cos(tilt), sin(tilt), cos(turn) * cos(tilt)] as Vector,
  right: [cos(turn), 0, -sin(turn)] as Vector,
  up: [-sin(turn) * sin(tilt), cos(tilt), -cos(turn) * sin(tilt)] as Vector,
});

export const along = (from: Vector, direction: Vector, length: number): Vector => [
  from[0] + direction[0] * length,
  from[1] + direction[1] * length,
  from[2] + direction[2] * length,
];

export const positionOf = ({ target, turn, tilt, distance }: Pose): Vector =>
  along(target, axes(turn, tilt).back, distance);

/** Seen from an eye. `heading` 0 looks south, `pitch` is up. */
export function fromEye(eye: Vector, heading: number, pitch: number, distance: number, fov: number): Pose {
  const [turn, tilt] = [heading + PI, -pitch];
  return { target: along(eye, axes(turn, tilt).back, -distance), turn, tilt, distance, fov };
}

/** Metres that fit into the height of the picture, at the target. */
const height = ({ distance, fov }: Pose) => 2 * distance * tan((fov * PI) / 360);

/** On the way from one camera to another. What is seen shrinks evenly, although the lens changes too. */
export function between(a: Pose, b: Pose, share: number): Pose {
  const mix = (from: number, to: number) => from + (to - from) * share;
  const fov = mix(a.fov, b.fov);
  const seen = height(a) * (height(b) / height(a)) ** share;
  return {
    target: [mix(a.target[0], b.target[0]), mix(a.target[1], b.target[1]), mix(a.target[2], b.target[2])],
    turn: a.turn + shortest(b.turn - a.turn) * share,
    tilt: mix(a.tilt, b.tilt),
    distance: seen / (2 * tan((fov * PI) / 360)),
    fov,
  };
}

/** The same angle, at most half a turn away. */
export const shortest = (angle: number) => angle - 2 * PI * Math.round(angle / (2 * PI));

/** What a point of the picture shows at this height of the room. `x` and `y` go from -1 to 1, up and right. */
export function pointAt(pose: Pose, x: number, y: number, aspect: number, level: number): Point {
  const { back, right, up } = axes(pose.turn, pose.tilt);
  const half = tan((pose.fov * PI) / 360);
  const eye = positionOf(pose);
  const ray = along(along(along([0, 0, 0], back, -1), right, x * half * aspect), up, y * half);
  const [px, , pz] = along(eye, ray, (level - eye[1]) / ray[1]);
  return { x: px, z: pz };
}

const EYES_FIELD_OF_VIEW = 50;

/** The lens for looking at a screen of this width: wider in a narrow picture, so that no text is cut off. */
export function fieldOfViewFor(width: number, distance: number, aspect: number): number {
  // The near edge of a screen seen from above looks larger than its middle.
  const half = (width / 2) * 1.2;
  return Math.max(EYES_FIELD_OF_VIEW, (atan(half / (distance * aspect)) * 360) / PI);
}
