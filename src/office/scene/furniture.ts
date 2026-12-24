import { LatheGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import {
  around,
  DESK,
  DOOR,
  FURNITURE,
  MEETING,
  MEETING_TABLE,
  PLANTS,
  PODS,
  ROOM,
  SEATS,
} from '../plan/layout';
import { pick, randomFrom } from '../plan/random';
import { Kit } from './kit';
import type { Look, Slot } from './looks';
import { plant, smallPlant } from './plants';
import { meetingRoomWalls } from './shell';

const EAST = Math.PI / 2;
const BOOKS = ['bookA', 'bookB', 'bookC', 'bookD'] as const;

/** Everything that never moves: solid things, glass, and the bookcase. */
export function buildFurniture(look: Look): Record<'solid' | 'glass' | 'bookcase', BufferGeometry> {
  const kit = new Kit();
  const glass = new Kit();
  /** On its own, because it goes away together with the wall it leans on. */
  const books = new Kit();
  const random = randomFrom(11);
  const { west, east, north, south } = ROOM;

  const rim = 0.2;
  kit.box('slab', [east - west + rim * 2, 0.3, south - north + rim * 2], [0, -0.31, 0]);
  for (const z of [north - rim / 2, south + rim / 2]) {
    kit.box('trim', [east - west + rim * 2 - 0.02, 0.07, rim - 0.02], [0, 0, z]);
  }
  kit.box('trim', [rim - 0.02, 0.07, south - north], [east + rim / 2, 0, 0]);
  for (const [z0, z1] of [[north, DOOR.z - DOOR.width / 2], [DOOR.z + DOOR.width / 2, south]] as const) {
    kit.box('trim', [rim - 0.02, 0.07, z1 - z0], [west - rim / 2, 0, (z0 + z1) / 2]);
  }
  kit.box('slab', [1.8, 0.3, DOOR.width + 0.5], [west - 1.05, -0.31, DOOR.z]);
  kit.soft('rugAlt', [0.75, 0.015, 1.05], [west + 0.65, 0, DOOR.z], 0.006);

  meetingRoomWalls(kit, glass);
  meetingRoom(kit, look);
  for (const pod of PODS) deskPod(kit, look, pod.x, pod.z, random);
  lounge(kit, books, look, random);
  kitchen(kit, look, random);
  tennisTable(kit);
  corners(kit);
  for (const { x, z, size } of PLANTS) kit.at(x, z, x * 2, () => plant(kit, look, size, random));
  return { solid: kit.build(), glass: glass.build(), bookcase: books.build() };
}

function pendant(kit: Kit, { lamps }: Look, x: number, z: number, y = 2.05, long = 1.6) {
  const cable = (from: number, dx = 0) =>
    kit.cylinder('shell', [0.008, 0.008, ROOM.height - from], [x + dx, from, z], { sides: 5 });
  switch (lamps) {
    case 'tube':
      for (const side of [-1, 1]) cable(y + 0.05, side * long * 0.38);
      kit.soft('shade', [long, 0.06, 0.1], [x, y, z], 0.025);
      kit.box('bulb', [long - 0.08, 0.02, 0.07], [x, y - 0.012, z]);
      break;
    case 'dome':
      cable(y + 0.2);
      kit.lathe('shade', [[0.03, 0.24], [0.07, 0.22], [0.17, 0.15], [0.21, 0], [0.19, 0.01], [0.15, 0.13], [0.03, 0.2]], [x, y, z]);
      kit.lathe('metal', [[0.212, -0.012], [0.22, 0], [0.212, 0.012]], [x, y, z]);
      kit.ball('bulb', [x, y + 0.06, z], 0.06);
      break;
    case 'basket':
      cable(y + 0.3);
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const r = 0.08 + Math.sin(t * Math.PI * 0.75 + 0.35) * 0.2;
        kit.lathe('shade', [[r, 0], [r + 0.012, 0.014], [r, 0.028]], [x, y + 0.3 - t * 0.3, z]);
      }
      kit.ball('bulb', [x, y + 0.13, z], 0.07);
      break;
    case 'cone':
      cable(y + 0.2);
      kit.lathe('shade', [[0.025, 0.26], [0.03, 0.24], [0.2, 0], [0.185, 0], [0.02, 0.22]], [x, y, z]);
      kit.ball('bulb', [x, y + 0.05, z], 0.055);
      break;
    case 'globe':
      cable(y + 0.24);
      kit.ball('bulb', [x, y + 0.13, z], 0.14);
      kit.cylinder('shade', [0.05, 0.07, 0.06], [x, y + 0.24, z]);
      break;
    case 'panel':
      for (const side of [-1, 1]) cable(y + 0.05, side * long * 0.4);
      kit.soft('shade', [long * 0.85, 0.05, 0.26], [x, y, z], 0.015);
      kit.box('bulb', [long * 0.85 - 0.06, 0.01, 0.2], [x, y - 0.006, z]);
      break;
  }
}

function legs(kit: Kit, { legs: style }: Look, w: number, d: number, h: number) {
  const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx, sz] as const));
  switch (style) {
    case 'panel':
      for (const side of [-1, 1]) kit.box('leg', [0.04, h, d - 0.08], [side * (w / 2 - 0.05), 0, 0]);
      break;
    case 'turned':
      for (const [sx, sz] of corners) {
        const at = [sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07)] as const;
        kit.lathe('leg', [[0.018, 0], [0.03, 0.06], [0.02, 0.12], [0.034, h * 0.6], [0.022, h * 0.75], [0.036, h]], at);
        kit.cylinder('metal', [0.022, 0.018, 0.05], at, { sides: 10 });
      }
      kit.box('leg', [w - 0.1, 0.07, d - 0.12], [0, h - 0.07, 0]);
      break;
    case 'trestle':
      for (const side of [-1, 1]) {
        for (const lean of [-1, 1]) {
          kit.box('leg', [0.05, h + 0.02, 0.05], [side * (w / 2 - 0.16), 0, lean * d * 0.2], [lean * -0.28, 0, 0]);
        }
        kit.box('leg', [0.04, 0.04, d * 0.5], [side * (w / 2 - 0.16), h * 0.35, 0]);
      }
      break;
    case 'splayed':
      for (const [sx, sz] of corners) {
        kit.cylinder('leg', [0.026, 0.016, h + 0.01], [sx * (w / 2 - 0.09), 0, sz * (d / 2 - 0.09)], {
          turn: [sz * -0.1, 0, sx * 0.1],
          sides: 10,
        });
      }
      break;
    case 'round':
      for (const [sx, sz] of corners) {
        kit.cylinder('leg', [0.035, 0.035, h], [sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08)], { sides: 12 });
      }
      break;
    case 'frame':
      for (const side of [-1, 1]) {
        kit.box('leg', [0.05, h, 0.05], [side * (w / 2 - 0.09), 0, -0.05]);
        kit.box('leg', [0.06, 0.035, d - 0.08], [side * (w / 2 - 0.09), 0, 0]);
      }
      kit.box('leg', [w - 0.2, 0.04, 0.05], [0, h - 0.08, -0.05]);
      break;
  }
}

function deskPod(kit: Kit, look: Look, x: number, z: number, random: () => number) {
  const { width, depth, height } = DESK;
  kit.at(x, z, 0, () => {
    kit.soft('divider', [width * 2 - 0.1, 0.62, 0.035], [0, height - 0.22, 0], 0.015);
    for (const side of [0, 1]) {
      for (const dx of [-0.5, 0.5]) {
        kit.at(dx * width, side ? depth / 2 : -depth / 2, side ? 0 : Math.PI, () => desk(kit, look, random));
      }
    }
  });
}

/** The user sits at +z. */
function desk(kit: Kit, look: Look, random: () => number) {
  const { width, depth, height } = DESK;
  const top = height;
  kit.soft('desk', [width - 0.02, 0.04, depth - 0.01], [0, top - 0.04, 0], 0.014);
  legs(kit, look, width, depth, top - 0.04);
  const hand = random() < 0.5 ? 1 : -1;
  kit.soft('cabinet', [0.36, 0.42, 0.44], [hand * 0.48, 0.05, -0.05], 0.015);
  for (const y of [0.17, 0.31]) kit.box('metal', [0.12, 0.012, 0.015], [hand * 0.48, y, 0.176]);

  kit.soft('shell', [0.64, 0.39, 0.028], [0, 0.825, -0.23], 0.012);
  kit.box('shell', [0.05, 0.2, 0.025], [0, top, -0.255]);
  kit.soft('shell', [0.24, 0.012, 0.16], [0, top, -0.24], 0.005);
  kit.soft('keys', [0.42, 0.016, 0.14], [0, top, 0.14], 0.006);
  kit.soft('keys', [0.06, 0.02, 0.095], [0.3, top, 0.14], 0.01);
  kit.soft('divider', [0.62, 0.003, 0.27], [0.06, top, 0.15], 0.001);

  const things = [
    () => mug(kit, pick(random, ['ceramic', 'paper', 'bookB']), hand * -0.38, top, 0.1),
    () => smallPlant(kit, look, hand * -0.56, top, -0.2, random),
    () => stack(kit, hand * 0.52, top, -0.14, 2 + Math.floor(random() * 3), random),
    () => paper(kit, hand * 0.5, top, 0.08, random),
    () => deskLamp(kit, hand * -0.55, top, -0.12, -hand),
  ];
  for (const thing of things) if (random() < 0.62) thing();
}

const mug = (kit: Kit, slot: Slot, x: number, y: number, z: number) => {
  kit.lathe(slot, [[0.001, 0], [0.036, 0], [0.04, 0.09], [0.034, 0.09], [0.032, 0.015], [0.001, 0.012]], [x, y, z]);
  kit.pipe(slot, [[0.036, 0.07, 0], [0.066, 0.06, 0], [0.064, 0.03, 0], [0.034, 0.02, 0]], 0.007, [x, y, z]);
};

function stack(kit: Kit, x: number, y: number, z: number, count: number, random: () => number) {
  for (let i = 0; i < count; i++) {
    kit.soft(BOOKS[i % 4]!, [0.2, 0.032, 0.27], [x, y + i * 0.033, z], 0.005, [0, random() * 0.7 - 0.35, 0]);
  }
}

function paper(kit: Kit, x: number, y: number, z: number, random: () => number) {
  for (let i = 0; i < 3; i++) {
    const turn = [0, random() * 0.6 - 0.3, 0] as const;
    kit.box('paper', [0.17, 0.003, 0.24], [x + random() * 0.05, y + i * 0.003, z], turn);
  }
}

function deskLamp(kit: Kit, x: number, y: number, z: number, side: number) {
  kit.cylinder('metal', [0.06, 0.07, 0.018], [x, y, z]);
  kit.pipe('metal', [[0, 0.01, 0], [side * -0.04, 0.2, 0], [side * 0.03, 0.36, 0.02], [side * 0.14, 0.38, 0.05]], 0.009, [x, y, z]);
  kit.cylinder('shade', [0.035, 0.075, 0.08], [x + side * 0.15, y + 0.32, z + 0.05]);
  kit.cylinder('bulb', [0.06, 0.06, 0.006], [x + side * 0.15, y + 0.316, z + 0.05]);
}

/** Turns with whoever sits on it, so it is drawn separately, once per seat. */
export function buildChair({ legs: style }: Look): BufferGeometry {
  const kit = new Kit();
  const shell = style === 'splayed' || style === 'trestle' || style === 'round';
  kit.cylinder('chairBase', [0.025, 0.03, 0.26], [0, 0.08, 0], { sides: 10 });
  for (let i = 0; i < 5; i++) {
    kit.at(0, 0, (i * Math.PI * 2) / 5, () => {
      kit.soft('chairBase', [0.04, 0.03, 0.26], [0, 0.055, 0.14], 0.01);
      kit.ball('shell', [0, 0.03, 0.25], 0.03);
    });
  }
  if (shell) {
    kit.lathe('chair', [[0.001, 0.32], [0.12, 0.325], [0.21, 0.35], [0.235, 0.4], [0.215, 0.39], [0.001, 0.37]], [0, 0, 0]);
    kit.soft('cushion', [0.32, 0.035, 0.32], [0, 0.365, 0], 0.016);
    // The back is a band around the sitter, open at the front.
    const half = 1.15;
    const band = [[0.225, 0.37], [0.25, 0.38], [0.272, 0.7], [0.262, 0.725], [0.245, 0.7], [0.225, 0.37]] as const;
    kit.add('chair', new LatheGeometry(band.map(([r, y]) => new Vector2(r, y)), 16, Math.PI - half, half * 2));
    for (const side of [-1, 1]) {
      const a = Math.PI + side * half;
      kit.pipe('chair', [[Math.sin(a) * 0.237, 0.375, Math.cos(a) * 0.237], [Math.sin(a) * 0.259, 0.7, Math.cos(a) * 0.259]], 0.016);
      kit.ball('chair', [Math.sin(a) * 0.259, 0.706, Math.cos(a) * 0.259], 0.0185);
    }
  } else {
    kit.soft('chair', [0.44, 0.08, 0.43], [0, 0.32, 0.01], 0.035);
    kit.soft('chairBase', [0.05, 0.3, 0.03], [0, 0.32, -0.235], 0.01, [-0.08, 0, 0]);
    kit.soft('chair', [0.41, 0.46, 0.065], [0, 0.46, -0.245], 0.03, [-0.1, 0, 0]);
    for (const side of [-1, 1]) {
      kit.box('chairBase', [0.025, 0.2, 0.03], [side * 0.245, 0.36, -0.06]);
      kit.soft('chairBase', [0.045, 0.025, 0.24], [side * 0.245, 0.55, -0.02], 0.01);
    }
  }
  return kit.build();
}

/** Opened wherever somebody works away from a desk. The origin is the middle of its screen. */
export function buildLaptop(): BufferGeometry {
  const kit = new Kit();
  kit.soft('metal', [0.34, 0.225, 0.012], [0, -0.115, -0.012], 0.005);
  kit.soft('metal', [0.34, 0.014, 0.23], [0, -0.128, 0.11], 0.005);
  kit.box('shell', [0.29, 0.002, 0.1], [0, -0.114, 0.08]);
  return kit.build();
}

function meetingRoom(kit: Kit, look: Look) {
  const { x, z, width, depth, height } = MEETING_TABLE;
  kit.soft('rug', [width + 1.7, 0.012, depth + 1.7], [x, 0, z], 0.005);
  kit.soft('rugAlt', [width + 1.4, 0.004, depth + 1.4], [x, 0.01, z], 0.001);
  kit.soft('rug', [width + 1.3, 0.004, depth + 1.3], [x, 0.012, z], 0.001);
  const top = new Shape();
  const r = 0.32;
  top.absarc(width / 2 - r, depth / 2 - r, r, 0, Math.PI / 2, false);
  top.absarc(-width / 2 + r, depth / 2 - r, r, Math.PI / 2, Math.PI, false);
  top.absarc(-width / 2 + r, -depth / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  top.absarc(width / 2 - r, -depth / 2 + r, r, Math.PI * 1.5, Math.PI * 2, false);
  kit.extrude('wood', top, 0.045, [x, height, z], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) {
    kit.soft('leg', [0.1, height - 0.05, depth * 0.5], [x + side * 0.95, 0, z], 0.03);
    kit.soft('leg', [0.3, 0.03, depth * 0.62], [x + side * 0.95, 0, z], 0.012);
  }
  kit.cylinder('ceramic', [0.05, 0.035, 0.12], [x + 0.1, height, z]);
  for (const [dx, dz, slot] of [[0, 0, 'leaf'], [0.04, 0.03, 'leafAlt'], [-0.04, 0.01, 'leaf']] as const) {
    kit.ball(slot, [x + 0.1 + dx, height + 0.19, z + dz], 0.06);
  }
  for (const dx of [-0.75, 0.75]) pendant(kit, look, x + dx, z, 2.02, 1.2);

  // A large screen on the west wall.
  kit.soft('shell', [0.05, 0.9, 1.5], [ROOM.west + 0.05, 1.05, z], 0.02);
  kit.box('divider', [0.01, 0.82, 1.42], [ROOM.west + 0.074, 1.09, z]);
  for (const [i, [h, slot]] of ([[0.2, 'neon'], [0.36, 'cushion'], [0.28, 'neonAlt'], [0.5, 'bookC']] as const).entries()) {
    kit.box(slot, [0.006, h, 0.14], [ROOM.west + 0.079, 1.2, z + 0.42 - i * 0.24]);
  }
  kit.box('paper', [0.006, 0.05, 0.7], [ROOM.west + 0.079, 1.78, z + 0.15]);

  kit.soft('cabinet', [1.5, 0.5, 0.36], [MEETING.x1 - 1.1, 0, ROOM.north + 0.2], 0.02);
  for (const dx of [-0.25, 0.25]) {
    kit.box('metal', [0.1, 0.012, 0.015], [MEETING.x1 - 1.1 + dx, 0.36, ROOM.north + 0.388]);
  }
}

interface SofaShape {
  slot: Slot;
  round: number;
  arm: readonly [width: number, height: number];
  back: readonly [depth: number, height: number];
  cushion: number;
  feet: 'none' | 'metal' | 'wood';
}

/** Faces +z; the seat is 0.38 high in every style. */
function sofa(kit: Kit, { sofas }: Look, width: number, seats: number, slot: Slot) {
  const depth = seats > 1 ? FURNITURE.sofaWest.depth : FURNITURE.armchairEast.depth;
  const shapes: Record<Look['sofas'], SofaShape> = {
    cube: { slot, round: 0.05, arm: [0.17, 0.54], back: [0.2, 0.72], cushion: 0.13, feet: 'none' },
    chesterfield: { slot, round: 0.05, arm: [0.15, 0.56], back: [0.17, 0.64], cushion: 0.13, feet: 'metal' },
    daybed: { slot: 'sofa', round: 0.045, arm: [0.13, 0.4], back: [0.12, 0.62], cushion: 0.1, feet: 'none' },
    slim: { slot, round: 0.04, arm: [0.06, 0.52], back: [0.12, 0.76], cushion: 0.12, feet: 'wood' },
    cloud: { slot, round: 0.16, arm: [0.24, 0.56], back: [0.3, 0.76], cushion: 0.18, feet: 'none' },
    office: { slot, round: 0.025, arm: [0.09, 0.54], back: [0.14, 0.74], cushion: 0.14, feet: 'metal' },
  };
  const { round, arm, back, cushion, feet, slot: cloth } = shapes[sofas];
  const lift = feet === 'none' ? 0.02 : 0.12;
  const inner = width - arm[0] * 2;
  const front = depth / 2;
  const base = 0.38 - cushion;
  const wooden = feet === 'wood' ? 'wood' : cloth;

  kit.soft(sofas === 'slim' ? 'wood' : cloth, [width - 0.03, base - lift + 0.03, depth - 0.05], [0, lift, 0], round * 0.5);
  if (feet !== 'none') {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        kit.cylinder(feet === 'wood' ? 'wood' : 'metal', [0.026, 0.016, lift + 0.01], [sx * (width / 2 - 0.1), 0, sz * (front - 0.1)], { sides: 10 });
      }
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - arm[0] / 2);
    kit.soft(wooden, [arm[0], arm[1] - lift, depth - 0.02], [x, lift, 0], Math.min(round, arm[0] / 2));
    if (sofas === 'chesterfield') {
      const roll = { turn: [EAST, 0, 0] as const };
      kit.cylinder(cloth, [0.1, 0.1, depth - 0.01], [x, arm[1] - depth / 2, 0], roll);
      kit.ball('metal', [x, arm[1], front], 0.022);
    }
  }
  kit.soft(cloth, [width - 0.04, back[1] - lift, back[0]], [0, lift, -front + back[0] / 2], Math.min(round, back[0] / 2));
  if (sofas === 'chesterfield') {
    kit.cylinder(cloth, [0.1, 0.1, width - 0.05], [0, back[1] - width / 2 + 0.02, -front + 0.1], { turn: [0, 0, EAST] });
  }

  const each = inner / seats;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + each * (i + 0.5);
    const seatDepth = depth - back[0] - 0.02;
    kit.soft(sofas === 'daybed' ? 'cushionAlt' : cloth, [each - 0.012, cushion, seatDepth], [x, base, front - seatDepth / 2], Math.min(round, cushion / 2 - 0.005));
    if (sofas === 'chesterfield') {
      for (const [dx, dy] of [[-0.18, 0.46], [0.18, 0.46], [0, 0.55]] as const) {
        kit.ball('sofaAlt', [x + dx * each, dy, -front + back[0] + 0.004], 0.018);
      }
    } else {
      const h = back[1] - 0.38 + 0.02;
      kit.soft(sofas === 'daybed' ? (i % 2 ? 'cushion' : 'paper') : cloth, [each - 0.03, h, 0.15], [x, 0.375, -front + back[0] + 0.06], Math.min(0.07, round + 0.02), [-0.16, 0, 0]);
    }
  }
}

function lounge(kit: Kit, books: Kit, look: Look, random: () => number) {
  const { sofaWest, sofaNorth, armchairEast, armchairSouth, coffeeTable, bookcase, floorLamp } = FURNITURE;
  const rug = around(coffeeTable.x + 0.1, coffeeTable.z + 0.1, 4, 3.5);
  const rugAt = [(rug.x0 + rug.x1) / 2, (rug.z0 + rug.z1) / 2] as const;
  if (look.sofas === 'cloud' || look.sofas === 'cube') {
    kit.cylinder('rug', [1.95, 1.95, 0.012], [rugAt[0], 0, rugAt[1]], { sides: 48 });
    kit.cylinder('rugAlt', [1.7, 1.7, 0.004], [rugAt[0], 0.012, rugAt[1]], { sides: 48 });
    kit.cylinder('rug', [1.5, 1.5, 0.004], [rugAt[0], 0.016, rugAt[1]], { sides: 48 });
  } else {
    kit.soft('rug', [4, 0.012, 3.5], [rugAt[0], 0, rugAt[1]], 0.005);
    const stripes = look.sofas === 'slim' || look.sofas === 'daybed';
    if (stripes) {
      for (const dz of [-1.45, -1.25, 1.25, 1.45]) {
        kit.box('rugAlt', [4.002, 0.003, 0.09], [rugAt[0], 0.012, rugAt[1] + dz]);
      }
    } else {
      kit.box('rugAlt', [3.6, 0.004, 3.1], [rugAt[0], 0.011, rugAt[1]]);
      kit.box('rug', [3.46, 0.004, 2.96], [rugAt[0], 0.013, rugAt[1]]);
    }
  }
  for (const s of [sofaWest, sofaNorth]) {
    kit.at(s.x, s.z, s.heading, () => {
      sofa(kit, look, s.width, 3, 'sofa');
      const pillow = [0.36, 0.34, 0.12] as const;
      kit.soft('cushion', pillow, [-s.width / 2 + 0.4, 0.4, -0.12], 0.055, [-0.3, 0.5, 0]);
      kit.soft('cushionAlt', pillow, [s.width / 2 - 0.4, 0.4, -0.12], 0.055, [-0.3, -0.5, 0]);
    });
  }
  for (const a of [armchairEast, armchairSouth]) {
    kit.at(a.x, a.z, a.heading, () => sofa(kit, look, a.width, 1, 'sofaAlt'));
  }

  kit.at(coffeeTable.x, coffeeTable.z, 0, () => {
    const r = coffeeTable.radius;
    kit.cylinder('wood', [r, r, 0.04], [0, 0.3, 0], { sides: 40 });
    kit.cylinder('leg', [r * 0.5, r * 0.62, 0.3], [0, 0, 0], { sides: 24 });
    stack(kit, -0.2, 0.34, 0.12, 3, random);
    mug(kit, 'ceramic', 0.24, 0.34, 0.2);
    smallPlant(kit, look, 0.12, 0.34, -0.2, random);
  });

  kit.at(floorLamp.x, floorLamp.z, 0, () => {
    kit.cylinder('metal', [0.14, 0.16, 0.025], [0, 0, 0]);
    kit.pipe('metal', [[0, 0, 0], [0, 0.9, 0], [0.02, 1.6, 0.02], [0.18, 1.82, 0.16], [0.34, 1.76, 0.3]], 0.014);
    kit.cylinder('shade', [0.1, 0.19, 0.2], [0.34, 1.56, 0.3], { sides: 24 });
    kit.cylinder('bulb', [0.17, 0.17, 0.008], [0.34, 1.552, 0.3], { sides: 24 });
  });

  books.at(bookcase.x, bookcase.z, EAST, () => {
    const { width, depth } = bookcase;
    const tall = 2.05;
    const thick = 0.035;
    books.box('wood', [width, tall, 0.02], [0, 0, -depth / 2 + 0.01]);
    for (const x of [-width / 2, 0, width / 2]) books.box('wood', [thick, tall, depth], [x, 0, 0]);
    for (let shelf = 0; shelf <= 5; shelf++) {
      const y = 0.08 + shelf * 0.386;
      books.box('wood', [width + thick, thick, depth], [0, y, 0]);
      if (shelf === 5) continue;
      for (const side of [-1, 1]) {
        let x = side < 0 ? -width / 2 + 0.03 : 0.03;
        const end = x + width / 2 - 0.1 - random() * 0.2;
        if (random() < 0.22) {
          smallPlant(books, look, x + 0.25, y + thick, 0, random);
          continue;
        }
        while (x < end) {
          const w = 0.025 + random() * 0.03;
          const h = 0.19 + random() * 0.1;
          books.box(pick(random, BOOKS), [w - 0.003, h, 0.2], [x + w / 2, y + thick, 0.02]);
          x += w;
        }
      }
    }
  });
}

function kitchen(kit: Kit, look: Look, random: () => number) {
  const { counter, fridge, island, cooler } = FURNITURE;
  kit.at(counter.x, counter.z, 0, () => {
    const { width, depth } = counter;
    kit.box('shell', [width - 0.06, 0.08, depth - 0.1], [0, 0, -0.03]);
    kit.box('cabinet', [width, 0.74, depth - 0.04], [0, 0.08, -0.02]);
    const doors = 8;
    for (let i = 0; i < doors; i++) {
      const x = -width / 2 + (width / doors) * (i + 0.5);
      kit.soft('cabinet', [width / doors - 0.02, 0.68, 0.02], [x, 0.11, depth / 2 - 0.035], 0.008);
      kit.box('metal', [0.14, 0.014, 0.02], [x, 0.7, depth / 2 - 0.015]);
    }
    kit.soft('counter', [width + 0.03, 0.045, depth + 0.02], [0, 0.82, 0], 0.012);
    kit.box('counter', [width, 0.42, 0.015], [0, 0.86, -depth / 2 + 0.02]);
    // Sink and tap.
    kit.box('metal', [0.62, 0.006, 0.4], [0.75, 0.863, 0.02]);
    kit.box('shell', [0.54, 0.004, 0.32], [0.75, 0.868, 0.02]);
    kit.pipe('metal', [[0.75, 0.87, -0.2], [0.75, 1.1, -0.2], [0.75, 1.16, -0.1], [0.75, 1.08, -0.02]], 0.014);
    // Coffee machine, always on.
    kit.soft('appliance', [0.34, 0.36, 0.36], [-1.25, 0.865, -0.06], 0.03);
    kit.box('shell', [0.24, 0.16, 0.02], [-1.25, 0.9, 0.115]);
    kit.cylinder('metal', [0.03, 0.03, 0.05], [-1.25, 1.04, 0.13], { sides: 12 });
    kit.box('bulb', [0.05, 0.012, 0.01], [-1.17, 1.15, 0.122]);
    mug(kit, 'paper', -1.25, 0.89, 0.15);
    for (const [i, slot] of (['ceramic', 'bookB', 'paper', 'bookC'] as const).entries()) {
      mug(kit, slot, -0.85 + i * 0.13, 0.865, -0.12);
    }
    // Kettle, and jars.
    kit.lathe('appliance', [[0.001, 0], [0.085, 0], [0.09, 0.08], [0.06, 0.17], [0.02, 0.19], [0.001, 0.2]], [-1.9, 0.865, 0]);
    for (const [i, h] of [0.2, 0.16, 0.24].entries()) {
      kit.cylinder('paper', [0.055, 0.055, h], [1.7 + i * 0.16, 0.865, -0.12]);
      kit.cylinder('wood', [0.058, 0.058, 0.025], [1.7 + i * 0.16, 0.865 + h, -0.12]);
    }
    smallPlant(kit, look, 2.2, 0.865, -0.05, random);
  });

  kit.at(fridge.x, fridge.z, 0, () => {
    const { width, depth } = fridge;
    kit.soft('appliance', [width, 1.85, depth], [0, 0.02, 0], 0.05);
    kit.box('shell', [width - 0.02, 0.01, 0.01], [0, 1.22, depth / 2]);
    for (const [y, h] of [[1.28, 0.34], [0.7, 0.46]] as const) {
      kit.soft('metal', [0.025, h, 0.035], [-width / 2 + 0.1, y, depth / 2 + 0.03], 0.01);
    }
    for (const [slot, x, y] of [['bookC', 0.1, 1.5], ['bookA', 0.22, 1.42], ['bookB', 0.05, 1]] as const) {
      kit.box(slot, [0.09, 0.09, 0.006], [x, y, depth / 2 + 0.004], [0, 0, x - 0.1]);
    }
  });

  kit.at(island.x, island.z, 0, () => {
    const { width, depth, height } = island;
    kit.box('cabinet', [width - 0.2, height - 0.05, depth - 0.3], [0, 0, -0.12]);
    for (let i = 0; i < 9; i++) {
      kit.soft('cabinet', [(width - 0.22) / 9 - 0.015, height - 0.16, 0.02], [((i - 4) * (width - 0.2)) / 9, 0.08, depth / 2 - 0.26], 0.008);
    }
    kit.soft('counter', [width, 0.05, depth], [0, height - 0.05, 0], 0.015);
    kit.lathe('wood', [[0.001, 0], [0.08, 0], [0.17, 0.08], [0.16, 0.085], [0.07, 0.02], [0.001, 0.02]], [0, height, -0.08]);
    for (const [slot, x, z] of [['cushion', 0.05, 0], ['ceramic', -0.05, 0.03], ['leafAlt', 0, -0.05], ['bookC', 0.01, 0.06]] as const) {
      kit.ball(slot, [x, height + 0.085, z - 0.08], 0.05);
    }
  });
  for (const dx of [-0.85, 0.85]) pendant(kit, look, island.x + dx, island.z, 1.98, 1.1);
  for (const stool of SEATS) {
    if (stool.kind !== 'bar') continue;
    kit.at(stool.x, stool.z, stool.heading, () => {
      kit.cylinder('chairBase', [0.17, 0.19, 0.02], [0, 0, 0], { sides: 24 });
      kit.cylinder('chairBase', [0.022, 0.026, stool.seat - 0.08], [0, 0.02, 0], { sides: 12 });
      kit.lathe('chairBase', [[0.125, 0], [0.137, 0.01], [0.125, 0.02]], [0, 0.24, 0]);
      kit.cylinder('chair', [0.17, 0.16, 0.07], [0, stool.seat - 0.075, 0], { sides: 24 });
    });
  }

  kit.at(cooler.x, cooler.z, cooler.heading, () => {
    kit.soft('appliance', [0.34, 0.95, 0.34], [0, 0, 0], 0.03);
    kit.box('shell', [0.2, 0.16, 0.02], [0, 0.68, 0.165]);
    for (const [x, slot] of [[-0.05, 'bookB'], [0.05, 'bookA']] as const) {
      kit.box(slot, [0.03, 0.03, 0.03], [x, 0.79, 0.185]);
    }
    kit.lathe('divider', [[0.05, 0], [0.13, 0.05], [0.14, 0.1], [0.135, 0.32], [0.1, 0.38], [0.001, 0.39]], [0, 0.95, 0]);
  });
}

function tennisTable(kit: Kit) {
  const { x, z, width, depth, height } = FURNITURE.tennis;
  kit.soft('rugAlt', [width + 1.7, 0.01, depth + 2.7], [x, 0, z], 0.004);
  kit.box('rug', [width + 1.56, 0.003, depth + 2.56], [x, 0.009, z]);
  kit.at(x, z, 0, () => {
    kit.soft('court', [width, 0.04, depth], [0, height - 0.04, 0], 0.008);
    const line = (w: number, d: number, lx: number, lz: number) =>
      kit.box('line', [w, 0.002, d], [lx, height, lz]);
    for (const side of [-1, 1]) {
      line(0.025, depth, side * (width / 2 - 0.013), 0);
      line(width, 0.025, 0, side * (depth / 2 - 0.013));
      kit.box('shell', [0.02, 0.18, 0.02], [side * (width / 2 + 0.05), height - 0.02, 0]);
      for (const end of [-1, 1]) {
        kit.box('leg', [0.05, height - 0.04, 0.05], [side * (width / 2 - 0.16), 0, end * (depth / 2 - 0.35)]);
      }
      kit.box('leg', [width - 0.3, 0.05, 0.04], [0, 0.28, side * (depth / 2 - 0.35)]);
    }
    line(0.012, depth, 0, 0);
    kit.box('line', [width + 0.12, 0.018, 0.008], [0, height + 0.145, 0]);
    // The net: a few threads are enough from any distance.
    for (let y = 0.02; y < 0.14; y += 0.03) kit.box('shell', [width + 0.1, 0.004, 0.004], [0, height + y, 0]);
    for (let i = 0; i <= 26; i++) {
      kit.box('shell', [0.004, 0.14, 0.004], [((i - 13) * (width + 0.1)) / 26, height, 0]);
    }
  });
}

function corners(kit: Kit) {
  const { bench, sideboard, coatRack } = { ...FURNITURE, coatRack: { x: MEETING.x0 + 0.3, z: MEETING.z1 + 0.28 } };
  kit.at(bench.x, bench.z, Math.PI, () => {
    kit.soft('wood', [bench.width, 0.05, bench.depth], [0, 0.36, 0], 0.015);
    kit.soft('cushion', [bench.width - 0.1, 0.05, bench.depth - 0.06], [0, 0.405, 0], 0.02);
    for (const side of [-1, 1]) {
      kit.soft('leg', [0.05, 0.36, bench.depth - 0.06], [side * (bench.width / 2 - 0.12), 0, 0], 0.01);
    }
    // Spare bats and balls.
    for (const [x, slot] of [[-0.5, 'bookA'], [-0.28, 'shell']] as const) {
      kit.cylinder(slot, [0.075, 0.075, 0.014], [x, 0.455, 0.02], { sides: 18 });
      kit.box('wood', [0.026, 0.02, 0.1], [x, 0.452, -0.1]);
    }
    for (const x of [0.4, 0.47, 0.44]) kit.ball('paper', [x, 0.47, x - 0.42], 0.02);
  });

  kit.at(sideboard.x, sideboard.z, EAST, () => {
    kit.soft('wood', [sideboard.width, 0.62, sideboard.depth], [0, 0.06, 0], 0.02);
    for (const side of [-1, 1]) {
      kit.soft('cabinet', [sideboard.width / 2 - 0.05, 0.5, 0.02], [side * (sideboard.width / 4 - 0.01), 0.12, sideboard.depth / 2], 0.008);
      kit.box('leg', [0.04, 0.06, sideboard.depth - 0.08], [side * (sideboard.width / 2 - 0.08), 0, 0]);
    }
    kit.lathe('ceramic', [[0.001, 0], [0.05, 0], [0.085, 0.09], [0.03, 0.2], [0.045, 0.25], [0.03, 0.25], [0.001, 0.1]], [0.2, 0.68, 0]);
    for (const [dx, h, slot] of [[0, 0.3, 'leafAlt'], [0.05, 0.24, 'cushion'], [-0.05, 0.26, 'cushionAlt']] as const) {
      kit.pipe('leaf', [[0, 0, 0], [dx * 0.6, h * 0.6, 0.01], [dx * 1.6, h, 0.02]], 0.005, [0.2, 0.9, 0]);
      kit.ball(slot, [0.2 + dx * 1.6, 0.9 + h, 0.02], 0.035);
    }
    stack(kit, -0.18, 0.68, 0, 2, () => 0.6);
  });

  kit.at(coatRack.x, coatRack.z, 0, () => {
    kit.cylinder('wood', [0.018, 0.022, 1.7], [0, 0, 0], { sides: 10 });
    kit.cylinder('wood', [0.15, 0.17, 0.03], [0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      kit.at(0, 0, (i * Math.PI) / 2 + 0.4, () => {
        kit.pipe('wood', [[0, 1.58, 0], [0, 1.6, 0.1], [0, 1.68, 0.14]], 0.01);
      });
    }
    kit.lathe('sofa', [[0.06, 0.62], [0.13, 0], [0.1, 0.02], [0.03, 0.64]], [0.03, 0.94, 0.12]);
    kit.lathe('cushion', [[0.05, 0.5], [0.1, 0], [0.07, 0.02], [0.03, 0.52]], [0.12, 1.06, -0.05]);
  });
}
