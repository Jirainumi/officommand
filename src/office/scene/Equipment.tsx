import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Theme } from '../../client/themes';
import { isWorkplace, type Person } from '../plan/crowd';
import { ahead, SEATS, type Screen } from '../plan/layout';
import type { World } from '../world';
import { buildChair, buildLaptop } from './furniture';
import { LOOKS } from './looks';
import { paletteMaterial } from './materials';
import { createScreens, pictureOf } from './screens';

export const MONITOR = { width: 0.6, height: 0.35 } as const;
export const LAPTOP = { width: 0.315, height: 0.2 } as const;
const DESKS = SEATS.filter(({ kind }) => kind === 'desk');
const MOST = 128;

const matrix = new Matrix4();
const position = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Where somebody's screen is right now, or `null` when they are not at work. */
export function screenOf(person: Person): (Screen & { portable: boolean }) | null {
  const place = person.at;
  if (!place || !isWorkplace(person) || person.settled < 0.95) return null;
  if (place.screen) {
    // Nobody leaves a laptop floating above the sofa.
    if (place.kind === 'lounge' && person.risen > 0) return null;
    return { ...place.screen, portable: place.kind !== 'desk' };
  }
  return { ...ahead(person, person.heading, 0.4), y: 1.02, heading: person.heading + Math.PI, portable: true };
}

/** Chairs, laptops and everything that glows on them: whatever follows the people. */
export function Equipment({ theme, world }: { theme: Theme; world: World }) {
  const set = useMemo(() => {
    const look = LOOKS[theme];
    const material: MeshStandardMaterial = paletteMaterial(look);
    const chairs = new InstancedMesh(buildChair(look), material, world.crowd.chairs.length);
    const laptops = new InstancedMesh(buildLaptop(), material, MOST);
    for (const mesh of [chairs, laptops]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
    return { material, chairs, laptops };
  }, [theme, world]);
  const screens = useMemo(() => createScreens(MOST + DESKS.length), []);

  useEffect(
    () => () => {
      for (const mesh of [set.chairs, set.laptops]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      set.material.dispose();
    },
    [set],
  );
  useEffect(() => () => screens.dispose(), [screens]);

  useFrame(() => {
    const { crowd, agents, clock } = world;
    crowd.chairs.forEach(({ place, heading, back }, i) => {
      const at = ahead(place, place.heading, -back);
      set.chairs.setMatrixAt(i, matrix.makeRotationY(heading).setPosition(at.x, 0, at.z));
    });
    set.chairs.instanceMatrix.needsUpdate = true;

    let shown = 0;
    let laptops = 0;
    const show = (screen: Screen, { width, height }: { width: number; height: number }, person?: Person) => {
      const front = ahead(screen, screen.heading, 0.002);
      turn.setFromAxisAngle(UP, screen.heading);
      matrix.compose(position.set(front.x, screen.y, front.z), turn, size.set(width, height, 1));
      screens.mesh.setMatrixAt(shown, matrix);
      screens.show(shown++, pictureOf(person && agents.get(person.id)));
    };
    const users = new Map<Screen | undefined, Person>();
    for (const person of crowd.people.values()) {
      const screen = screenOf(person);
      if (!screen) continue;
      if (!screen.portable) users.set(person.at!.screen, person);
      else if (laptops < MOST) {
        set.laptops.setMatrixAt(laptops++, matrix.makeRotationY(screen.heading).setPosition(screen.x, screen.y, screen.z));
        show(screen, LAPTOP, person);
      }
    }
    for (const desk of DESKS) show(desk.screen!, MONITOR, users.get(desk.screen));
    set.laptops.count = laptops;
    set.laptops.instanceMatrix.needsUpdate = true;
    screens.commit(shown, clock);
  });

  return (
    <>
      <primitive object={set.chairs} />
      <primitive object={set.laptops} />
      <primitive object={screens.mesh} />
    </>
  );
}
