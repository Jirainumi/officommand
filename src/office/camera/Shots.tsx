import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { useReducedMotion } from '../../client';
import { ahead } from '../plan/layout';
import { screenOf } from '../scene/Equipment';
import type { World } from '../world';
import { FIELD_OF_VIEW, REACH } from './framing';
import { axes, between, fromEye, positionOf, type Pose } from './pose';

/** One picture of the office on the landing page. A new object starts a new flight. */
export interface Shot {
  /** The whole room, the people in `agentIds`, or the screen of the first of them, seen over their shoulder. */
  of: 'room' | 'people' | 'screen';
  agentIds: readonly string[];
  /** Where the camera stands and how high, in radians. `turn` 0 is the south, a quarter turn the east. */
  turn: number;
  tilt: number;
  /** Metres that have to fit into `box`. Around people it is the space they get on top of their distance. */
  size: readonly [width: number, height: number];
  /** The part of the picture that nothing else covers, from 0 to 1. */
  box: readonly [left: number, top: number, right: number, bottom: number];
  /** Only whoever is waiting for the user keeps their name. */
  quiet: boolean;
}

interface View {
  place: string;
  pose: Pose;
  /** Where in the picture the camera's target is drawn, from 0 to 1. */
  x: number;
  y: number;
}

const SECONDS = 1.5;
/** Always from as far as the stills of the landing page are taken, so that they fit in a window of any shape. */
const ROOM_DISTANCE = 17.07 / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
const CHEST = 0.9;
const { PI, atan, atan2, hypot, max, min, sin, tan } = Math;

interface ShotsProps {
  world: World;
  shot: Shot;
  /** The first picture is on the screen. */
  onDrawn: () => void;
}

/** Flies from one shot to the next. Takes the place of `Rig` where the page decides what is seen. */
export function Shots({ world, shot, onDrawn }: ShotsProps) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const still = useReducedMotion();
  const now = useRef<View | null>(null);
  const goal = useRef<View | null>(null);
  const drawn = useRef(false);
  const flight = useRef({ shot: null as Shot | null, place: '', from: null as View | null, done: 1 });

  // Before everything else, so that labels and walls use the camera of this very frame.
  useFrame((_, delta) => {
    if (now.current && !drawn.current) {
      drawn.current = true;
      onDrawn();
    }
    world.reading = shot.of === 'screen' ? (shot.agentIds[0] ?? null) : null;
    // Whoever has just left keeps the picture until the page asks for somebody else.
    const to = viewOf(shot, world, size.width / max(1, size.height)) ?? goal.current;
    if (!to) return;
    goal.current = to;
    if (shot !== flight.current.shot || to.place !== flight.current.place) {
      flight.current = { shot, place: to.place, from: now.current, done: 0 };
    }
    const { from } = flight.current;
    const done = (flight.current.done = still ? 1 : min(1, flight.current.done + min(delta, 0.05) / SECONDS));
    const share = done * done * (3 - 2 * done);
    const sway = still || shot.of === 'screen' ? 0 : 0.035 * sin(world.clock * 0.16);
    const pose = from ? between(from.pose, to.pose, share) : to.pose;
    const x = from ? from.x + (to.x - from.x) * share : to.x;
    const y = from ? from.y + (to.y - from.y) * share : to.y;
    now.current = { place: to.place, pose, x, y };

    const swayed = { ...pose, turn: pose.turn + sway };
    camera.position.set(...positionOf(swayed));
    camera.lookAt(...pose.target);
    camera.fov = pose.fov;
    camera.near = max(0.08, pose.distance - REACH);
    camera.far = pose.distance + REACH;
    const { width, height } = size;
    camera.setViewOffset(width, height, (0.5 - x) * width, (0.5 - y) * height, width, height);
  }, -2);

  return null;
}

function viewOf({ of, agentIds, turn, tilt, size, box }: Shot, world: World, aspect: number): View | null {
  const [left, top, right, bottom] = box;
  const spot = { x: (left + right) / 2, y: (top + bottom) / 2 };
  /** Metres the whole picture is high when this much fits into the box. */
  const high = (width: number, height: number) => max(width / ((right - left) * aspect), height / (bottom - top));
  const fromAfar = (metres: number) => metres / 2 / tan((FIELD_OF_VIEW * PI) / 360);
  if (of === 'room') {
    const fov = (atan(high(...size) / 2 / ROOM_DISTANCE) * 360) / PI;
    return { place: of, pose: { target: [0, 0.55, -0.2], turn, tilt, distance: ROOM_DISTANCE, fov }, ...spot };
  }

  const people = agentIds.flatMap((id) => world.crowd.people.get(id) ?? []);
  const [first] = people;
  if (!first) return null;

  const screen = of === 'screen' && screenOf(first);
  if (screen) {
    const shrink = screen.portable ? 0.6 : 1;
    // Far enough to the side for the head not to cover the screen.
    const eye = ahead(ahead(screen, screen.heading, 1.6 * shrink), screen.heading + turn, 1.02 * shrink);
    const [dx, dy, dz] = [screen.x - eye.x, -0.5 * shrink, screen.z - eye.z];
    const distance = hypot(dx, dy, dz);
    const fov = (atan((high(...size) * shrink) / 2 / distance) * 360) / PI;
    const pose = fromEye([eye.x, screen.y - dy, eye.z], atan2(dx, dz), atan2(dy, hypot(dx, dz)), distance, fov);
    return { place: of, pose, ...spot };
  }

  const x = people.reduce((sum, person) => sum + person.x, 0) / people.length;
  const z = people.reduce((sum, person) => sum + person.z, 0) / people.length;
  const { right: across, up } = axes(turn, tilt);
  const apart = (axis: readonly [number, number, number]) =>
    2 * max(...people.map((person) => Math.abs((person.x - x) * axis[0] + (person.z - z) * axis[2])));
  const distance = fromAfar(high(size[0] + apart(across), size[1] + apart(up)));
  return { place: 'people', pose: { target: [x, CHEST, z], turn, tilt, distance, fov: FIELD_OF_VIEW }, ...spot };
}
