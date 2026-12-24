import { useFrame } from '@react-three/fiber';
import { Vector3, type PerspectiveCamera } from 'three';
import { useOffice, useReducedMotion } from '../../client';
import { arrange, type Tag } from '../plan/labels';
import type { World } from '../world';

const point = new Vector3();
/** On foot, only the names of those nearby. */
const EARSHOT = { walk: 7, eyes: 2.2 };
const EDGE = 8;

/** Puts the labels where the heads are, every frame, without React. */
export function Placement({ world }: { world: World }) {
  const still = useReducedMotion();
  useFrame(({ camera, size }, delta) => {
    const { camera: request, chat, selectedId } = useOffice.getState();
    const lens = camera as PerspectiveCamera;
    lens.updateMatrixWorld();
    const reach = request.kind === 'walk' || request.kind === 'eyes' ? EARSHOT[request.kind] : Infinity;
    const project = (x: number, y: number, z: number) => {
      point.set(x, y, z).project(lens);
      return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, depth: point.z };
    };

    const tags: Tag[] = [];
    let speaker: { x: number; y: number } | null = null;
    for (const [id, tag] of world.tags) {
      const person = world.crowd.people.get(id);
      const figure = world.figures.get(id);
      tag.body = null;
      if (person && figure && !(request.kind === 'eyes' && request.agentId === id)) {
        figure.head.getWorldPosition(point);
        const top = project(person.x, point.y + 0.47 * figure.scale, person.z);
        const feet = project(person.x, 0, person.z);
        const distance = camera.position.distanceTo(point.set(person.x, 1, person.z));
        const inPicture = top.depth < 1 && top.x > -40 && top.x < size.width + 40 && top.y > -20 && top.y < size.height + 60;
        if (inPicture && distance < reach) {
          tag.body = { x: top.x, top: top.y, bottom: feet.y, distance };
          const waiting = world.agents.get(id)?.status === 'waiting';
          const rank = waiting || id === selectedId || id === chat?.agentId ? 0 : 1;
          const half = tag.width / 2 + EDGE;
          tags.push({
            id,
            x: Math.min(size.width - half, Math.max(half, top.x)),
            y: Math.max(tag.height + EDGE, top.y),
            width: tag.width,
            height: tag.height,
            rank,
            wasSmall: tag.small,
          });
          if (id === chat?.agentId) speaker = { x: top.x, y: top.y };
        }
      }
      show(tag.element, tag.body !== null);
    }

    const spots = arrange(tags);
    const share = still ? 1 : 1 - Math.exp(-delta * 12);
    for (const { id, x, y } of tags) {
      const tag = world.tags.get(id)!;
      const { up, small } = spots.get(id)!;
      tag.up += (up - tag.up) * share;
      if (tag.small !== small) {
        tag.small = small;
        tag.element.dataset.small = String(small);
      }
      tag.element.style.transform = `translate(${x.toFixed(1)}px, ${(y - tag.up).toFixed(1)}px) translate(-50%, -100%)`;
      if (speaker && id === chat?.agentId) speaker.y = y - tag.up - tag.height;
    }

    const { bubble } = world;
    if (!bubble) return;
    show(bubble, speaker !== null);
    if (!speaker) return;
    const half = bubble.offsetWidth / 2 + EDGE;
    const x = Math.min(size.width - half, Math.max(half, speaker.x));
    const y = Math.max(bubble.offsetHeight + EDGE, speaker.y - 10);
    bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }, 0);
  return null;
}

function show(element: HTMLElement, visible: boolean) {
  const value = visible ? 'visible' : 'hidden';
  if (element.style.visibility !== value) element.style.visibility = value;
}
