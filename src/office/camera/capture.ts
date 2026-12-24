import type { useOffice } from '../../client';
import { isAway } from '../../client/source';
import { isInside } from '../../client/store';

/**
 * Hides and holds the mouse while the user looks around in the office. It is theirs again as soon as they leave,
 * talk to somebody, lose the connection or turn to another window. Returns how to stop.
 */
export function captureMouse(canvas: HTMLElement, office: typeof useOffice): () => void {
  const isHeld = () => document.pointerLockElement === canvas;
  const mayHold = () => {
    const { camera, chat, link } = office.getState();
    return isInside(camera) && !chat && !isAway(link) && document.hasFocus();
  };
  const letGo = () => {
    if (isHeld()) document.exitPointerLock();
  };
  // Refused without a recent click or key, and on touch screens; dragging works there.
  const hold = () => {
    if (mayHold()) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
  };

  let wasHeld = false;
  const change = () => {
    // The browser keeps the Escape key for itself while it holds the mouse: this is how we hear of it.
    if (wasHeld && !isHeld() && mayHold()) office.getState().leave();
    wasHeld = isHeld();
    // It may also grant a request after the user has left.
    if (!mayHold()) letGo();
  };
  const click = (event: PointerEvent) => event.pointerType === 'mouse' && hold();
  const unsubscribe = office.subscribe(({ camera }, previous) => {
    if (!mayHold()) letGo();
    else if (!isInside(previous.camera) && isInside(camera) && matchMedia('(pointer: fine)').matches) hold();
  });
  document.addEventListener('pointerlockchange', change);
  canvas.addEventListener('click', click);
  addEventListener('blur', letGo);
  addEventListener('pagehide', letGo);
  return () => {
    unsubscribe();
    document.removeEventListener('pointerlockchange', change);
    canvas.removeEventListener('click', click);
    removeEventListener('blur', letGo);
    removeEventListener('pagehide', letGo);
    letGo();
  };
}
