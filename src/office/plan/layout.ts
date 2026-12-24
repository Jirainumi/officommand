/** The floor plan in metres: +x is east, +z is south, heading 0 looks south. Shared by the models and the people. */

export interface Point {
  x: number;
  z: number;
}
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const ROOM = { west: -9, east: 9, north: -6.2, south: 5.8, height: 2.9 } as const;

const SOUTH = 0;
const EAST = Math.PI / 2;
const NORTH = Math.PI;
const WEST = -Math.PI / 2;

export const around = (x: number, z: number, width: number, depth: number): Rect => ({
  x0: x - width / 2,
  z0: z - depth / 2,
  x1: x + width / 2,
  z1: z + depth / 2,
});
/** The point `distance` ahead of somebody who stands at `from` and looks along `heading`. */
export const ahead = ({ x, z }: Point, heading: number, distance: number): Point => ({
  x: x + Math.sin(heading) * distance,
  z: z + Math.cos(heading) * distance,
});

export type SeatKind = 'desk' | 'meeting' | 'lounge' | 'bar';
export interface Screen extends Point {
  y: number;
  /** Direction the screen shines in. */
  heading: number;
}
/** Somewhere a person can be. Never more than one at a time. */
export interface Place extends Point {
  id: string;
  kind: SeatKind | 'stand' | 'coffee' | 'look' | 'chat' | 'tennis' | 'outside';
  heading: number;
  /** Where the path ends. From here the person sits down. */
  access: Point;
  /** Height of the seat; 0 is standing. */
  seat: number;
  /** Where the person stands after getting up without leaving. */
  rise: Point;
  /** Seats only: the monitor, or where the laptop is opened. */
  screen?: Screen;
}

export const DOOR = { z: -1.1, width: 1.3, height: 2.15 } as const;
export const MEETING = { ...around(-6.4, -4.15, 5.2, 4.1), door: { x: -4.65, width: 1.2 } } as const;
export const MEETING_TABLE = { x: -6.4, z: -4.2, width: 2.7, depth: 1.1, height: 0.68 } as const;

export const DESK = { width: 1.45, depth: 0.72, height: 0.68 } as const;
/** Two rows of two pods; a pod is two desks side by side, facing another two. */
export const PODS: readonly Point[] = [
  { x: -1.35, z: -1.35 },
  { x: 2.75, z: -1.35 },
  { x: -1.35, z: 2.75 },
  { x: 2.75, z: 2.75 },
];
/** Everything that stands on the floor besides desks and seats. The models are drawn at the same places. */
export const FURNITURE = {
  sofaWest: { x: -8.25, z: 3, heading: EAST, width: 2.5, depth: 0.95 },
  sofaNorth: { x: -5.75, z: 0.9, heading: SOUTH, width: 2.5, depth: 0.95 },
  armchairEast: { x: -4.15, z: 2.95, heading: WEST, width: 0.92, depth: 0.88 },
  armchairSouth: { x: -5.95, z: 4.95, heading: NORTH, width: 0.92, depth: 0.88 },
  coffeeTable: { x: -6.05, z: 2.95, radius: 0.58 },
  bookcase: { x: -8.79, z: 5.07, width: 1.3, depth: 0.36 },
  floorLamp: { x: -8.3, z: 1.2 },
  counter: { x: 5.2, z: -5.87, width: 4.8, depth: 0.64 },
  fridge: { x: 8.3, z: -5.83, width: 0.85, depth: 0.72 },
  island: { x: 5.9, z: -3.95, width: 2.9, depth: 0.75, height: 0.96 },
  tennis: { x: 7.05, z: 1.55, width: 1.42, depth: 2.56, height: 0.72 },
  cooler: { x: -3.58, z: -3.5, heading: EAST, width: 0.36, depth: 0.36 },
  sideboard: { x: -8.76, z: 0.02, width: 0.8, depth: 0.42 },
  bench: { x: 6.9, z: 5.42, width: 1.9, depth: 0.45 },
} as const;
/** Two panels with one upper edge on the north wall: the sign with the name of the program, and the road map. */
export const SIGN = { x: -1.6, y: 1.96, width: 3.84, height: 0.82 } as const;
export const BOARD = { x: 1.62, y: 1.62, width: 2, height: 1.5 } as const;
export const PLANTS: readonly (Point & { size: number })[] = [
  { x: -3.4, z: -5.75, size: 1.05 },
  { x: -8.62, z: 0.72, size: 0.8 },
  { x: -3.6, z: 5.3, size: 1.2 },
  { x: 0.7, z: 5.35, size: 0.95 },
  { x: 5, z: 5.35, size: 1.1 },
  { x: 8.55, z: -2.5, size: 1.2 },
  { x: 8.5, z: 5.35, size: 0.85 },
];

/** Hips this far in front of the desk's edge. */
const REACH = 0.31;

const seats: Place[] = [];
interface Sitting {
  height: number;
  /** All three are measured from the seat, in the direction it faces. */
  access: number;
  rise: number;
  screen: number;
  screenHeight: number;
}
function seat(kind: SeatKind, at: Point, heading: number, sitting: Sitting, access?: Point) {
  seats.push({
    ...at,
    id: `${kind}-${seats.filter((s) => s.kind === kind).length + 1}`,
    kind,
    heading,
    access: access ?? ahead(at, heading, sitting.access),
    seat: sitting.height,
    rise: ahead(at, heading, sitting.rise),
    screen: {
      ...ahead(at, heading, sitting.screen),
      y: sitting.screenHeight,
      heading: heading + Math.PI,
    },
  });
}

const AT_DESK: Sitting = { height: 0.4, access: -0.62, rise: 0, screen: 0.885, screenHeight: 1.02 };
// The seats next to the sign come last: in a small window the mark of somebody waiting there covers the name.
for (const [row, side] of [[2, 1], [0, -1], [2, -1], [0, 1]] as const) {
  for (const dx of [-0.5, 0.5]) {
    for (const pod of PODS.slice(row, row + 2)) {
      const at = { x: pod.x + dx * DESK.width, z: pod.z - side * (DESK.depth + REACH) };
      seat('desk', at, side > 0 ? SOUTH : NORTH, AT_DESK);
    }
  }
}

const AT_TABLE: Sitting = {
  height: 0.4,
  access: -0.6,
  rise: 0,
  screen: 0.66,
  screenHeight: MEETING_TABLE.height + 0.13,
};
for (const side of [1, -1]) {
  for (const dx of [-0.88, 0, 0.88]) {
    const z = MEETING_TABLE.z - side * (MEETING_TABLE.depth / 2 + REACH);
    seat('meeting', { x: MEETING_TABLE.x + dx, z }, side > 0 ? SOUTH : NORTH, AT_TABLE);
  }
}
for (const side of [1, -1]) {
  const at = { x: MEETING_TABLE.x - side * (MEETING_TABLE.width / 2 + REACH), z: MEETING_TABLE.z };
  // Too close to the wall to be reached from behind.
  seat('meeting', at, side * EAST, AT_TABLE, { x: at.x, z: at.z + 0.6 });
}

const ON_LAP: Sitting = { height: 0.38, access: 0.62, rise: 0.42, screen: 0.5, screenHeight: 0.66 };
for (const sofa of [FURNITURE.sofaWest, FURNITURE.sofaNorth]) {
  for (const offset of [-0.72, 0, 0.72]) {
    const at = ahead(ahead(sofa, sofa.heading + EAST, offset), sofa.heading, 0.1);
    seat('lounge', at, sofa.heading, ON_LAP);
  }
}
for (const chair of [FURNITURE.armchairEast, FURNITURE.armchairSouth]) {
  seat('lounge', ahead(chair, chair.heading, 0.08), chair.heading, ON_LAP);
}

const { island } = FURNITURE;
const AT_BAR: Sitting = {
  height: 0.66,
  access: -0.52,
  rise: -0.52,
  screen: 0.62,
  screenHeight: island.height + 0.13,
};
for (const dx of [-1.05, -0.35, 0.35, 1.05]) {
  seat('bar', { x: island.x + dx, z: island.z + island.depth / 2 + 0.3 }, NORTH, AT_BAR);
}
/** In the order in which they are handed out: desks first. */
export const SEATS: readonly Place[] = seats;

const standing = (id: string, kind: Place['kind'], x: number, z: number, heading: number): Place => {
  const at = { x, z };
  return { id, kind, x, z, heading, access: at, seat: 0, rise: at };
};

/** Things to do on one's feet. */
export const SPOTS: readonly Place[] = [
  standing('coffee-1', 'coffee', 3.95, -5.25, NORTH),
  standing('coffee-2', 'coffee', 5.2, -5.25, NORTH),
  standing('fridge', 'coffee', 8.2, -5.1, NORTH),
  standing('cooler-1', 'chat', -2.95, -3.88, SOUTH + 0.1),
  standing('cooler-2', 'chat', -2.85, -3.1, NORTH - 0.1),
  standing('board-1', 'look', 2.6, -4.25, NORTH + 0.47),
  standing('board-2', 'look', 3.35, -4.6, NORTH + 0.8),
  standing('books', 'look', -8.32, 5.05, WEST),
  standing('chat-1', 'chat', 0.35, 0.7, EAST),
  standing('chat-2', 'chat', 1.1, 0.7, WEST),
  standing('chat-3', 'chat', -2.5, 5.2, EAST),
  standing('chat-4', 'chat', -1.75, 5.2, WEST),
  standing('watch-tennis', 'look', 5.35, 1.5, EAST),
];

export const TENNIS_ENDS: readonly [Place, Place] = [
  standing('tennis-north', 'tennis', FURNITURE.tennis.x, FURNITURE.tennis.z - 1.95, SOUTH),
  standing('tennis-south', 'tennis', FURNITURE.tennis.x, FURNITURE.tennis.z + 1.95, NORTH),
];

export const OUTSIDE: Place = standing('outside', 'outside', ROOM.west - 1.3, DOOR.z, WEST);

const round = ({ x, z }: Point, radius: number) => around(x, z, radius * 2, radius * 2);
const turned = (f: Point & { heading: number; width: number; depth: number }) =>
  Math.abs(Math.sin(f.heading)) > 0.5
    ? around(f.x, f.z, f.depth, f.width)
    : around(f.x, f.z, f.width, f.depth);
const plain = (f: Point & { width: number; depth: number }) => around(f.x, f.z, f.width, f.depth);

const GLASS = 0.08;
const { west, east, north, south } = ROOM;
const halfDoor = DOOR.width / 2;
const glassDoor = MEETING.door;

/** Everything nobody can walk through. */
export const OBSTACLES: readonly Rect[] = [
  { x0: west - 1, z0: north - 1, x1: east + 1, z1: north },
  { x0: west - 1, z0: south, x1: east + 1, z1: south + 1 },
  { x0: east, z0: north, x1: east + 1, z1: south },
  { x0: west - 0.2, z0: north, x1: west, z1: DOOR.z - halfDoor },
  { x0: west - 0.2, z0: DOOR.z + halfDoor, x1: west, z1: south },
  { x0: MEETING.x1 - GLASS, z0: north, x1: MEETING.x1, z1: MEETING.z1 },
  { x0: west, z0: MEETING.z1 - GLASS, x1: glassDoor.x - glassDoor.width / 2, z1: MEETING.z1 },
  { x0: glassDoor.x + glassDoor.width / 2, z0: MEETING.z1 - GLASS, x1: MEETING.x1, z1: MEETING.z1 },
  plain(MEETING_TABLE),
  ...PODS.map(({ x, z }) => around(x, z, DESK.width * 2, DESK.depth * 2)),
  ...seats
    .filter(({ kind }) => kind !== 'lounge')
    .map((s) => round(s, s.kind === 'bar' ? 0.2 : 0.26)),
  turned(FURNITURE.sofaWest),
  turned(FURNITURE.sofaNorth),
  turned(FURNITURE.armchairEast),
  turned(FURNITURE.armchairSouth),
  round(FURNITURE.coffeeTable, FURNITURE.coffeeTable.radius * 0.9),
  round(FURNITURE.floorLamp, 0.16),
  around(FURNITURE.bookcase.x, FURNITURE.bookcase.z, FURNITURE.bookcase.depth, FURNITURE.bookcase.width),
  around(FURNITURE.sideboard.x, FURNITURE.sideboard.z, FURNITURE.sideboard.depth, FURNITURE.sideboard.width),
  plain(FURNITURE.counter),
  plain(FURNITURE.fridge),
  plain(FURNITURE.island),
  plain(FURNITURE.tennis),
  plain(FURNITURE.cooler),
  plain(FURNITURE.bench),
  ...PLANTS.map((plant) => round(plant, 0.24 * plant.size)),
];
