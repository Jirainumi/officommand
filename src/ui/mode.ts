import { useOffice } from '../client';
import type { Mode } from '../client/store';

export const modeOfAddress = (): Mode =>
  new URLSearchParams(location.search).has('demo') ? 'demo' : 'live';

/** Reloading the page, or opening its address again, keeps the choice. */
export function switchMode(mode: Mode) {
  useOffice.getState().connect(mode);
  history.replaceState(null, '', mode === 'demo' ? '?demo' : location.pathname);
}
