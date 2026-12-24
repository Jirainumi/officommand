type Press = Pick<
  KeyboardEvent,
  'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey' | 'repeat' | 'isComposing'
>;

/** The two keys that belong to the page. All others belong to the office. */
export function pageShortcut(press: Press, typing: boolean): 'fullScreen' | 'close' | null {
  if (press.ctrlKey || press.altKey || press.metaKey || press.repeat || press.isComposing) return null;
  // Escape is no text: it also leaves the field somebody writes in.
  if (press.key === 'Escape') return 'close';
  return press.key.toLowerCase() === 'f' && press.shiftKey && !typing ? 'fullScreen' : null;
}

/** What the settings list. The office handles these keys, except for the two above. */
export const SHORTCUTS = {
  outside: [
    [['F'], 'keys.walk'],
    [['Shift+F'], 'keys.fullScreen'],
    [['R'], 'keys.home'],
    [['+', '−'], 'keys.zoom'],
    [['Q', 'E'], 'keys.turn'],
    [['←', '↑', '↓', '→'], 'keys.pan'],
    [['Esc'], 'keys.close'],
  ],
  inside: [
    [['W', 'A', 'S', 'D'], 'keys.step'],
    [['Shift'], 'keys.run'],
    [['←', '↑', '↓', '→'], 'keys.look'],
    [['V'], 'keys.eyes'],
    [['E'], 'keys.talk'],
    [['F', 'Esc'], 'keys.leave'],
  ],
} as const;
