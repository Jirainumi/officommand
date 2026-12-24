import { BufferAttribute, Color, Path, PlaneGeometry, Shape, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOARD, DOOR, MEETING, ROOM, SIGN } from '../plan/layout';
import { Kit } from './kit';
import type { Look, Slot } from './looks';

export const SIDES = ['north', 'east', 'south', 'west'] as const;
export type Side = (typeof SIDES)[number];

const { west, east, north, south, height } = ROOM;
const THICK = 0.2;
const WIDTH = east - west;
const DEPTH = south - north;

/** Seen from inside: `u` runs from the left end of a wall to its right end. */
export const WALLS: Record<Side, { x: number; z: number; heading: number; length: number }> = {
  north: { x: west, z: north, heading: 0, length: WIDTH },
  east: { x: east, z: north, heading: -Math.PI / 2, length: DEPTH },
  south: { x: east, z: south, heading: Math.PI, length: WIDTH },
  west: { x: west, z: south, heading: Math.PI / 2, length: DEPTH },
};

type Span = readonly [from: number, to: number];
/** Where windows can be; the theme decides on their number and shape. */
const WINDOWS: Record<Side, { span: Span; high?: boolean }[]> = {
  north: [{ span: [0.6, 4.7] }, { span: [11.9, 16.5], high: true }],
  east: [{ span: [0.8, 3] }, { span: [4.3, 11] }],
  south: [{ span: [0.6, 3.8] }, { span: [5.8, 11.4] }, { span: [13.2, 17.3] }],
  west: [{ span: [1.5, 5.1] }],
};
const DOORWAY: Span = [south - DOOR.z - DOOR.width / 2, south - DOOR.z + DOOR.width / 2];
/** Parts of a wall that reach the floor without a doorway. */
const footing = (side: Side): Span[] =>
  side === 'west' ? [[0, DOORWAY[0]], [DOORWAY[1], DEPTH]] : [[0, WALLS[side].length]];

interface Opening {
  from: number;
  to: number;
  low: number;
  high: number;
  top: 'flat' | 'arch' | 'round';
}

const SILL: Record<Look['windows'], number> = {
  loft: 0.45,
  sash: 1,
  arch: 0.95,
  panorama: 0.5,
  round: 1.12,
  ribbon: 1.1,
};
const LINTEL = 2.42;

function openings(style: Look['windows'], { span: [from, to], high }: (typeof WINDOWS)[Side][number]) {
  const low = high ? 1.36 : SILL[style];
  const repeat = (each: number, width: number, top: Opening['top'], lintel = LINTEL): Opening[] => {
    const count = Math.max(1, Math.round((to - from) / each));
    const step = (to - from) / count;
    return Array.from({ length: count }, (_, i) => {
      const middle = from + step * (i + 0.5);
      return { from: middle - width / 2, to: middle + width / 2, low, high: lintel, top };
    });
  };
  if (style === 'sash') return repeat(1.3, 0.92, 'flat');
  if (style === 'arch') return repeat(1.55, high ? 0.9 : 1, 'arch', 2.5);
  if (style === 'round') return repeat(1.4, high ? 1.02 : 1.16, 'round', low + (high ? 1.02 : 1.16));
  return [{ from, to, low, high: LINTEL, top: 'flat' as const }];
}

/** `grow` moves the outline outwards. */
function outline<T extends Path>(path: T, o: Opening, grow: number): T {
  const [l, r, b, t] = [o.from - grow, o.to + grow, o.low - grow, o.high + grow];
  const radius = (r - l) / 2;
  if (o.top === 'round') {
    path.absarc((l + r) / 2, (b + t) / 2, radius, 0, Math.PI * 2, false);
    return path;
  }
  path.moveTo(l, b);
  path.lineTo(r, b);
  if (o.top === 'arch') {
    path.lineTo(r, t - radius);
    path.absarc((l + r) / 2, t - radius, radius, 0, Math.PI, false);
  } else {
    path.lineTo(r, t);
    path.lineTo(l, t);
  }
  path.closePath();
  return path;
}

export interface Shell {
  walls: Record<Side, BufferGeometry>;
  /** Flat panes just behind the windows, on which the view is painted. */
  views: Record<Side, BufferGeometry>;
  /** Drawn from below only, so it never hides the room from above. */
  ceiling: BufferGeometry;
  door: BufferGeometry;
}

export function buildShell(look: Look): Shell {
  const walls = {} as Shell['walls'];
  const views = {} as Shell['views'];
  for (const side of SIDES) {
    const { x, z, heading } = WALLS[side];
    const kit = new Kit();
    const panes: BufferGeometry[] = [];
    kit.at(x, z, heading, () => {
      const holes = WINDOWS[side].flatMap((window) => openings(look.windows, window));
      buildWall(kit, side, holes);
      for (const hole of holes) buildWindow(kit, look, hole);
      dressWall(kit, side, look);
    });
    for (const { span, high } of WINDOWS[side]) {
      const low = (high ? 1.3 : SILL[look.windows]) - 0.12;
      const pane = new PlaneGeometry(span[1] - span[0] + 0.4, LINTEL + 0.2 - low);
      pane.translate((span[0] + span[1]) / 2, (low + LINTEL + 0.2) / 2, -THICK - 0.01);
      panes.push(pane.rotateY(heading).translate(x, 0, z));
    }
    walls[side] = kit.build();
    views[side] = mergeGeometries(panes);
    panes.forEach((pane) => pane.dispose());
  }
  return { walls, views, ceiling: buildCeiling(look), door: buildDoor() };
}

function buildWall(kit: Kit, side: Side, holes: Opening[]) {
  const { length } = WALLS[side];
  // North and south walls also fill the corners.
  const over = side === 'north' || side === 'south' ? THICK : 0;
  const shape = new Shape();
  const [doorFrom, doorTo] = DOORWAY;
  shape.moveTo(-over, 0);
  if (side === 'west') {
    shape.lineTo(doorFrom, 0);
    shape.lineTo(doorFrom, DOOR.height);
    shape.lineTo(doorTo, DOOR.height);
    shape.lineTo(doorTo, 0);
  }
  shape.lineTo(length + over, 0);
  shape.lineTo(length + over, height);
  shape.lineTo(-over, height);
  shape.closePath();
  shape.holes.push(...holes.map((hole) => outline(new Path(), hole, 0)));
  kit.extrude('wall', shape, THICK, [0, 0, -THICK]);
  const cap = length + over * 2 + 0.04;
  kit.box('trim', [cap, 0.05, THICK + 0.06], [length / 2, height, -THICK / 2]);

  if (side === 'west') {
    for (const u of DOORWAY) kit.box('door', [0.09, DOOR.height + 0.09, THICK + 0.07], [u, 0, -THICK / 2]);
    const width = doorTo - doorFrom;
    kit.box('door', [width, 0.09, THICK + 0.07], [(doorFrom + doorTo) / 2, DOOR.height, -THICK / 2]);
  }
}

function buildWindow(kit: Kit, { windows }: Look, o: Opening) {
  const frame = outline(new Shape(), o, windows === 'panorama' ? 0.02 : 0.05);
  frame.holes.push(outline(new Path(), o, windows === 'panorama' ? -0.02 : -0.03));
  kit.extrude('frame', frame, THICK + 0.05, [0, 0, -THICK]);

  const width = o.to - o.from;
  const tall = o.high - o.low;
  const middle = (o.from + o.to) / 2;
  const bar = 0.03;
  const upright = (u: number, h = tall) => kit.box('frame', [bar, h, 0.04], [u, o.low, -0.13]);
  const across = (y: number) => kit.box('frame', [width, bar, 0.04], [middle, y, -0.13]);
  const columns = (count: number) => {
    for (let i = 1; i < count; i++) upright(o.from + (width * i) / count);
  };
  const sill = (slot: Slot, depth: number) =>
    kit.soft(slot, [width + 0.16, 0.05, depth], [middle, o.low - 0.09, depth / 2 - 0.03], 0.015);

  switch (windows) {
    case 'loft':
      columns(Math.round(width / 0.55));
      for (let y = o.low + 0.48; y < o.high - 0.1; y += 0.48) across(y);
      break;
    case 'sash':
      columns(2);
      across(o.low + tall * 0.5);
      across(o.low + tall * 0.78);
      sill('trim', 0.14);
      // Curtains, gathered at the sides.
      for (const side of [-1, 1]) {
        for (let fold = 0; fold < 3; fold++) {
          const u = middle + side * (width / 2 + 0.13 - fold * 0.055);
          kit.cylinder('rug', [0.035, 0.045, tall + 0.3], [u, o.low - 0.12, 0.07], { sides: 8 });
        }
      }
      kit.cylinder('metal', [0.014, 0.014, width + 0.5], [middle, o.high + 0.13 - width / 2 - 0.25, 0.08], {
        turn: [0, 0, Math.PI / 2],
        sides: 8,
      });
      break;
    case 'arch':
      columns(2);
      across(o.high - width / 2);
      sill('trim', 0.2);
      for (const side of [-1, 1]) {
        const u = middle + side * (width / 2 + 0.17);
        const h = tall - width / 2;
        kit.box('frame', [0.22, h, 0.03], [u, o.low, 0.02]);
        for (let y = o.low + 0.07; y < o.low + h - 0.06; y += 0.09) {
          kit.box('door', [0.17, 0.045, 0.02], [u, y, 0.035], [-0.5, 0, 0]);
        }
      }
      break;
    case 'panorama':
      columns(Math.max(2, Math.round(width / 1.6)));
      sill('wood', 0.24);
      break;
    case 'round':
      upright(middle);
      across((o.low + o.high) / 2 - bar / 2);
      break;
    case 'ribbon':
      columns(Math.round(width / 1.1));
      sill('trim', 0.16);
      // Blinds, half way down.
      for (let y = o.high - 0.05; y > o.high - tall * 0.42; y -= 0.055) {
        kit.box('paper', [width - 0.06, 0.006, 0.05], [middle, y, -0.05], [0.5, 0, 0]);
      }
      break;
  }
}

function dressWall(kit: Kit, side: Side, { walls }: Look) {
  const { length } = WALLS[side];
  const strip = (slot: Slot, y: number, h: number, depth: number) => {
    for (const [from, to] of footing(side)) {
      kit.box(slot, [to - from, h, depth], [(from + to) / 2, y, depth / 2]);
    }
  };
  switch (walls) {
    case 'neon': {
      strip('wallLow', 0, 0.36, 0.03);
      strip('frame', 0.36, 0.02, 0.035);
      const slot = side === 'north' || side === 'south' ? 'neon' : 'neonAlt';
      kit.box(slot, [length - 0.3, 0.035, 0.035], [length / 2, 2.64, 0.045]);
      break;
    }
    case 'panels':
      strip('wallLow', 0, 0.86, 0.03);
      strip('trim', 0.86, 0.05, 0.06);
      strip('wallLow', 0, 0.12, 0.05);
      kit.box('trim', [length, 0.07, 0.07], [length / 2, height - 0.12, 0.035]);
      for (const [from, to] of footing(side)) {
        const count = Math.max(1, Math.round((to - from) / 0.85));
        const width = (to - from) / count;
        for (let i = 0; i < count; i++) {
          const u = from + width * (i + 0.5);
          kit.soft('wall', [width - 0.18, 0.54, 0.02], [u, 0.22, 0.035], 0.012);
        }
      }
      break;
    case 'plaster':
      strip('frame', 0, 0.16, 0.012);
      // Painted plates, hung in loose groups.
      if (side === 'north') break; // The sign and the road map hang there.
      for (const [i, u] of (side === 'west' ? [0.55, 0.95, 6.3, 6.75] : [5.6, 5.95, 10.1, 10.5]).entries()) {
        const plate = (slot: Slot, r: number, z: number) =>
          kit.cylinder(slot, [r, r * 0.8, 0.02], [u, 1.75 + (i % 2) * 0.32, z], { turn: [Math.PI / 2, 0, 0] });
        plate(i % 3 ? 'frame' : 'cushionAlt', 0.17, 0.015);
        plate('paper', 0.12, 0.024);
        plate(i % 3 ? 'cushionAlt' : 'frame', 0.055, 0.032);
      }
      break;
    case 'slats': {
      strip('trim', 0, 0.1, 0.02);
      const fields: Record<Side, Span[]> = {
        north: [[5.4, 11.75]],
        east: [[3.1, 4.2]],
        south: [[4, 5.6], [11.6, 13]],
        west: [[5.3, DOORWAY[0] - 0.05], [DOORWAY[1] + 0.05, 8]],
      };
      for (const [from, to] of fields[side]) {
        for (let u = from + 0.04; u < to; u += 0.085) {
          kit.box('wallLow', [0.045, height - 0.04, 0.03], [u, 0, 0.015]);
        }
      }
      break;
    }
    case 'wave':
      for (const [from, to] of footing(side)) {
        const band = new Shape();
        band.moveTo(from, 0);
        band.lineTo(to, 0);
        for (let u = to; u > from; u -= 0.1) band.lineTo(u, 0.86 + Math.sin(u * 1.9) * 0.13);
        band.lineTo(from, 0.86 + Math.sin(from * 1.9) * 0.13);
        kit.extrude('wallLow', band, 0.02);
      }
      strip('trim', 0, 0.09, 0.035);
      break;
    case 'plain':
      strip('wallLow', 0, 0.95, 0.012);
      strip('trim', 0.95, 0.05, 0.03);
      strip('trim', 0, 0.1, 0.025);
      break;
  }

  if (side === 'north') {
    for (const { x, y, width: w, height: h } of [SIGN, BOARD]) {
      const u = x - west;
      kit.soft('wood', [w + 0.12, h + 0.12, 0.05], [u, y - h / 2 - 0.06, 0.04], 0.02);
      kit.pipe('metal', [[u, 2.62, 0.02], [u, 2.68, 0.16], [u, 2.6, 0.3]], 0.012);
      kit.soft('shade', [w * 0.3, 0.05, 0.07], [u, 2.56, 0.3], 0.02);
      kit.box('bulb', [w * 0.3 - 0.06, 0.01, 0.05], [u, 2.552, 0.3]);
    }
    // Pens for the road map.
    const u = BOARD.x - west;
    const bottom = BOARD.y - BOARD.height / 2;
    kit.soft('wood', [BOARD.width * 0.6, 0.03, 0.1], [u, bottom - 0.08, 0.09], 0.01);
    for (const [i, slot] of (['cushion', 'cushionAlt', 'neon'] as const).entries()) {
      kit.box(slot, [0.13, 0.018, 0.018], [u - 0.3 + i * 0.2, bottom - 0.05, 0.1]);
    }
  }
}

/** Hinged on the left when seen from inside; the origin is the hinge. */
function buildDoor(): BufferGeometry {
  const kit = new Kit();
  const width = DOOR.width - 0.1;
  const tall = DOOR.height - 0.02;
  const middle = width / 2;
  const leaf = new Shape();
  outline(leaf, { from: 0, to: width, low: 0, high: tall, top: 'flat' }, 0);
  const pane: Opening = { from: 0.24, to: width - 0.24, low: 1.05, high: tall - 0.2, top: 'flat' };
  leaf.holes.push(outline(new Path(), pane, 0));
  kit.extrude('door', leaf, 0.05, [0, 0.01, -0.025]);
  kit.box('frame', [0.025, pane.high - pane.low, 0.03], [middle, pane.low, 0]);
  kit.box('frame', [pane.to - pane.from, 0.025, 0.03], [middle, 1.5, 0]);
  for (const side of [-1, 1]) {
    kit.soft('wallLow', [width - 0.36, 0.62, 0.02], [middle, 0.2, side * 0.03], 0.01);
    kit.cylinder('metal', [0.014, 0.014, 0.3], [width - 0.12, 0.92, side * 0.07], { sides: 8 });
  }
  return kit.build();
}

function buildCeiling(look: Look): BufferGeometry {
  const kit = new Kit();
  const plane = new PlaneGeometry(WIDTH, DEPTH).rotateX(Math.PI / 2);
  kit.add('ceiling', plane, [0, height, 0]);
  const lights = look.lamps === 'panel' ? [1.2, 0.6] : look.lamps === 'tube' ? [2.4, 0.08] : [0.3, 0.3];
  for (const x of [-7, -1.5, 2.9, 7.4]) {
    for (const z of [-4.4, 0.4, 4.6]) {
      kit.add('bulb', new PlaneGeometry(lights[0], lights[1]).rotateX(Math.PI / 2), [x, height - 0.01, z]);
    }
  }
  return kit.build();
}

/** The glass box of the meeting room: panes and the frame around them. */
export function meetingRoomWalls(kit: Kit, glass: Kit) {
  const { x0, x1, z0, z1, door } = MEETING;
  const tall = 2.35;
  const thick = 0.05;
  const [doorFrom, doorTo] = [door.x - door.width / 2, door.x + door.width / 2];
  const z = z1 - 0.04;
  const x = x1 - 0.04;
  const post = (px: number, pz: number) => kit.box('frame', [thick, tall, thick], [px, 0, pz]);
  const alongX = (from: number, to: number, y: number, h: number) =>
    kit.box('frame', [to - from, h, thick], [(from + to) / 2, y, z]);

  alongX(x0, doorFrom, 0, 0.07);
  alongX(doorTo, x, 0, 0.07);
  alongX(x0, x, tall - 0.06, 0.06);
  kit.box('frame', [thick, 0.07, z1 - z0], [x, 0, (z0 + z1) / 2]);
  kit.box('frame', [thick, 0.06, z1 - z0], [x, tall - 0.06, (z0 + z1) / 2]);
  for (const px of [x0 + 0.03, x0 + (doorFrom - x0) / 2, doorFrom, doorTo, x]) post(px, z);
  for (const pz of [z0 + 0.03, z0 + (z1 - z0) / 3, z0 + ((z1 - z0) * 2) / 3]) post(x, pz);

  const pane = (w: number, d: number, px: number, pz: number) =>
    glass.box('paper', [w, tall - 0.13, d], [px, 0.07, pz]);
  pane(doorFrom - x0, 0.012, (x0 + doorFrom) / 2, z);
  pane(x - doorTo, 0.012, (x + doorTo) / 2, z);
  pane(0.012, z1 - z0, x, (z0 + z1) / 2);
  // The door slides along the outside and stands open.
  const slid = doorFrom - door.width / 2 + 0.05;
  pane(door.width - 0.05, 0.012, slid, z + 0.07);
  kit.box('metal', [door.width * 2, 0.035, 0.03], [doorFrom, tall - 0.1, z + 0.06]);
  kit.cylinder('metal', [0.012, 0.012, 0.4], [slid + door.width / 2 - 0.12, 0.85, z + 0.1], { sides: 8 });
}

export interface Halo {
  at: readonly [number, number, number];
  size: readonly [number, number];
  /** Into the room, away from the wall it lies on. */
  facing: 'south' | 'east';
  color: string;
  strength: number;
}

/** Light on a wall ends where the wall ends. */
function trim(plane: BufferGeometry, middle: number, tall: number) {
  const { position, uv } = plane.attributes;
  for (let i = 0; i < position!.count; i++) {
    const y = Math.min(position!.getY(i), height);
    position!.setY(i, y);
    uv!.setY(i, (y - middle) / tall + 0.5);
  }
}

export function haloGeometry(halos: readonly Halo[]): BufferGeometry {
  const parts = halos.map(({ at, size, facing, color, strength }) => {
    const plane = new PlaneGeometry(...size);
    if (facing === 'east') plane.rotateY(Math.PI / 2);
    plane.translate(...at);
    trim(plane, at[1], size[1]);
    const { r, g, b } = new Color(color).multiplyScalar(strength);
    plane.setAttribute(
      'color',
      new BufferAttribute(new Float32Array([0, 1, 2, 3].flatMap(() => [r, g, b])), 3),
    );
    return plane;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}
