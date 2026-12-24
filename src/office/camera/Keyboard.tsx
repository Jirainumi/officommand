import { useEffect } from 'react';
import { isInside, useOffice } from '../../client';
import type { World } from '../world';
import { insideAction, isTyping, outsideAction } from './keys';
import { changeEyes, talk } from './visit';

/** Every shortcut of the office, on the whole page. Shift+F, and Escape outside, belong to the interface. */
export function Keyboard({ world, area }: { world: World; area: React.RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const { orbit, walker } = world;
    const forget = () => {
      orbit.held.clear();
      walker.held.clear();
    };
    /** Lists and panels need the arrow keys themselves. The camera buttons are neighbours of this view. */
    const isOurs = (target: EventTarget | null) =>
      target === document.body || (target instanceof Node && !!area.current?.parentElement?.contains(target));

    const press = (event: KeyboardEvent) => {
      // While Cmd is down, a Mac never says that another key went up.
      if (event.key === 'Meta') forget();
      if (event.isComposing || isTyping(event.target)) return;
      if (event.key.startsWith('Arrow') && !isOurs(event.target)) return;
      // It closes the settings first.
      if (event.key === 'Escape' && document.querySelector(':popover-open')) return;

      const { camera, aim, nudge, leave } = useOffice.getState();
      if (isInside(camera)) {
        const action = insideAction(event);
        if (!action) return;
        event.preventDefault();
        if (event.repeat) return;
        if (action !== 'leave' && action !== 'eyes' && action !== 'talk') {
          walker.held.set(event.code, action);
          return;
        }
        forget();
        if (action === 'leave') leave();
        else if (action === 'eyes') changeEyes(world);
        else talk(world);
        return;
      }
      const action = outsideAction(event);
      if (!action) return;
      event.preventDefault();
      if (event.repeat) return;
      if (action === 'enter' || action === 'home') {
        forget();
        return aim({ kind: action === 'enter' ? 'walk' : 'home' });
      }
      orbit.held.set(event.code, { move: action, seconds: 0 });
      nudge(action);
    };
    const release = ({ code }: KeyboardEvent) => {
      orbit.held.delete(code);
      walker.held.delete(code);
    };

    addEventListener('keydown', press, true);
    addEventListener('keyup', release, true);
    addEventListener('blur', forget);
    return () => {
      removeEventListener('keydown', press, true);
      removeEventListener('keyup', release, true);
      removeEventListener('blur', forget);
    };
  }, [world, area]);

  return null;
}
