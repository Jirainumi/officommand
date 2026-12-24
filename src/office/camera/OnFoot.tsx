import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { isInside, useOffice } from '../../client';
import type { World } from '../world';
import { captureMouse } from './capture';

/** Per pixel of the mouse. */
const TURN = 0.0023;
/** How far a head turns that is not one's own. */
const GLANCE = { heading: 0.7, pitch: 0.35 };

/** Being in the office oneself: walking, looking around, standing in front of somebody. */
export function OnFoot({ world, onFacing }: { world: World; onFacing: (agentId: string | null) => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  const inside = useOffice((state) => isInside(state.camera));
  const facing = useRef<string | null>(null);

  useEffect(() => captureMouse(canvas, useOffice), [canvas]);

  useEffect(() => {
    if (!inside) return;
    canvas.style.cursor = '';
    const move = (event: PointerEvent) => {
      const mine = document.pointerLockElement === canvas;
      const dragging = event.buttons > 0 && event.target === canvas;
      if (!mine && !dragging) return;
      const pace = mine ? TURN : -TURN * 1.6;
      look(world, event.movementX * pace, event.movementY * pace);
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, [inside, world, canvas]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const { camera } = useOffice.getState();
    const { walker, crowd } = world;
    let agentId: string | null = null;
    if (isInside(camera)) look(world, ...walker.nod(dt));
    if (camera.kind === 'walk') {
      walker.step(dt, crowd.people.values());
      const person = walker.facing(crowd.people.values());
      agentId = person && world.agents.has(person.id) ? person.id : null;
    }
    if (camera.kind !== 'eyes') {
      world.onFoot = camera.kind === 'walk';
      world.glance.heading = world.glance.pitch = 0;
    }
    world.reading = camera.kind === 'eyes' ? camera.agentId : agentId;
    if (agentId !== facing.current) onFacing((facing.current = agentId));
  }, -3);

  return null;
}

/** To the right and down. */
function look({ walker, glance }: World, dx: number, dy: number) {
  if (useOffice.getState().camera.kind === 'walk') return walker.look(dx, dy);
  glance.heading = Math.max(-GLANCE.heading, Math.min(GLANCE.heading, glance.heading - dx));
  glance.pitch = Math.max(-GLANCE.pitch, Math.min(GLANCE.pitch, glance.pitch - dy));
}
