import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BackSide,
  BufferAttribute,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type WebGLRenderer,
} from 'three';
import type { Quality } from '../quality';
import { BOARD, DOOR, FURNITURE, MEETING_TABLE, ROOM, SIGN } from '../plan/layout';
import type { World } from '../world';
import { floorLight, floorTexture, type Pool } from './floor';
import { buildFurniture } from './furniture';
import { LOOKS, type Look } from './looks';
import { haloMaterial, paletteMaterial } from './materials';
import { viewMaterial, viewTexture } from './outdoors';
import { buildShell, haloGeometry, SIDES, type Halo } from './shell';
import type { Theme } from '../../client/themes';

const { west, east, north, south } = ROOM;
const LAMPS = [
  { x: FURNITURE.floorLamp.x + 0.34, y: 1.5, z: FURNITURE.floorLamp.z + 0.3, reach: 1.9 },
  { x: MEETING_TABLE.x, y: 1.9, z: MEETING_TABLE.z, reach: 2.4 },
  { x: FURNITURE.island.x, y: 1.85, z: FURNITURE.island.z, reach: 2.3 },
  { x: 0.7, y: 2.1, z: 0.9, reach: 4.6 },
] as const;

/** Everything of a theme that lives on the graphics card, and the way to give it back. */
function createSet(look: Look) {
  const material = paletteMaterial(look);
  const shell = buildShell(look);
  const furniture = buildFurniture(look);
  const view = viewTexture(look.view);
  const outside = viewMaterial(view);
  const pattern = floorTexture(look);
  const dark = look.walls === 'neon';
  // By day the lamps only tint a floor that is dark enough to show it.
  const glowing = dark || look.walls === 'panels' ? LAMPS.slice(0, 3) : [];
  const pools: Pool[] = glowing.map(({ x, z, reach }) => ({
    x,
    z,
    radius: reach,
    color: look.lamp.color,
    strength: dark ? 0.3 : 0.05,
  }));
  if (dark) {
    for (let x = west; x < east; x += 1.5) {
      pools.push({ x: x + 0.75, z: north, radius: 2, color: '#2bb8d8', strength: 0.13 });
    }
    for (let z = north; z < south; z += 1.5) {
      pools.push({ x: west, z: z + 0.75, radius: 2, color: '#d8408f', strength: 0.13 });
    }
  }
  const light = floorLight(pools, dark ? 0.75 : 0.55);
  const floor = new MeshStandardMaterial({ map: pattern, roughness: look.floorRoughness });
  const overlay = new MeshBasicMaterial({
    map: light,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const glass = new MeshStandardMaterial({
    color: '#dfeeff',
    transparent: true,
    opacity: 0.13,
    roughness: 0.05,
    metalness: 0.2,
    depthWrite: false,
    side: DoubleSide,
  });
  const halo = haloMaterial();
  const glows = halosOf(look);
  const halos = glows.length > 0 ? haloGeometry(glows) : null;
  const plane = new PlaneGeometry(east - west, south - north).rotateX(-Math.PI / 2);

  const disposables = [
    material,
    ...Object.values(shell.walls),
    ...Object.values(shell.views),
    shell.ceiling,
    shell.door,
    furniture.solid,
    furniture.glass,
    furniture.bookcase,
    view,
    outside,
    pattern,
    light,
    floor,
    overlay,
    glass,
    halo,
    plane,
    ...(halos ? [halos] : []),
  ];
  return {
    material, shell, furniture, outside, floor, overlay, glass, halo, halos, plane,
    dispose: () => disposables.forEach((each) => each.dispose()),
  };
}

/** Light on the walls that no lamp of the scene gives. In daylight nobody would see it. */
function halosOf(look: Look): Halo[] {
  if (look.walls !== 'neon') return [];
  const { color } = look.lamp;
  const [left, right] = [SIGN.x - SIGN.width / 2, BOARD.x + BOARD.width / 2];
  return [
    { at: [(left + right) / 2, 1.9, north + 0.032], size: [right - left + 1.6, 2.6], facing: 'south', color, strength: 0.16 },
    { at: [0, 2.6, north + 0.03], size: [east - west, 1.5], facing: 'south', color: '#38d8ff', strength: 0.55 },
    { at: [west + 0.03, 2.6, 0], size: [south - north, 1.5], facing: 'east', color: '#ff4fab', strength: 0.5 },
    { at: [west + 0.032, 1.65, FURNITURE.floorLamp.z], size: [2.2, 1.9], facing: 'east', color, strength: 0.3 },
  ];
}

/** A tiny sky around the office. Its light reaches every side of everything, which no lamp does. */
function ambientLight(gl: WebGLRenderer, { ambient }: Look) {
  const sphere = new SphereGeometry(10, 24, 16);
  const position = sphere.attributes.position!;
  const [top, side, bottom] = [ambient.top, ambient.side, ambient.bottom].map((c) => new Color(c));
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) / 10;
    const mixed = side!.clone().lerp(up > 0 ? top! : bottom!, Math.min(1, Math.abs(up) * 1.4));
    mixed.multiplyScalar(up > 0 ? 1.25 : 0.7).toArray(colors, i * 3);
  }
  sphere.setAttribute('color', new BufferAttribute(colors, 3));
  const paint = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
  const scene = new Scene();
  scene.add(new Mesh(sphere, paint));
  const generator = new PMREMGenerator(gl);
  const target = generator.fromScene(scene, 0.03);
  generator.dispose();
  sphere.dispose();
  paint.dispose();
  return target;
}

/** The building with everything that does not depend on who is in it. */
export function Stage({ theme, quality, world }: { theme: Theme; quality: Quality; world: World }) {
  const look = LOOKS[theme];
  const set = useMemo(() => createSet(look), [look]);
  useEffect(() => () => set.dispose(), [set]);

  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    const target = ambientLight(gl, look);
    scene.environment = target.texture;
    scene.environmentIntensity = look.ambient.intensity;
    gl.toneMappingExposure = look.exposure;
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, look]);

  const walls = useRef<Group>(null);
  const door = useRef<Mesh>(null);
  const bookcase = useRef<Mesh>(null);
  useFrame(({ camera }, dt) => {
    // Like a doll's house: whatever stands between the camera and the room is left out.
    const { x, z } = camera.position;
    const inside = { north: z > north, south: z < south, west: x > west, east: x < east };
    walls.current?.children.forEach((wall, i) => (wall.visible = inside[SIDES[i]!]));
    if (bookcase.current) bookcase.current.visible = inside.west;

    const wanted = world.crowd.isDoorBusy() ? 1.75 : 0;
    if (door.current) {
      door.current.rotation.y += (wanted - door.current.rotation.y) * Math.min(1, dt * 5);
    }
  });

  const shadows = quality.shadowMap > 0;
  return (
    <>
      <directionalLight
        key={quality.shadowMap}
        color={look.sun.color}
        intensity={look.sun.intensity}
        position={[...look.sun.from]}
        castShadow={shadows}
        shadow-mapSize={[quality.shadowMap, quality.shadowMap]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={3}
      >
        <orthographicCamera attach="shadow-camera" args={[-11, 11, 9, -9, 0.5, 26]} />
      </directionalLight>
      {LAMPS.map(({ x, y, z, reach }) => (
        <pointLight
          key={x}
          position={[x, y, z]}
          color={look.lamp.color}
          intensity={look.lamp.intensity * (reach / 2.4)}
          distance={reach * 2.6}
        />
      ))}

      <mesh geometry={set.plane} material={set.floor} receiveShadow />
      <mesh geometry={set.plane} material={set.overlay} position-y={0.003} renderOrder={-1} />
      <mesh geometry={set.furniture.solid} material={set.material} castShadow receiveShadow />
      <mesh ref={bookcase} geometry={set.furniture.bookcase} material={set.material} castShadow receiveShadow />
      <mesh geometry={set.furniture.glass} material={set.glass} renderOrder={2} />
      <mesh geometry={set.shell.ceiling} material={set.material} />
      <mesh
        ref={door}
        geometry={set.shell.door}
        material={set.material}
        position={[west - 0.1, 0, DOOR.z + DOOR.width / 2 - 0.05]}
        castShadow
      />
      <group ref={walls}>
        {SIDES.map((side) => (
          <group key={side}>
            <mesh
              geometry={set.shell.walls[side]}
              material={set.material}
              castShadow={side === 'north' || side === 'west'}
              receiveShadow
            />
            <mesh geometry={set.shell.views[side]} material={set.outside} />
          </group>
        ))}
      </group>
      {set.halos && <mesh geometry={set.halos} material={set.halo} renderOrder={1} />}
    </>
  );
}
