import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import { isInside, useOffice, useReducedMotion } from '../../client';
import type { CameraRequest } from '../../client/store';
import { LAPTOP, MONITOR, screenOf } from '../scene/Equipment';
import type { World } from '../world';
import { REACH } from './framing';
import { between, fieldOfViewFor, fromEye, positionOf, type Pose } from './pose';
import { EYE_LEVEL } from './walk';

/** Seconds from above down to eye level, and back. */
const FLIGHT = 0.55;
/** Slowly round by itself: about three minutes for once around. */
const TURNING = 0.035;
const ON_FOOT = 62;

/** Carries out what the store asks of the camera, every frame. */
export function Rig({ world }: { world: World }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree(({ size }) => size.width / Math.max(1, size.height));
  const still = useReducedMotion();
  const turning = useOffice((state) => state.settings.turning);
  const now = useRef<Pose | null>(null);
  const flight = useRef({ place: '', from: null as Pose | null, done: 1 });

  useEffect(() => {
    const { orbit } = world;
    let asked: CameraRequest | null = null;
    const obey = (request: CameraRequest) => {
      // Whoever comes out of the office finds the view they left.
      if (isInside(request) || request === asked) return;
      asked = request;
      if (request.kind === 'home') orbit.reset();
      if ('agentId' in request) orbit.approach();
    };
    obey(useOffice.getState().camera);
    return useOffice.subscribe((state, previous) => {
      obey(state.camera);
      if (state.step && state.step !== previous.step) orbit.step(state.step.move);
    });
  }, [world]);

  // Before everything else, so that labels and walls use the camera of this very frame.
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const { orbit } = world;
    const { camera: request } = useOffice.getState();
    const inside = isInside(request);

    if (!inside) {
      orbit.resize(aspect, request.kind === 'home');
      const person = 'agentId' in request && world.crowd.people.get(request.agentId);
      if (person) orbit.lookAt(person);
      if (turning && !still && !orbit.isHeld) orbit.drift(TURNING * dt);
      orbit.update(dt, still || now.current === null);
    }

    const goal = inside ? poseInside(request, world, aspect) : orbit.pose;
    if (!goal) return;
    const place = !inside ? 'outside' : 'agentId' in request ? request.agentId : 'walk';
    if (place !== flight.current.place) {
      flight.current = { place, from: now.current, done: still ? 1 : 0 };
    }
    const { from } = flight.current;
    const done = (flight.current.done = Math.min(1, flight.current.done + dt / FLIGHT));
    const pose = from && done < 1 ? between(from, goal, done * done * (3 - 2 * done)) : goal;
    now.current = pose;

    camera.position.set(...positionOf(pose));
    camera.lookAt(...pose.target);
    camera.fov = pose.fov;
    // The home view is far away. A tight range keeps the depth exact there.
    camera.near = Math.max(0.08, pose.distance - REACH);
    camera.far = pose.distance + REACH;
    camera.updateProjectionMatrix();
  }, -2);

  return null;
}

const eye = new Vector3();
/** Where the user is in the office. `null` while the agent they look through is not drawn yet. */
function poseInside(request: CameraRequest, world: World, aspect: number): Pose | null {
  if (!('agentId' in request)) {
    const { x, z, heading, pitch } = world.walker;
    return fromEye([x, EYE_LEVEL, z], heading, pitch, 2, ON_FOOT);
  }
  const person = world.crowd.people.get(request.agentId);
  const figure = world.figures.get(request.agentId);
  if (!person || !figure) return null;
  const [sin, cos] = [Math.sin(person.heading), Math.cos(person.heading)];
  figure.head.getWorldPosition(eye);
  const { x, y, z } = eye.add({ x: sin * 0.12, y: 0.2 * figure.scale, z: cos * 0.12 });
  const screen = screenOf(person);
  const [dx, dy, dz] = screen ? [screen.x - x, screen.y - y, screen.z - z] : [sin, -0.12, cos];
  const { width } = screen?.portable ? LAPTOP : MONITOR;
  const distance = Math.hypot(dx, dy, dz);
  return fromEye(
    [x, y, z],
    Math.atan2(dx, dz) + world.glance.heading,
    Math.atan2(dy, Math.hypot(dx, dz)) + world.glance.pitch,
    distance,
    fieldOfViewFor(width, distance, aspect),
  );
}
