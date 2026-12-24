import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  Euler,
  type Shape,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SLOTS, type Slot } from './looks';

type Triple = readonly [x: number, y: number, z: number];

/**
 * Collects simple solids into one geometry. Every vertex points at a slot of the palette texture, so a whole
 * office is a single draw call and one material.
 */
export class Kit {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly #uvs: number[] = [];
  readonly #shades: number[] = [];
  readonly #indices: number[] = [];
  #frame = new Matrix4();

  /** Everything added inside `build` stands at this point of the floor, turned by `heading`. */
  at(x: number, z: number, heading: number, build: () => void, y = 0): void {
    const outer = this.#frame;
    this.#frame = outer
      .clone()
      .multiply(new Matrix4().makeRotationY(heading).setPosition(x, y, z));
    build();
    this.#frame = outer;
  }

  add(slot: Slot, geometry: BufferGeometry, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0]): void {
    const matrix = new Matrix4()
      .compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...turn, 'YXZ')),
        new Vector3(1, 1, 1),
      )
      .premultiply(this.#frame);
    geometry.applyMatrix4(matrix);
    const { position, normal } = geometry.attributes as Record<string, BufferAttribute>;
    const first = this.#positions.length / 3;
    const u = (SLOTS.indexOf(slot) + 0.5) / SLOTS.length;
    for (let i = 0; i < position!.count; i++) {
      const y = position!.getY(i);
      this.#positions.push(position!.getX(i), y, position!.getZ(i));
      this.#normals.push(normal!.getX(i), normal!.getY(i), normal!.getZ(i));
      this.#uvs.push(u, 0.5);
      // Less light reaches what is close to the floor.
      const shade = 0.72 + 0.28 * Math.min(1, Math.max(0, y) / 0.45);
      this.#shades.push(shade, shade, shade);
    }
    const { index } = geometry;
    const count = index ? index.count : position!.count;
    for (let i = 0; i < count; i++) this.#indices.push(first + (index ? index.getX(i) : i));
    geometry.dispose();
  }

  /** `at` is the middle of the bottom. */
  box(slot: Slot, [w, h, d]: Triple, [x, y, z]: Triple, turn?: Triple): void {
    this.add(slot, new BoxGeometry(w, h, d), [x, y + h / 2, z], turn);
  }

  soft(slot: Slot, [w, h, d]: Triple, [x, y, z]: Triple, radius = 0.03, turn?: Triple): void {
    const segments = radius > 0.05 ? 3 : 1;
    const geometry = new RoundedBoxGeometry(w, h, d, segments, radius);
    this.add(slot, geometry, [x, y + h / 2, z], turn);
  }

  cylinder(
    slot: Slot,
    [top, bottom, h]: Triple,
    [x, y, z]: Triple,
    { turn, sides = 20, open = false }: { turn?: Triple; sides?: number; open?: boolean } = {},
  ): void {
    this.add(slot, new CylinderGeometry(top, bottom, h, sides, 1, open), [x, y + h / 2, z], turn);
  }

  /** `at` is the middle. */
  ball(slot: Slot, [x, y, z]: Triple, radius: number, [sx, sy, sz]: Triple = [1, 1, 1]): void {
    this.add(slot, new SphereGeometry(radius, 14, 10).scale(sx, sy, sz), [x, y, z]);
  }

  /** Turned on a lathe from pairs of radius and height. */
  lathe(slot: Slot, profile: readonly (readonly [number, number])[], at: Triple): void {
    this.add(slot, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 24), at);
  }

  pipe(slot: Slot, points: readonly Triple[], radius: number, at?: Triple): void {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    this.add(slot, new TubeGeometry(curve, points.length * 5, radius, 6), at);
  }

  extrude(slot: Slot, shape: Shape, depth: number, at?: Triple, turn?: Triple): void {
    this.add(slot, new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 18 }), at, turn);
  }

  build(): BufferGeometry {
    const attribute = (values: number[], size: number) =>
      new BufferAttribute(new Float32Array(values), size);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', attribute(this.#positions, 3));
    geometry.setAttribute('normal', attribute(this.#normals, 3));
    geometry.setAttribute('uv', attribute(this.#uvs, 2));
    geometry.setAttribute('color', attribute(this.#shades, 3));
    geometry.setIndex(this.#indices);
    return geometry;
  }
}
