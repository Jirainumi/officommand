import {
  Bone,
  BoxGeometry,
  Color,
  Matrix4,
  Skeleton,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { randomFrom } from '../plan/random';
import { Sculpture, type Ring, type Triple } from './sculpt';
import type { Looks } from './wardrobe';

export const BONES = [
  'hips', 'spine', 'head', 'eyes',
  'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
  'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR',
] as const;
export type BoneName = (typeof BONES)[number];
const B = Object.fromEntries(BONES.map((name, i) => [name, i])) as Record<BoneName, number>;

/** Heights of the joints of somebody standing with the arms hanging down, before scaling. */
export const JOINT = {
  hip: 0.78,
  knee: 0.43,
  ankle: 0.085,
  waist: 0.93,
  shoulder: 1.23,
  elbow: 0.96,
  wrist: 0.72,
  neck: 1.35,
  head: 1.55,
} as const;
const HIP_X = 0.088;
const EYES: Triple = [0, JOINT.head + 0.005, 0.17];
const shoulderX = (looks: Looks) => (looks.gender === 'female' ? 0.17 : 0.205);

export function createSkeleton(looks: Looks): Skeleton {
  const sx = shoulderX(looks);
  const places: Record<BoneName, readonly [parent: BoneName | null, at: Triple]> = {
    hips: [null, [0, JOINT.hip, 0]],
    spine: ['hips', [0, JOINT.waist, 0]],
    head: ['spine', [0, JOINT.neck, 0]],
    eyes: ['head', EYES],
    armL: ['spine', [sx, JOINT.shoulder, 0]],
    foreL: ['armL', [sx, JOINT.elbow, 0]],
    handL: ['foreL', [sx, JOINT.wrist, 0]],
    armR: ['spine', [-sx, JOINT.shoulder, 0]],
    foreR: ['armR', [-sx, JOINT.elbow, 0]],
    handR: ['foreR', [-sx, JOINT.wrist, 0]],
    legL: ['hips', [HIP_X, JOINT.hip, 0]],
    shinL: ['legL', [HIP_X, JOINT.knee, 0]],
    footL: ['shinL', [HIP_X, JOINT.ankle, 0]],
    legR: ['hips', [-HIP_X, JOINT.hip, 0]],
    shinR: ['legR', [-HIP_X, JOINT.knee, 0]],
    footR: ['shinR', [-HIP_X, JOINT.ankle, 0]],
  };
  const bones = BONES.map((name) => Object.assign(new Bone(), { name }));
  BONES.forEach((name, i) => {
    const [parent, at] = places[name];
    const from = parent ? places[parent][1] : ([0, 0, 0] as const);
    bones[i]!.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    if (parent) bones[B[parent]]!.add(bones[i]!);
  });
  // Bind them where they were just put: at the origin, unscaled.
  bones[0]!.updateMatrixWorld(true);
  return new Skeleton(bones);
}

const mixed = (a: string, b: string, t: number) =>
  `#${new Color(a).lerp(new Color(b), t).getHexString()}`;

export function buildBody(looks: Looks): BufferGeometry {
  const s = new Sculpture();
  head(s, looks);
  hair(s, looks);
  torso(s, looks);
  for (const side of [1, -1] as const) {
    arm(s, looks, side);
    leg(s, looks, side);
  }
  return s.build();
}

// Head

function head(s: Sculpture, looks: Looks) {
  const { skin, gender, beard, hairColor } = looks;
  const female = gender === 'female';
  const [cx, cy, cz] = [0, JOINT.head, 0.005];
  const face = new SphereGeometry(0.19, 26, 20);
  const { position } = face.attributes;
  const p = new Vector3();
  for (let i = 0; i < position!.count; i++) {
    p.fromBufferAttribute(position!, i);
    const low = Math.max(0, -p.y / 0.19);
    p.x *= 0.95 - low * low * (female ? 0.24 : 0.08);
    p.z *= 0.97 - low * low * 0.1;
    p.z += low * low * 0.02;
    p.y *= p.y < 0 ? 1.08 : 1.04;
    position!.setXYZ(i, p.x + cx, p.y + cy, p.z + cz);
  }
  face.computeVertexNormals();
  s.solid(skin, B.head, face);

  const shade = mixed(skin, '#a03a2a', 0.22);
  s.ball(shade, B.head, [0, cy - 0.035, 0.193], female ? 0.016 : 0.021, [0.9, 1, 0.9], 8);
  for (const side of [1, -1]) {
    s.ball(skin, B.head, [side * 0.18, cy - 0.015, 0], 0.036, [0.45, 1, 0.8], 8);
    s.ball('#2a2029', B.eyes, [side * 0.067, EYES[1], 0.171], female ? 0.023 : 0.0205, [0.82, 1.3, 0.5], 10);
    s.ball('#ffffff', B.eyes, [side * 0.067 + 0.007, EYES[1] + 0.012, 0.181], 0.0062, [1, 1, 0.6], 6);
    if (female) {
      // Lashes, and a little colour on the cheeks.
      const lash = new BoxGeometry(0.026, 0.007, 0.008);
      s.solid('#2a2029', B.eyes, lash, turnedAt([side * 0.088, EYES[1] + 0.021, 0.163], [0, side * 0.5, side * 0.55]));
      const cheek = new SphereGeometry(0.024, 10, 8).scale(1, 0.72, 0.12);
      s.solid(mixed(skin, '#f0566b', 0.3), B.head, cheek, turnedAt([side * 0.1, cy - 0.052, 0.151], [0.15, side * 0.62, 0]));
      s.ball(looks.accent, B.head, [side * 0.186, cy - 0.055, 0.004], 0.0125, [1, 1, 1], 6);
    }
    const brow = new BoxGeometry(female ? 0.044 : 0.052, female ? 0.008 : 0.015, 0.012);
    const browColor = mixed(hairColor, '#241a1a', 0.35);
    s.solid(browColor, B.head, brow, turnedAt([side * 0.068, cy + 0.062, 0.174], [-0.2, side * 0.35, side * -0.02]));
  }

  const mouth = new TorusGeometry(0.036, female ? 0.0085 : 0.0062, 6, 12, 1.9);
  const lips = female ? '#cf4a5c' : mixed(skin, '#6a2323', 0.55);
  s.solid(lips, B.head, mouth, turnedAt([0, cy - 0.06, 0.168], [-0.15, 0, -Math.PI / 2 - 0.95]));

  if (beard !== 'none') {
    const color = beard === 'short' ? mixed(hairColor, skin, 0.3) : hairColor;
    const thick = beard === 'full' ? 1.13 : 1.045;
    if (beard !== 'moustache') {
      s.sheet(color, B.head, [18, 6], (u, v) => {
        const a = (u - 0.5) * 3.5;
        const front = Math.cos(a);
        const top = front > 0.6 ? -0.088 : -0.088 + (0.6 - front) * 0.16;
        const y = top + (-0.21 - top) * v;
        const level = Math.sqrt(Math.max(0, 1 - (y / 0.208) ** 2));
        const r = 0.19 * Math.max(level * thick, 0.05) * (v === 0 ? 0.92 : 1);
        return [Math.sin(a) * r * 0.93, cy + y * (beard === 'full' ? 1.08 : 1.01), cz + front * r + 0.008];
      });
    }
    s.pipe(color, B.head, [[-0.052, cy - 0.076, 0.167], [0, cy - 0.054, 0.19], [0.052, cy - 0.076, 0.167]], 0.013);
  }

  if (looks.glasses) {
    for (const side of [1, -1]) {
      s.solid('#2a2a33', B.head, new TorusGeometry(0.041, 0.0055, 6, 18), turnedAt([side * 0.069, EYES[1], 0.188], [0, side * 0.22, 0]));
      s.pipe('#2a2a33', B.head, [[side * 0.107, EYES[1] + 0.008, 0.176], [side * 0.17, EYES[1] + 0.01, 0.09], [side * 0.182, EYES[1], 0]], 0.0045);
    }
    s.pipe('#2a2a33', B.head, [[-0.03, EYES[1] + 0.006, 0.194], [0.03, EYES[1] + 0.006, 0.194]], 0.0045);
  }
}

const turnedAt = (at: Triple, [x, y, z]: Triple) =>
  new Matrix4()
    .makeRotationY(y)
    .multiply(new Matrix4().makeRotationX(x))
    .multiply(new Matrix4().makeRotationZ(z))
    .setPosition(...at);

// Hair

interface Cap {
  /** How low the hair reaches, measured from the middle of the head. */
  front: number;
  side: number;
  back: number;
  thick?: number;
  /** Extra volume towards a direction. `up`, `ahead` and `across` run from -1 to 1. */
  puff?: (up: number, ahead: number, across: number) => number;
}

function cap(s: Sculpture, color: string, { front, side, back, thick = 1.09, puff = () => 0 }: Cap) {
  const cy = JOINT.head;
  s.sheet(color, B.head, [30, 12], (u, v) => {
    const a = u * Math.PI * 2;
    const ahead = Math.cos(a);
    const low =
      ahead > 0
        ? side + (front - side) * smooth((ahead - 0.25) / 0.45)
        : side + (back - side) * smooth(-ahead / 0.7);
    // The last row bends under, which gives the edge its thickness.
    const edge = Math.min(1, v * 1.09);
    const lowest = Math.acos(Math.max(-0.98, low / 0.2));
    const polar = edge * lowest;
    const up = Math.cos(polar);
    const flat = Math.sin(polar);
    // Cut shorter towards the edge, as a hairdresser would.
    const volume = (thick - 1 + puff(up, ahead * flat, Math.sin(a) * flat)) * (1 - 0.6 * smooth((v - 0.62) / 0.3));
    const r = 0.19 * (v > 0.95 ? 0.95 : 1 + volume);
    return [Math.sin(a) * flat * r * 0.96, cy + up * r * 1.05, 0.003 + ahead * flat * r];
  });
}
const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** Loose hair around the back of the head, from ear to ear. `open` is how much of the face stays free. */
function curtain(s: Sculpture, color: string, length: number, open: number, flare: number, wave = 0) {
  const cy = JOINT.head;
  const shell = (inset: number) => (u: number, v: number): Triple => {
    const a = open + u * (Math.PI * 2 - open * 2);
    const y = 0.14 - v * (length + 0.14);
    const nearEnd = smooth((v - 0.35) / 0.65);
    // Follows the skull above the ears and falls freely below them.
    const round = y > 0 ? Math.sqrt(0.211 ** 2 - y * y) : 0.211;
    const r = (round + flare * nearEnd + Math.sin(v * 9 + a * 2) * wave - inset) * (1 - smooth((v - 0.9) / 0.1) * 0.12);
    return [Math.sin(a) * r, cy + y, Math.cos(a) * r * (Math.cos(a) < 0 ? 0.98 : 0.82)];
  };
  const outer = shell(0);
  s.sheet(color, B.head, [26, 12], outer);
  s.sheet(mixed(color, '#000000', 0.25), B.head, [26, 12], (u, v) => shell(0.035)(1 - u, v));
}

function hair(s: Sculpture, looks: Looks) {
  const { hair: style, hairColor: color, accent } = looks;
  const cy = JOINT.head;
  const fringe = (up: number, ahead: number, across: number) =>
    ahead > 0.5 ? 0.05 * (1 - Math.abs(across)) * up : 0;
  const locks = (length: number) => {
    for (const side of [1, -1]) {
      s.pipe(color, B.head, [[side * 0.135, cy + 0.12, 0.13], [side * 0.187, cy + 0.02, 0.1], [side * 0.18, cy - length, 0.09]], 0.026, 0.45);
    }
  };
  const random = randomFrom(3);

  switch (style) {
    case 'long':
      cap(s, color, { front: 0.108, side: 0, back: -0.1, puff: fringe });
      curtain(s, color, 0.42, 1.02, 0.035, 0.006);
      break;
    case 'bob':
      cap(s, color, { front: 0.088, side: 0, back: -0.1, thick: 1.12 });
      curtain(s, color, 0.19, 0.98, 0.028);
      break;
    case 'ponytail':
      cap(s, color, { front: 0.115, side: 0.0, back: -0.1, thick: 1.07 });
      locks(0.1);
      s.ball(accent, B.head, [0, cy + 0.11, -0.21], 0.042, [1, 1, 0.8]);
      s.pipe(color, B.head, [[0, cy + 0.11, -0.2], [0, cy + 0.12, -0.29], [0, cy - 0.04, -0.34], [0, cy - 0.24, -0.3], [0, cy - 0.38, -0.31]], 0.066, 0.35);
      break;
    case 'bun':
      cap(s, color, { front: 0.115, side: 0.0, back: -0.1, thick: 1.07 });
      locks(0.12);
      s.ball(color, B.head, [0, cy + 0.235, -0.07], 0.088, [1, 0.88, 1]);
      s.ball(accent, B.head, [0, cy + 0.185, -0.062], 0.066, [1, 0.4, 1]);
      break;
    case 'curls':
      cap(s, color, { front: 0.1, side: 0, back: -0.1, thick: 1.12 });
      for (let i = 0; i < 44; i++) {
        const a = 0.85 + (i / 44) * (Math.PI * 2 - 1.7);
        const y = 0.17 - ((i * 7) % 11) * 0.042;
        const r = y > 0.1 ? 0.15 : 0.215;
        s.ball(color, B.head, [Math.sin(a) * r, cy + y, Math.cos(a) * r * 0.92], 0.052 + random() * 0.018, [1, 1, 1], 7);
      }
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.1;
        s.ball(color, B.head, [Math.sin(a) * 0.15, cy + 0.155, Math.cos(a) * 0.14], 0.048, [1, 1, 1], 7);
      }
      break;
    case 'braid': {
      cap(s, color, { front: 0.105, side: 0, back: -0.1, puff: fringe });
      curtain(s, color, 0.13, 1.1, 0);
      const path: Triple[] = [[0.165, -0.1, -0.03], [0.178, -0.16, 0.05], [0.165, -0.225, 0.11], [0.148, -0.29, 0.135], [0.135, -0.35, 0.145], [0.125, -0.405, 0.15], [0.12, -0.45, 0.15]];
      path.forEach(([x, y, z], i) => s.ball(color, B.head, [x, cy + y, z], 0.047 - i * 0.003, [1, 0.85, 0.9], 8));
      s.ball(accent, B.head, [0.118, cy - 0.485, 0.15], 0.025, [1, 0.7, 1], 8);
      s.ball(color, B.head, [0.116, cy - 0.515, 0.15], 0.026, [0.8, 1.3, 0.8], 8);
      break;
    }
    case 'short':
      cap(s, color, { front: 0.1, side: 0.045, back: -0.055, thick: 1.07, puff: (up) => 0.05 * up });
      break;
    case 'quiff':
      cap(s, color, {
        front: 0.112,
        side: 0.05,
        back: -0.05,
        thick: 1.05,
        puff: (up, ahead) => (up > 0.3 ? 0.34 * smooth(ahead + 0.35) * smooth((up - 0.3) / 0.4) : 0),
      });
      break;
    case 'parted':
      cap(s, color, {
        front: 0.1,
        side: 0.03,
        back: -0.06,
        thick: 1.07,
        puff: (up, ahead, across) => 0.12 * smooth(across + 0.35) * smooth(up) + 0.05 * ahead * up,
      });
      break;
    case 'curlyTop':
      cap(s, color, { front: 0.115, side: 0.05, back: -0.05, thick: 1.05 });
      for (let i = 0; i < 26; i++) {
        const up = 1 - (i / 26) * 0.52;
        const flat = Math.sqrt(1 - up * up);
        const a = i * 2.4;
        s.ball(color, B.head, [Math.sin(a) * flat * 0.19, cy + up * 0.2 + 0.01, Math.cos(a) * flat * 0.19], 0.05, [1, 1, 1], 7);
      }
      break;
    case 'buzz':
      cap(s, mixed(color, looks.skin, 0.25), { front: 0.112, side: 0.04, back: -0.05, thick: 1.025 });
      break;
    case 'bald':
      break;
  }
}

// Body

/** Clothes that touch share this many corners; otherwise their edges look torn. */
const AROUND = 20;

const spineRing = (y: number, rx: number, rz: number, z = 0): Ring => ({
  y,
  rx,
  rz,
  z,
  bone: B.hips,
  next: B.spine,
  mix: smooth((y - 0.82) / 0.2),
});

const TORSO = {
  male: [
    [0.735, 0.168, 0.12], [0.8, 0.168, 0.12], [0.94, 0.158, 0.114], [1.07, 0.178, 0.124], [1.16, 0.19, 0.124],
    [1.23, 0.186, 0.112], [1.285, 0.14, 0.094], [1.325, 0.075, 0.07],
  ],
  female: [
    [0.735, 0.165, 0.12], [0.8, 0.162, 0.118], [0.94, 0.116, 0.092], [1.03, 0.132, 0.108, 0.01], [1.105, 0.15, 0.13, 0.018],
    [1.17, 0.147, 0.112, 0.008], [1.235, 0.138, 0.09], [1.285, 0.1, 0.076], [1.32, 0.06, 0.058],
  ],
} as const;

/** The front of the torso between two heights, slightly in front of the cloth. */
function chest(s: Sculpture, looks: Looks, color: string, from: number, to: number, width: (v: number) => number, off = 0.009) {
  const rings = TORSO[looks.gender];
  s.sheet(color, B.spine, [6, 16], (u, v) => {
    const y = from + (to - from) * v;
    const i = Math.max(1, rings.findIndex((ring) => ring[0] >= y));
    const [a, b] = [rings[i - 1]!, rings[i]!];
    const t = (y - a[0]) / (b[0] - a[0]);
    const at = (k: 1 | 2 | 3) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
    const angle = (0.5 - u) * 2 * width(v);
    return [Math.sin(angle) * (at(1) + off), y, at(3) + Math.cos(angle) * (at(2) + off)];
  });
}

function torso(s: Sculpture, looks: Looks) {
  const { gender, outfit, top, accent, bottom, skin } = looks;
  const female = gender === 'female';
  const neck = female ? 0.044 : 0.055;
  s.loft(skin, [
    { y: 1.27, rx: neck * 1.2, rz: neck * 1.15, bone: B.spine },
    { y: 1.335, rx: neck, rz: neck, bone: B.spine, next: B.head, mix: 0.5 },
    { y: 1.44, rx: neck, rz: neck, bone: B.head },
  ]);

  const long = outfit === 'dress' ? top : bottom;
  const rings: Ring[] = TORSO[gender].map(([y, rx, rz, z]) => spineRing(y, rx, rz, z));
  s.loft(top, rings, AROUND);
  // Trousers or skirt start under the hem.
  s.loft(long, [spineRing(0.86, 0.13, 0.1), spineRing(0.76, 0.163, 0.116), spineRing(0.7, 0.152, 0.106), spineRing(0.67, 0.1, 0.08)], AROUND);

  if (outfit === 'dress' || outfit === 'skirt') {
    const split = (x: number, ring: Ring) => {
      const down = smooth((0.86 - ring.y) / 0.34) * 0.85;
      return [B.hips, x > 0 ? B.legL : B.legR, down * smooth(Math.abs(x) / 0.05)] as const;
    };
    const flare: Ring[] = [
      { y: outfit === 'dress' ? 0.95 : 0.92, rx: 0.127, rz: 0.102, bone: B.hips },
      { y: 0.8, rx: 0.174, rz: 0.13, bone: B.hips },
      // Narrow at the back, where it is sat on.
      { y: 0.66, rx: 0.192, rz: 0.138, z: 0.022, bone: B.hips },
      { y: 0.5, rx: 0.206, rz: 0.152, z: 0.034, bone: B.hips },
      { y: 0.49, rx: 0.185, rz: 0.135, z: 0.03, bone: B.hips },
    ];
    s.loft(long, flare, AROUND, split);
  }

  switch (outfit) {
    case 'dress':
      s.loft(accent, [spineRing(0.925, 0.131, 0.106), spineRing(0.965, 0.128, 0.104)], AROUND);
      break;
    case 'blouse':
      collar(s, '#fff7ef', 0.064);
      chest(s, looks, '#fff7ef', 0.86, 1.28, () => 0.05);
      break;
    case 'cardigan':
      chest(s, looks, '#fff7ef', 0.76, 1.285, (v) => 0.2 + v * 0.18);
      for (const y of [0.9, 1.0]) s.ball(accent, B.spine, [0.045, y, y > 0.95 ? 0.115 : 0.112], 0.011, [1, 1, 0.5], 6);
      break;
    case 'skirt':
      s.pipe('#ffe9b0', B.spine, [[-0.062, 1.29, 0.045], [0, 1.21, 0.098], [0.062, 1.29, 0.045]], 0.0055);
      break;
    case 'shirt':
      collar(s, mixed(top, '#ffffff', 0.45), 0.078);
      chest(s, looks, mixed(top, '#000000', 0.18), 0.76, 1.26, () => 0.045);
      s.loft('#3a2a22', [spineRing(0.735, 0.17, 0.122), spineRing(0.765, 0.171, 0.123)], AROUND);
      break;
    case 'tshirt':
      chest(s, looks, accent, 1.03, 1.12, () => 1.15, 0.004);
      break;
    case 'hoodie':
      s.loft(mixed(top, '#000000', 0.12), [
        { y: 1.24, rx: 0.12, rz: 0.1, z: -0.035, bone: B.spine },
        { y: 1.3, rx: 0.115, rz: 0.1, z: -0.03, bone: B.spine },
        { y: 1.345, rx: 0.092, rz: 0.08, z: -0.03, bone: B.spine },
      ], AROUND);
      chest(s, looks, mixed(top, '#000000', 0.14), 0.8, 0.94, (v) => 0.75 - v * 0.2, 0.012);
      for (const side of [1, -1]) s.pipe('#f4f1ea', B.spine, [[side * 0.035, 1.28, 0.088], [side * 0.04, 1.2, 0.128], [side * 0.042, 1.12, 0.134]], 0.005);
      break;
    case 'blazer':
      chest(s, looks, '#f6f3ec', 0.95, 1.29, (v) => 0.06 + v * 0.42);
      chest(s, looks, accent, 0.95, 1.27, (v) => 0.12 - v * 0.05, 0.014);
      collar(s, '#f6f3ec', 0.074);
      s.ball('#2b2a30', B.spine, [0, 0.93, 0.116], 0.012, [1, 1, 0.5], 6);
      break;
  }
}

function collar(s: Sculpture, color: string, r: number) {
  s.loft(color, [
    { y: 1.27, rx: r * 1.1, rz: r * 1.05, bone: B.spine },
    { y: 1.295, rx: r * 1.3, rz: r * 1.25, bone: B.spine },
    { y: 1.345, rx: r, rz: r * 0.95, bone: B.spine },
    { y: 1.335, rx: r * 0.8, rz: r * 0.75, bone: B.spine },
  ], AROUND);
}

function arm(s: Sculpture, looks: Looks, side: 1 | -1) {
  const { gender, outfit, top, skin } = looks;
  const x = side * shoulderX(looks);
  const [bone, fore, hand] = side > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR];
  const size = gender === 'female' ? 0.8 : 1;
  const bare = outfit === 'tshirt' || outfit === 'dress' || outfit === 'skirt';
  const ring = (y: number, r: number, color?: string): Ring => ({
    y,
    x,
    rx: r * size,
    rz: r * size,
    bone,
    next: fore,
    mix: smooth((JOINT.elbow + 0.045 - y) / 0.09),
    color,
  });
  const cloth = bare ? skin : top;
  s.loft(cloth, [
    ring(1.275, 0.018, top),
    ring(1.262, 0.045, top),
    ring(1.23, 0.063, top),
    ring(1.16, 0.063, top),
    ring(1.085, bare ? 0.063 : 0.056, top),
    ring(1.084, bare ? 0.049 : 0.056),
    ring(1.0, 0.049),
    ring(0.965, 0.047),
    ring(0.93, 0.046),
    ring(0.83, 0.041),
    ring(0.745, bare ? 0.031 : 0.04),
    ring(0.735, 0.03),
  ], 12);
  s.ball(skin, hand, [x, 0.685, 0.004], 0.043 * (size + 0.1), [0.72, 1.18, 0.95], 9);
  s.ball(skin, hand, [x - side * 0.012, 0.695, 0.036], 0.0165, [0.9, 1.5, 0.9], 7);
}

function leg(s: Sculpture, looks: Looks, side: 1 | -1) {
  const { gender, outfit, bottom, skin, shoes } = looks;
  const x = side * HIP_X;
  const [bone, shin, foot] = side > 0 ? [B.legL, B.shinL, B.footL] : [B.legR, B.shinR, B.footR];
  const bare = outfit === 'dress' || outfit === 'skirt';
  const size = gender === 'female' ? 0.92 : 1;
  const slim = bare ? 0.8 : 1;
  const ring = (y: number, r: number): Ring => ({
    y,
    x,
    rx: r * size * slim,
    rz: r * size * slim * 1.06,
    bone,
    next: shin,
    mix: smooth((JOINT.knee + 0.055 - y) / 0.11),
  });
  s.loft(bare ? skin : bottom, [
    ring(0.8, 0.06),
    ring(0.765, 0.086),
    ring(0.68, 0.088),
    ring(0.56, 0.077),
    ring(0.48, 0.069),
    ring(0.43, 0.066),
    ring(0.38, 0.064),
    ring(0.26, bare ? 0.063 : 0.059),
    ring(0.1, bare ? 0.047 : 0.06),
    ring(0.09, 0.05),
  ], 12);

  const long = gender === 'female' ? 0.108 : 0.122;
  const shoe = new SphereGeometry(1, 14, 10).scale(0.056 * size, 0.062, long).translate(x, 0.05, 0.036);
  const { position } = shoe.attributes;
  for (let i = 0; i < position!.count; i++) position!.setY(i, Math.max(0.012, position!.getY(i)));
  shoe.computeVertexNormals();
  s.solid(shoes, foot, shoe);
  const sole = new SphereGeometry(1, 14, 4).scale(0.06 * size, 0.014, long + 0.004).translate(x, 0.014, 0.036);
  s.solid(mixed(shoes, '#ffffff', 0.55), foot, sole);
}
