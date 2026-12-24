import { DoubleSide, MeshStandardMaterial, SkinnedMesh, type Bone } from 'three';
import type { Persona } from '../../core/persona';
import { BONES, buildBody, createSkeleton, JOINT, type BoneName } from './body';
import { ease, poseFor, REST, strideLength, type Pose, type Situation } from './poses';
import { looksOf } from './wardrobe';

/** One material for everybody: colours are part of the geometry. */
export const figureMaterial = () =>
  new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: DoubleSide });

/** A person one can see. Moved every frame, without React. */
export class Figure {
  readonly mesh: SkinnedMesh;
  readonly scale: number;
  readonly #bones: Record<BoneName, Bone>;
  readonly #pose: Pose = { ...REST };
  readonly #offset: number;
  #stride = 0;
  #fresh = true;

  constructor({ gender, seed, name }: Persona, material: MeshStandardMaterial) {
    const looks = looksOf({ gender, seed, name });
    this.scale = looks.scale;
    this.#offset = (seed % 1000) / 7;
    this.mesh = new SkinnedMesh(buildBody(looks), material);
    const skeleton = createSkeleton(looks);
    this.#bones = Object.fromEntries(BONES.map((n, i) => [n, skeleton.bones[i]!])) as Record<BoneName, Bone>;
    this.mesh.add(skeleton.bones[0]!);
    this.mesh.bind(skeleton);
    this.mesh.scale.setScalar(looks.scale);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    // Its box would have to follow every movement; there are never more than a few dozen figures.
    this.mesh.frustumCulled = false;
  }

  get hand(): Bone {
    return this.#bones.handR;
  }
  get head(): Bone {
    return this.#bones.head;
  }

  /** Looking through somebody's eyes, their own head must not be in the way. */
  hideHead(hidden: boolean) {
    this.#bones.head.scale.setScalar(hidden ? 0.001 : 1);
  }

  update(situation: Omit<Situation, 'time' | 'stride'>, clock: number, dt: number) {
    const time = clock + this.#offset;
    const { speed, seat } = situation;
    if (speed > 0.05) this.#stride += (speed * dt * Math.PI * 2) / (strideLength(speed) * this.scale);
    const target = poseFor({ ...situation, seat: seat / this.scale, time, stride: this.#stride });
    ease(this.#pose, target, this.#fresh || situation.still ? 1 : 1 - Math.exp(-dt * 15));
    this.#fresh = false;
    this.#apply(this.#pose);
    this.#bones.eyes.scale.y = !situation.still && (time * 0.29) % 1 < 0.035 ? 0.12 : 1;
  }

  #apply(p: Pose) {
    const b = this.#bones;
    b.hips.position.y = JOINT.hip + p.lift;
    b.hips.rotation.set(p.lean, 0, p.sway * 0.4);
    b.spine.rotation.set(p.bend, p.twist, p.sway * 0.6);
    b.head.rotation.set(p.nod, p.look, p.tip, 'YXZ');
    b.armL.rotation.set(-p.armL, -p.inL, p.outL, 'XZY');
    b.armR.rotation.set(-p.armR, p.inR, -p.outR, 'XZY');
    b.foreL.rotation.x = -p.elbowL;
    b.foreR.rotation.x = -p.elbowR;
    b.legL.rotation.set(-p.legL, 0, p.apart, 'XZY');
    b.legR.rotation.set(-p.legR, 0, -p.apart, 'XZY');
    b.shinL.rotation.x = p.kneeL;
    b.shinR.rotation.x = p.kneeR;
    b.footL.rotation.x = -p.footL;
    b.footR.rotation.x = -p.footR;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
  }
}
