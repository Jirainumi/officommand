import { ROOM } from '../plan/layout';
import { along, axes } from './pose';

/** Like a scale model: from the corner opposite the two decorated walls, through a lens that hides perspective. */
export const HOME = { turn: Math.PI / 4, tilt: Math.PI / 6 } as const;
export const FIELD_OF_VIEW = 12;
/** The camera looks at and turns around points at this height. */
export const LEVEL = 1;
/** Nothing in the office is farther than this from any point the camera looks at. */
export const REACH = 26;

/** Empty tips of the corners, along the wall. In a wide picture they may stick out above and below. */
const TIP = 2;

type Vector = readonly [x: number, y: number, z: number];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The nearest camera that shows the office in a picture of this shape. The angle never changes. */
export function frameOffice(aspect: number): { x: number; z: number; distance: number } {
  const { back, right, up } = axes(HOME.turn, HOME.tilt);
  const { west, east, north, south, height } = ROOM;
  const edge = (cut: number) => {
    const points: Vector[] = [];
    for (const [x, inX] of [[west - 0.3, cut], [east + 0.3, -cut]] as const) {
      for (const [z, inZ] of [[north - 0.3, cut], [south + 0.3, -cut]] as const) {
        for (const at of [[x + inX, z], [x, z + inZ]] as const) {
          points.push([at[0], -0.3, at[1]]);
          // The walls in front are not drawn.
          if (at[0] < west || at[1] < north) points.push([at[0], height + 0.1, at[1]]);
        }
      }
    }
    return points;
  };
  const [whole, trimmed] = [edge(0), edge(TIP)];
  const tall = Math.tan((FIELD_OF_VIEW * Math.PI) / 360) * 0.96;
  const wide = tall * aspect;

  let target: Vector = [0, LEVEL, 0];
  let distance = 80;
  // Perspective makes near things larger, so the middle is found step by step.
  for (let i = 0; i < 12; i++) {
    const seen = (points: Vector[], axis: Vector) =>
      points.map((point) => {
        const from = along(point, target, -1);
        return { at: dot(from, axis), nearer: dot(from, back) };
      });
    const [across, upright] = [seen(whole, right), seen(trimmed, up)];
    distance = Math.max(
      ...across.map(({ at, nearer }) => nearer + Math.abs(at) / wide),
      ...upright.map(({ at, nearer }) => nearer + Math.abs(at) / tall),
    );
    const middle = (all: typeof across) => {
      const at = all.map((point) => point.at / (distance - point.nearer));
      return ((Math.max(...at) + Math.min(...at)) / 2) * distance;
    };
    target = along(along(target, right, middle(across)), up, middle(upright));
  }
  // The same picture, described by a target at the right height.
  const down = (target[1] - LEVEL) / back[1];
  const [x, , z] = along(target, back, -down);
  return { x, z, distance: distance + down };
}
