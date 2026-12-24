import type { CameraMove } from '../../client';

export type Stride =
  | 'ahead'
  | 'back'
  | 'left'
  | 'right'
  | 'run'
  | 'lookLeft'
  | 'lookRight'
  | 'lookUp'
  | 'lookDown';
export type InsideAction = Stride | 'leave' | 'eyes' | 'talk';
export type OutsideAction = CameraMove | 'enter' | 'home';

type Key = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>;

const OUTSIDE: Record<string, OutsideAction | undefined> = {
  f: 'enter',
  r: 'home',
  '+': 'closer',
  '-': 'farther',
  q: 'turnLeft',
  e: 'turnRight',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};
const INSIDE: Record<string, InsideAction | undefined> = {
  f: 'leave',
  Escape: 'leave',
  v: 'eyes',
  e: 'talk',
  w: 'ahead',
  s: 'back',
  a: 'left',
  d: 'right',
  Shift: 'run',
  ArrowLeft: 'lookLeft',
  ArrowRight: 'lookRight',
  ArrowUp: 'lookUp',
  ArrowDown: 'lookDown',
};

/** The letter as printed on the key; where the keyboard writes no Latin letters, the one at its place. */
function nameOf({ key, code }: Key): string {
  if (/^\p{Script=Latin}$/u.test(key)) return key.toLowerCase();
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  // Plus without Shift, where both share a key.
  return code === 'Equal' && key === '=' ? '+' : key;
}

function find<Action>(actions: Record<string, Action | undefined>, key: Key): Action | null {
  if (key.ctrlKey || key.altKey || key.metaKey) return null;
  const name = nameOf(key);
  // Shift+F is the full screen, which belongs to the interface.
  if (name === 'f' && key.shiftKey) return null;
  return actions[name] ?? null;
}
export const outsideAction = (key: Key) => find(OUTSIDE, key);
export const insideAction = (key: Key) => find(INSIDE, key);

export const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('textarea, select, input:not([type=radio], [type=checkbox]), [contenteditable]') !== null;
