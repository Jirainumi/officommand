import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_MOVES } from '../../client/store';
import { ROOM } from '../plan/layout';
import { HOME } from './framing';
import { Orbit, TILT, ZOOM } from './orbit';
import { between, fieldOfViewFor, fromEye, pointAt, positionOf, type Pose } from './pose';

const { west, east, north, south, height } = ROOM;
const LAPTOP = 1.6;

/** A point of the room in the picture, both from -1 to 1. */
const project = (pose: Pose, aspect: number, ...at: [number, number, number]) => {
  const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 1000);
  camera.position.set(...positionOf(pose));
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  return new Vector3(...at).project(camera);
};
const settle = (orbit: Orbit) => {
  for (let i = 0; i < 300; i++) orbit.update(1 / 60, false);
  return orbit.pose;
};

describe('the home view', () => {
  it('has the same angle in every window', () => {
    for (const aspect of [0.4, 0.9, 1.6, 2.4]) {
      expect(new Orbit(aspect).pose).toMatchObject({ turn: Math.PI / 4, tilt: Math.PI / 6 });
    }
  });

  it('shows the whole width everywhere, and cuts no more than tips above and below', () => {
    for (const aspect of [0.4, 0.6, 0.9, 1.2, 1.6, 2.4]) {
      const { pose } = new Orbit(aspect);
      for (const x of [west, east]) {
        for (const z of [north, south]) {
          expect(Math.abs(project(pose, aspect, x, 0, z).x), `${aspect}`).toBeLessThan(1);
        }
      }
      for (const [x, y, z] of [
        [west, height, north + 2.5],
        [west + 2.5, height, north],
        [east, 0, south - 2.5],
        [east - 2.5, 0, south],
      ] as const) {
        expect(Math.abs(project(pose, aspect, x, y, z).y), `${aspect}`).toBeLessThan(1);
      }
    }
  });

  it('is close in a wide window', () => {
    const { pose } = new Orbit(2);
    const highest = project(pose, 2, west, height, north).y;
    const lowest = project(pose, 2, east, 0, south).y;
    expect(highest - lowest).toBeGreaterThan(1.9);
  });

  it('goes along with the shape of the window, a view of the user does not', () => {
    const orbit = new Orbit(LAPTOP);
    orbit.resize(0.8, false);
    expect(settle(orbit).distance).toBeCloseTo(new Orbit(LAPTOP).pose.distance);
    orbit.resize(LAPTOP, false);
    orbit.resize(0.8, true);
    expect(settle(orbit).distance).toBeCloseTo(new Orbit(0.8).pose.distance);
  });

  it('comes back from everywhere, the short way round', () => {
    const orbit = new Orbit(LAPTOP);
    const home = orbit.pose;
    for (const move of CAMERA_MOVES) orbit.step(move);
    for (let i = 0; i < 9; i++) orbit.step('turnLeft');
    const { turn } = settle(orbit);
    orbit.reset();
    const back = settle(orbit);
    expect(Math.abs(back.turn - turn)).toBeLessThanOrEqual(Math.PI);
    expect(positionOf(back).map((value) => value.toFixed(3))).toEqual(
      positionOf(home).map((value) => value.toFixed(3)),
    );
  });
});

describe('the limits', () => {
  it('keeps the camera between the floor and the top', () => {
    const orbit = new Orbit(LAPTOP);
    orbit.turn(0, 9);
    expect(settle(orbit).tilt).toBeCloseTo(TILT.max);
    orbit.turn(0, -9);
    expect(settle(orbit).tilt).toBeCloseTo(TILT.min);
  });

  it('zooms from half to five times the home view', () => {
    const orbit = new Orbit(LAPTOP);
    const home = orbit.pose.distance;
    for (let i = 0; i < 20; i++) orbit.step('closer');
    expect(settle(orbit).distance).toBeCloseTo(home / ZOOM.in);
    for (let i = 0; i < 20; i++) orbit.step('farther');
    expect(settle(orbit).distance).toBeCloseTo(home * ZOOM.out);
  });

  it('looks at a point in the office', () => {
    for (const move of ['left', 'right', 'up', 'down'] as const) {
      const orbit = new Orbit(LAPTOP);
      for (let i = 0; i < 20; i++) orbit.step(move);
      const [x, , z] = settle(orbit).target;
      expect(x).toBeGreaterThanOrEqual(west);
      expect(x).toBeLessThanOrEqual(east);
      expect(z).toBeGreaterThanOrEqual(north);
      expect(z).toBeLessThanOrEqual(south);
    }
  });
});

describe('a step', () => {
  it('turns by 45 degrees, comes a third closer and pans a fifth of the width', () => {
    const orbit = new Orbit(LAPTOP);
    const home = orbit.pose;
    orbit.step('turnLeft');
    expect(settle(orbit).turn - home.turn).toBeCloseTo(Math.PI / 4);
    orbit.step('turnRight');
    orbit.step('closer');
    expect(home.distance / settle(orbit).distance).toBeCloseTo(4 / 3);
    orbit.step('farther');

    const [x, y, z] = settle(orbit).target;
    orbit.step('right');
    // The picture is 2 wide, and what was in the middle is now on the left.
    expect(project(settle(orbit), LAPTOP, x, y, z).x).toBeCloseTo(-0.4);
  });

  it('counts twice when it comes twice, and goes on while a key is held', () => {
    const orbit = new Orbit(LAPTOP);
    orbit.step('turnLeft');
    orbit.step('turnLeft');
    expect(orbit.goal.turn - HOME.turn).toBeCloseTo(Math.PI / 2);
    orbit.held.set('KeyQ', { move: 'turnLeft', seconds: 0 });
    for (let i = 0; i < 12; i++) orbit.update(1 / 60, false);
    expect(orbit.goal.turn - HOME.turn).toBeCloseTo(Math.PI / 2);
    settle(orbit);
    expect(orbit.goal.turn - HOME.turn).toBeGreaterThan(Math.PI);
  });

  it('glides, and stands at once with reduced motion', () => {
    const orbit = new Orbit(LAPTOP);
    orbit.step('turnLeft');
    orbit.update(1 / 60, false);
    expect(orbit.pose.turn).toBeLessThan(orbit.goal.turn);
    orbit.update(1 / 60, true);
    expect(orbit.pose.turn).toBe(orbit.goal.turn);
  });
});

it('zooms to the spot under the mouse', () => {
  const orbit = new Orbit(LAPTOP);
  const before = orbit.spotAt(0.3, -0.2);
  orbit.zoom(1.5, before);
  const after = orbit.spotAt(0.3, -0.2);
  expect(after.x).toBeCloseTo(before.x, 1);
  expect(after.z).toBeCloseTo(before.z, 1);
});

it('comes closer to somebody without changing the angle', () => {
  const orbit = new Orbit(LAPTOP);
  orbit.turn(1, 0.2);
  const { turn, tilt, distance } = settle(orbit);
  orbit.lookAt({ x: 3, z: 2 });
  orbit.approach();
  expect(settle(orbit)).toMatchObject({ turn, tilt });
  expect(orbit.pose.distance).toBeLessThan(distance / 2);
  expect(orbit.pose.target[0]).toBeCloseTo(3);
});

describe('a pose', () => {
  it('tells what a point of the picture shows', () => {
    const { pose } = new Orbit(LAPTOP);
    const { x, z } = pointAt(pose, 0.4, -0.3, LAPTOP, 1);
    const seen = project(pose, LAPTOP, x, 1, z);
    expect(seen.x).toBeCloseTo(0.4);
    expect(seen.y).toBeCloseTo(-0.3);
  });

  it('puts the eye where it belongs, looking ahead', () => {
    const pose = fromEye([1, 1.5, 2], Math.PI / 2, 0, 2, 60);
    positionOf(pose).forEach((value, i) => expect(value).toBeCloseTo([1, 1.5, 2][i]!));
    expect(pose.target[0]).toBeCloseTo(3);
  });

  it('goes from above to eye level the short way, always downwards', () => {
    const { pose } = new Orbit(LAPTOP);
    const eye = fromEye([-8, 1.56, 3], Math.PI / 2, 0, 2, 62);
    let last = Infinity;
    for (let share = 0; share <= 1; share += 0.05) {
      const [, y] = positionOf(between(pose, eye, share));
      expect(y).toBeLessThan(last);
      last = y;
    }
    expect(Math.abs(between(pose, eye, 1).turn - pose.turn)).toBeLessThanOrEqual(Math.PI);
  });
});

describe('fieldOfViewFor', () => {
  it('shows the whole width of a screen in any picture', () => {
    for (const aspect of [0.4, 0.56, 0.78, 1, 1.8]) {
      const half = Math.tan((fieldOfViewFor(0.6, 0.7, aspect) * Math.PI) / 360) * 0.7 * aspect;
      expect(half).toBeGreaterThan(0.33);
    }
  });
});
