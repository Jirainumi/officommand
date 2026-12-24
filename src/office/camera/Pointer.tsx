import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { isInside, useOffice } from '../../client';
import { agentAt, type World } from '../world';

/** Pixels until a click becomes a drag, and until two fingers that zoom also pan away from a followed agent. */
const DRAG = 6;
const SLIP = 40;

interface Spot {
  x: number;
  y: number;
}
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** Mouse and fingers on the office seen from above: select, turn, pan, zoom. */
export function Pointer({ world }: { world: World }) {
  const canvas = useThree((state) => state.gl.domElement);

  useEffect(() => {
    const { orbit } = world;
    const { aim, select } = useOffice.getState();
    const camera = () => useOffice.getState().camera;
    const spotOf = (event: MouseEvent): Spot => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    /** The spot in the office under a point of the picture. */
    const under = ({ x, y }: Spot) =>
      orbit.spotAt((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2);

    const down = new Map<number, Spot>();
    let start: Spot = { x: 0, y: 0 };
    let moved = false;
    const middle = (): Spot => {
      const all = [...down.values()];
      return {
        x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
        y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
      };
    };
    const spread = () => {
      const [a, b] = down.values();
      return a && b ? Math.max(20, apart(a, b)) : 1;
    };
    const takeOver = (pans: boolean) => {
      const { kind } = camera();
      if (kind === 'home' || kind === 'focus' || (kind === 'follow' && pans)) aim({ kind: 'free' });
    };

    const press = (event: PointerEvent) => {
      if (isInside(camera())) return;
      if (down.size === 0) moved = false;
      canvas.setPointerCapture(event.pointerId);
      down.set(event.pointerId, spotOf(event));
      start = middle();
      orbit.isHeld = true;
    };
    const move = (event: PointerEvent) => {
      if (isInside(camera())) return;
      if (!down.has(event.pointerId)) {
        if (event.pointerType === 'mouse') canvas.style.cursor = agentAt(world, spotOf(event)) ? 'pointer' : '';
        return;
      }
      const [before, width] = [middle(), spread()];
      const last = down.get(event.pointerId)!;
      down.set(event.pointerId, spotOf(event));
      const after = middle();
      if (!moved && down.size === 1 && apart(start, after) <= DRAG) {
        // Not lost: once it is a drag, it starts from where the finger went down.
        down.set(event.pointerId, last);
        return;
      }
      moved = true;
      if (down.size === 1 && !(event.buttons & 2)) {
        takeOver(false);
        const pace = 5 / canvas.clientHeight;
        return orbit.turn((before.x - after.x) * pace, (after.y - before.y) * pace * 0.8);
      }
      const holdsOn = down.size > 1 && camera().kind === 'follow' && apart(start, after) < SLIP;
      takeOver(!holdsOn);
      if (!holdsOn) orbit.drag(under(before), under(after));
      if (down.size > 1) orbit.zoom(spread() / width, under(after));
    };
    const release = (event: PointerEvent) => {
      down.delete(event.pointerId);
      if (down.size > 0) start = middle();
      orbit.isHeld = down.size > 0;
    };

    const wheel = (event: WheelEvent) => {
      if (isInside(camera())) return;
      event.preventDefault();
      takeOver(false);
      // Some browsers count lines. Two fingers on a touch pad arrive as small steps with Ctrl.
      const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.ctrlKey ? 5 : 1);
      const factor = Math.exp(-Math.max(-300, Math.min(300, pixels)) * 0.002);
      orbit.zoom(factor, camera().kind === 'follow' ? undefined : under(spotOf(event)));
    };
    // The first click may open a panel, and the picture moves away under the second one.
    let clicked: string | null = null;
    const click = (event: MouseEvent) => {
      if (event.detail > 1) return;
      clicked = null;
      if (moved || isInside(camera())) return;
      clicked = agentAt(world, spotOf(event));
      select(clicked);
    };
    const focus = () => {
      if (clicked && !isInside(camera())) aim({ kind: 'focus', agentId: clicked });
    };
    // The right button pans.
    const noMenu = (event: Event) => event.preventDefault();

    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('click', click);
    canvas.addEventListener('dblclick', focus);
    canvas.addEventListener('contextmenu', noMenu);
    return () => {
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', release);
      canvas.removeEventListener('pointercancel', release);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('click', click);
      canvas.removeEventListener('dblclick', focus);
      canvas.removeEventListener('contextmenu', noMenu);
    };
  }, [canvas, world]);

  return null;
}
