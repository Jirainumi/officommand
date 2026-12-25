import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createOfficeStore } from '../../client/store';
import { captureMouse } from './capture';

/** What a browser does with the mouse, as far as the office can tell. */
function browser() {
  let holder: unknown = null;
  let grants: (() => void)[] = [];
  const page = Object.assign(new EventTarget(), {
    isFocused: true,
    hasFocus: () => page.isFocused,
    exitPointerLock: () => hold(null),
  });
  const hold = (element: unknown) => {
    holder = element;
    page.dispatchEvent(new Event('pointerlockchange'));
  };
  Object.defineProperty(page, 'pointerLockElement', { get: () => holder });
  const canvas = Object.assign(new EventTarget(), {
    requestPointerLock: () => new Promise<void>((resolve) => grants.push(() => (hold(canvas), resolve()))),
  });
  const grant = () => {
    grants.forEach((each) => each());
    grants = [];
  };
  return { page, canvas: canvas as unknown as HTMLElement, grant, escape: () => hold(null), isHeld: () => holder !== null };
}

const source = { open: () => () => {}, ask: async () => {}, openConversation: async () => {}, allowUpdates: async () => {}, update: async () => {} };
let chrome: ReturnType<typeof browser>;
let office: ReturnType<typeof createOfficeStore>;
let stop: () => void;
const enter = () => {
  office.getState().aim({ kind: 'walk' });
  chrome.grant();
};

beforeEach(() => {
  chrome = browser();
  const events = new EventTarget();
  vi.stubGlobal('document', chrome.page);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent'] as const) {
    vi.stubGlobal(name, events[name].bind(events));
  }
  office = createOfficeStore({
    sources: { live: source, demo: source },
    storage: () => ({ getItem: () => null, setItem: () => {} }) as unknown as Storage,
    browserLanguage: 'en',
  });
  stop = captureMouse(chrome.canvas, office);
});
afterEach(() => vi.unstubAllGlobals());

it('holds the mouse inside, also while looking through the eyes of somebody', () => {
  enter();
  expect(chrome.isHeld()).toBe(true);
  office.getState().aim({ kind: 'eyes', agentId: 'a' });
  expect(chrome.isHeld()).toBe(true);
});

it.each<[string, () => void]>([
  ['leaves', () => office.getState().leave()],
  ['talks to somebody', () => office.getState().openChat('a')],
  ['loses the connection', () => office.setState({ link: 'lost' })],
  ['needs a new key', () => office.setState({ link: 'locked' })],
  ['turns to another window', () => dispatchEvent(new Event('blur'))],
  ['closes or reloads the page', () => dispatchEvent(new Event('pagehide'))],
  ['sees the office go away', () => stop()],
])('gives the mouse back when the user %s', (_, act) => {
  enter();
  act();
  expect(chrome.isHeld()).toBe(false);
});

it.each<[string, () => void]>([
  ['left', () => office.getState().leave()],
  ['opened a chat', () => office.getState().openChat('a')],
  ['turned to another window', () => (chrome.page.isFocused = false)],
])('gives it back when it only arrives after the user %s', (_, act) => {
  office.getState().aim({ kind: 'walk' });
  act();
  chrome.grant();
  expect(chrome.isHeld()).toBe(false);
});

it('leaves the office when the browser takes the mouse away because of Escape', () => {
  enter();
  chrome.escape();
  expect(office.getState().camera.kind).toBe('home');
});

it('stays inside when the user talks or turns to another window', () => {
  enter();
  office.getState().openChat('a');
  expect(office.getState().camera.kind).toBe('walk');
  office.getState().closeChat();
  chrome.canvas.dispatchEvent(Object.assign(new Event('click'), { pointerType: 'mouse' }));
  chrome.grant();
  expect(chrome.isHeld()).toBe(true);
  chrome.page.isFocused = false;
  dispatchEvent(new Event('blur'));
  expect(office.getState().camera.kind).toBe('walk');
});
