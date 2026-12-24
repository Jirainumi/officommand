import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Matrix4,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Triple = readonly [x: number, y: number, z: number];

/** One horizontal cross-section of a limb or a torso. `bone` moves it; `next` shares the work by `mix`. */
export interface Ring {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
  bone: number;
  next?: number;
  mix?: number;
  color?: string;
}

/** Builds a body out of soft shapes that are attached to bones. */
export class Sculpture {
  readonly #parts: BufferGeometry[] = [];

  #add(
    geometry: BufferGeometry,
    color: (vertex: number) => string,
    weights: (vertex: number) => readonly [bone: number, next: number, mix: number],
  ) {
    const count = geometry.attributes.position!.count;
    const colors = new Float32Array(count * 3);
    const indices = new Uint16Array(count * 4);
    const shares = new Float32Array(count * 4);
    const paint = new Color();
    for (let i = 0; i < count; i++) {
      paint.set(color(i)).toArray(colors, i * 3);
      const [bone, next, mix] = weights(i);
      indices.set([bone, next], i * 4);
      shares.set([1 - mix, mix], i * 4);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setAttribute('skinIndex', new BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(shares, 4));
    geometry.deleteAttribute('uv');
    this.#parts.push(geometry);
  }

  /** A closed tube through the rings, from the first to the last. */
  loft(color: string, rings: readonly Ring[], around = 14, weigh?: (x: number, ring: Ring) => readonly [number, number, number]) {
    const positions: number[] = [];
    const index: number[] = [];
    for (const { y, rx, rz, x = 0, z = 0 } of rings) {
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        positions.push(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz);
      }
    }
    const down = rings[0]!.y > rings.at(-1)!.y;
    const quad = (a: number, b: number, c: number, d: number) =>
      down ? index.push(a, c, b, b, c, d) : index.push(a, b, c, b, d, c);
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let i = 0; i < around; i++) {
        const j = (i + 1) % around;
        quad(r * around + i, r * around + j, (r + 1) * around + i, (r + 1) * around + j);
      }
    }
    for (const [r, flip] of [[0, down], [rings.length - 1, !down]] as const) {
      const ring = rings[r]!;
      const middle = positions.length / 3;
      positions.push(ring.x ?? 0, ring.y, ring.z ?? 0);
      for (let i = 0; i < around; i++) {
        const [a, b] = [r * around + i, r * around + ((i + 1) % around)];
        index.push(middle, ...(flip ? [a, b] : [b, a]));
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const ringOf = (i: number) =>
      rings[i < rings.length * around ? Math.floor(i / around) : i - rings.length * around === 0 ? 0 : rings.length - 1]!;
    this.#add(
      geometry,
      (i) => ringOf(i).color ?? color,
      (i) => {
        const ring = ringOf(i);
        return weigh?.(positions[i * 3]!, ring) ?? [ring.bone, ring.next ?? ring.bone, ring.mix ?? 0];
      },
    );
  }

  ball(color: string, bone: number, at: Triple, radius: number, scale: Triple = [1, 1, 1], detail = 12) {
    const geometry = new SphereGeometry(radius, detail, Math.ceil(detail * 0.7)).scale(...scale).translate(...at);
    this.#add(geometry, () => color, () => [bone, bone, 0]);
  }

  solid(color: string, bone: number, geometry: BufferGeometry, matrix?: Matrix4) {
    if (matrix) geometry.applyMatrix4(matrix);
    this.#add(geometry, () => color, () => [bone, bone, 0]);
  }

  pipe(color: string, bone: number, points: readonly Triple[], radius: number, taper = 1) {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const along = points.length * 3;
    const geometry = new TubeGeometry(curve, along, radius, 7);
    if (taper !== 1) {
      const { position } = geometry.attributes;
      for (let i = 0; i < position!.count; i++) {
        const t = Math.floor(i / 8) / along;
        const c = curve.getPointAt(t);
        const s = 1 + (taper - 1) * t;
        position!.setXYZ(
          i,
          c.x + (position!.getX(i) - c.x) * s,
          c.y + (position!.getY(i) - c.y) * s,
          c.z + (position!.getZ(i) - c.z) * s,
        );
      }
    }
    this.solid(color, bone, geometry);
  }

  /** A curved sheet; `at` maps the unit square to space. */
  sheet(color: string, bone: number, [nu, nv]: readonly [number, number], at: (u: number, v: number) => Triple) {
    const positions: number[] = [];
    const index: number[] = [];
    for (let v = 0; v <= nv; v++) {
      for (let u = 0; u <= nu; u++) positions.push(...at(u / nu, v / nv));
    }
    for (let v = 0; v < nv; v++) {
      for (let u = 0; u < nu; u++) {
        const a = v * (nu + 1) + u;
        index.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.solid(color, bone, geometry);
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.#parts);
    this.#parts.forEach((part) => part.dispose());
    return merged;
  }
}
