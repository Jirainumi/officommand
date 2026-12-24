import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useOffice, useReducedMotion } from '../../client';
import type { Agent } from '../../core/agent';
import { STATUS_COLORS } from '../colors';
import { Figure, figureMaterial } from '../figure/figure';
import type { Situation } from '../figure/poses';
import { ballPosition, isWorkplace, sitting, type Person } from '../plan/crowd';
import { TENNIS_ENDS } from '../plan/layout';
import type { World } from '../world';

const MOST = 160;

/** Runs the office: moves everybody and draws them. */
export function People({ world }: { world: World }) {
  const agents = useOffice((state) => state.agents);
  const still = useReducedMotion();
  const group = useRef<Group>(null);
  const ball = useRef<Mesh>(null);
  const material = useMemo(figureMaterial, []);
  const marks = useMemo(floorMarks, []);
  const bats = useMemo(() => [createBat('#d8403f'), createBat('#2f6fd0')], []);

  useEffect(() => {
    world.agents = new Map(agents.map((agent) => [agent.id, agent]));
    world.crowd.sync(agents);
  }, [world, agents]);
  useEffect(
    () => () => {
      for (const figure of world.figures.values()) figure.dispose();
      world.figures.clear();
      material.dispose();
      marks.geometry.dispose();
      (marks.material as ShaderMaterial).dispose();
      marks.dispose();
      for (const bat of bats) {
        bat.geometry.dispose();
        (bat.material as MeshStandardMaterial).dispose();
      }
    },
    [world, material, marks, bats],
  );

  useFrame(({ camera }, delta) => {
    // After a pause everybody carries on where they were instead of leaping ahead.
    const dt = Math.min(delta, 0.05);
    world.clock += dt;
    const { crowd, figures } = world;
    const { chat, camera: request, selectedId } = useOffice.getState();
    const eyes = request.kind === 'eyes' ? request.agentId : null;
    const walking = request.kind === 'walk';
    crowd.update(dt, {
      viewer: eyes ? null : camera.position,
      talkingTo: chat?.agentId ?? null,
      walker: walking ? camera.position : null,
      still,
    });

    for (const [id, figure] of figures) {
      if (crowd.people.has(id)) continue;
      figure.dispose();
      figures.delete(id);
    }
    let count = 0;
    for (const person of crowd.people.values()) {
      const agent = world.agents.get(person.id);
      let figure = figures.get(person.id);
      if (!figure) {
        if (!agent) continue;
        figure = new Figure(agent.persona, material);
        figures.set(person.id, figure);
        group.current?.add(figure.mesh);
      }
      const talking = person.id === chat?.agentId && eyes !== person.id;
      figure.update(situationOf(person, agent, talking, crowd, still), world.clock, dt);
      figure.mesh.position.set(person.x, 0, person.z);
      figure.mesh.rotation.y = person.heading;
      figure.hideHead(eyes === person.id);
      mark(marks, count++, person, agent, person.id === selectedId, still ? 0 : world.clock);
    }
    marks.count = count;
    marks.instanceMatrix.needsUpdate = true;
    marks.instanceColor!.needsUpdate = true;

    const at = ballPosition(crowd.play);
    if (ball.current) {
      ball.current.visible = at !== null;
      if (at) ball.current.position.set(at.x, at.y, at.z);
    }
    TENNIS_ENDS.forEach((end, i) => {
      const player = [...crowd.people.values()].find((p) => p.at === end && p.goal === end);
      const hand = player && figures.get(player.id)?.hand;
      const bat = bats[i]!;
      if (hand && bat.parent !== hand) hand.add(bat);
      if (!hand) bat.removeFromParent();
    });
  });

  return (
    <>
      <group ref={group} />
      <primitive object={marks} />
      <mesh ref={ball} visible={false} castShadow>
        <sphereGeometry args={[0.028, 12, 8]} />
        <meshStandardMaterial color="#fff6e0" emissive="#ffdca0" emissiveIntensity={0.5} />
      </mesh>
    </>
  );
}

function situationOf(
  person: Person,
  agent: Agent | undefined,
  talking: boolean,
  crowd: World['crowd'],
  still: boolean,
): Omit<Situation, 'time' | 'stride'> {
  const { at, speed } = person;
  const kind = isWorkplace(person) && person.settled === 1 ? at!.kind : null;
  const side = TENNIS_ENDS.findIndex((end) => end === at);
  return {
    speed,
    sitting: sitting(person),
    seat: at?.seat ?? 0,
    status: agent?.status ?? 'offline',
    doing: agent?.doing ?? null,
    desk: kind === null ? null : kind === 'lounge' ? 'lap' : kind === 'stand' ? 'arms' : 'keyboard',
    talking,
    swing: crowd.play && side >= 0 ? crowd.play.players[side]!.swing : null,
    still,
  };
}

/** Under everybody a soft shadow; around those who wait or are selected also a ring. */
function floorMarks(): InstancedMesh {
  const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vAt;
      varying vec3 vColor;
      void main() {
        vAt = uv * 2.0 - 1.0;
        vColor = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vAt;
      varying vec3 vColor;
      void main() {
        float r = length(vAt);
        float lit = step(0.01, vColor.r + vColor.g + vColor.b);
        float shade = 0.42 * smoothstep(mix(1.0, 0.42, lit), 0.0, r);
        float ring = lit * (smoothstep(0.66, 0.72, r) * smoothstep(0.92, 0.84, r) + 0.28 * smoothstep(1.0, 0.3, r));
        gl_FragColor = vec4(vColor * ring, max(shade, ring));
        gl_FragColor.rgb /= max(gl_FragColor.a, 0.001);
        #include <colorspace_fragment>
      }`,
  });
  const marks = new InstancedMesh(geometry, material, MOST);
  marks.frustumCulled = false;
  marks.renderOrder = 1;
  marks.setColorAt(0, new Color());
  return marks;
}

const matrix = new Matrix4();
const paint = new Color();
function mark(marks: InstancedMesh, i: number, person: Person, agent: Agent | undefined, selected: boolean, clock: number) {
  if (i >= MOST) return;
  const calls = agent?.status === 'waiting';
  const size = calls ? 1.5 + 0.22 * Math.sin(clock * 4.4) : selected ? 1.3 : 0.72;
  marks.setMatrixAt(i, matrix.makeScale(size, 1, size).setPosition(person.x, 0.024, person.z));
  marks.setColorAt(i, paint.set(agent && (calls || selected) ? STATUS_COLORS[agent.status] : '#000000'));
}

function createBat(color: string): Mesh<ReturnType<typeof mergeGeometries>> {
  const paddle = new CylinderGeometry(0.078, 0.078, 0.014, 20).rotateZ(Math.PI / 2).translate(0, -0.17, 0.02);
  const grip = new CylinderGeometry(0.012, 0.014, 0.11, 8).translate(0, -0.05, 0.02);
  const geometry = mergeGeometries([paddle, grip]);
  paddle.dispose();
  grip.dispose();
  const bat = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.6 }));
  bat.castShadow = true;
  return bat;
}

