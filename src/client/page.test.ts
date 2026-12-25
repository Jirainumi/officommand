import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LiveMessage, Updates } from '../core/protocol';
import { VERSION } from '../core/version';
import { howItEnded, loadPageOf } from './page';

const NEXT = '99.0.0';
let kept: Map<string, string>;
let loads: number;
beforeEach(() => {
  kept = new Map();
  loads = 0;
  vi.stubGlobal('location', { reload: () => loads++ });
  vi.stubGlobal('sessionStorage', {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  });
});
afterEach(() => vi.unstubAllGlobals());

const service = (more: Partial<Updates> = {}, version = VERSION): LiveMessage['service'] => ({
  version,
  chat: false,
  updates: { allowed: true, offer: null, changed: false, step: null, failure: null, ...more },
});
/** As if the page that is loaded now had been loaded for its version by one of another version. */
const replace = () => {
  loadPageOf(NEXT);
  kept.forEach((_, name) => kept.set(name, VERSION));
};

it('is loaded again for a service of another version, but only once for each', () => {
  loadPageOf(VERSION);
  expect(loads).toBe(0);
  // It comes back as it was, such as from the dev server.
  for (let i = 0; i < 5; i++) loadPageOf(NEXT);
  expect(loads).toBe(1);
  expect(howItEnded(service({}, NEXT))).toBeNull();
  expect(howItEnded(service())).toBeNull();
  loadPageOf('99.0.1');
  expect(loads).toBe(2);
});

it('says once that the new version is installed, when that is certain', () => {
  expect(howItEnded(service())).toBeNull();
  replace();
  // The new version answers, but may still have to give way.
  expect(howItEnded(service({ step: 'restarting' }))).toBeNull();
  expect([howItEnded(service()), howItEnded(service())]).toEqual(['installed', null]);
});

it('says that the new version did not start when it was loaded for the old one that is back', () => {
  replace();
  expect(howItEnded(service({ failure: 'notStarted' }))).toBe('notStarted');
  expect(howItEnded(service())).toBeNull();
});

it('says nothing on another computer', () => {
  replace();
  expect(howItEnded({ ...service(), updates: null })).toBeNull();
});

it('is never loaded again when it could not remember that', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  loadPageOf(NEXT);
  expect([loads, howItEnded(service())]).toEqual([0, null]);
});
