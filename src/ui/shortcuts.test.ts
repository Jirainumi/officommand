import { expect, it } from 'vitest';
import { pageShortcut } from './shortcuts';

const press = (key: string, more: Partial<Parameters<typeof pageShortcut>[0]> = {}) => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  repeat: false,
  isComposing: false,
  ...more,
});

it('switches full screen with Shift+F, with caps lock as well', () => {
  expect(pageShortcut(press('F', { shiftKey: true }), false)).toBe('fullScreen');
  expect(pageShortcut(press('f', { shiftKey: true }), false)).toBe('fullScreen');
});

it('leaves F and everything else to the office', () => {
  for (const key of ['f', 'F', 'r', 'q', 'e', '+', '-', 'ArrowLeft', 'Shift'])
    expect(pageShortcut(press(key), false)).toBeNull();
});

it('does not switch while somebody types, but Escape still closes', () => {
  expect(pageShortcut(press('F', { shiftKey: true }), true)).toBeNull();
  expect(pageShortcut(press('Escape'), true)).toBe('close');
});

it('ignores keys that belong to the browser, held keys and unfinished words', () => {
  for (const more of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }, { isComposing: true }]) {
    expect(pageShortcut(press('F', { shiftKey: true, ...more }), false)).toBeNull();
    expect(pageShortcut(press('Escape', more), false)).toBeNull();
  }
});
