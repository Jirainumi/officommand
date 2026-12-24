import { useSyncExternalStore } from 'react';

function watch(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

export const useFullScreen = () =>
  useSyncExternalStore(watch, () => document.fullscreenElement !== null);

export function toggleFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else if (document.fullscreenEnabled) void document.documentElement.requestFullscreen();
}
