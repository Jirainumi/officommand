import { useSyncExternalStore } from 'react';
import type { Dictionary, Translate } from '../i18n';
import { translator } from '../i18n';
import { createDemoSource } from './demo/source';
import { liveSource } from './live';
import { createOfficeStore } from './store';

export { CAMERA_MOVES, isInside, type CameraMove } from './store';

/** The one store of the page. Nothing runs until a page calls `connect`. */
export const useOffice = createOfficeStore({
  sources: {
    live: liveSource,
    demo: createDemoSource(() => useOffice.getState().settings.language),
  },
  storage: () => localStorage,
  browserLanguage: navigator.language,
});

export function useTexts<English extends Record<string, string>>(
  dictionary: Dictionary<English>,
): Translate<English> {
  return translator(
    dictionary,
    useOffice((state) => state.settings.language),
  );
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function watchReducedMotion(onChange: () => void) {
  reducedMotion.addEventListener('change', onChange);
  return () => reducedMotion.removeEventListener('change', onChange);
}

/** The user's choice, or the operating system's when they left it to the system. */
export function useReducedMotion(): boolean {
  const system = useSyncExternalStore(watchReducedMotion, () => reducedMotion.matches);
  const motion = useOffice((state) => state.settings.motion);
  return motion === 'system' ? system : motion === 'reduced';
}
