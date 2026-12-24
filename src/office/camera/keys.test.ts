import { describe, expect, it } from 'vitest';
import { insideAction, outsideAction } from './keys';

const press = (key: string, more: Partial<Parameters<typeof outsideAction>[0]> = {}) => ({
  key,
  code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...more,
});

describe('the shortcuts', () => {
  it('move the camera outside', () => {
    const keys = ['f', 'r', '+', '-', 'q', 'e', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    expect(keys.map((key) => outsideAction(press(key)))).toEqual([
      'enter',
      'home',
      'closer',
      'farther',
      'turnLeft',
      'turnRight',
      'left',
      'right',
      'up',
      'down',
    ]);
  });

  it('mean something else inside', () => {
    const keys = ['f', 'Escape', 'v', 'e', 'w', 'a', 's', 'd', 'Shift', 'ArrowLeft', 'ArrowUp'];
    expect(keys.map((key) => insideAction(press(key)))).toEqual([
      'leave',
      'leave',
      'eyes',
      'talk',
      'ahead',
      'left',
      'back',
      'right',
      'run',
      'lookLeft',
      'lookUp',
    ]);
    expect(insideAction(press('r'))).toBeNull();
  });

  it('leave Escape and Shift+F to the interface, and the rest to the browser', () => {
    expect(outsideAction(press('Escape'))).toBeNull();
    for (const find of [outsideAction, insideAction]) {
      expect(find(press('F', { shiftKey: true }))).toBeNull();
      expect(find(press('F'))).not.toBeNull();
      for (const more of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
        expect(find(press('e', more))).toBeNull();
      }
    }
  });

  it('run with Shift held down', () => {
    expect(insideAction(press('W', { shiftKey: true }))).toBe('ahead');
  });

  it('follow what is printed on the key, whatever the keyboard', () => {
    // A Turkish Q keyboard has plus on Shift+4 and minus where others have the equals sign.
    expect(outsideAction(press('+', { code: 'Digit4', shiftKey: true }))).toBe('closer');
    expect(outsideAction(press('-', { code: 'Equal' }))).toBe('farther');
    expect(outsideAction(press('=', { code: 'Equal' }))).toBe('closer');
    expect(outsideAction(press('+', { code: 'NumpadAdd' }))).toBe('closer');
    // On a Turkish F keyboard the dotless i sits in the place of R.
    expect(outsideAction(press('ı', { code: 'KeyR' }))).toBeNull();
    // A Russian one has no Latin letters at all.
    expect(outsideAction(press('а', { code: 'KeyF' }))).toBe('enter');
  });
});
