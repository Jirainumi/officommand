import { expect, it } from 'vitest';
import { looksOf } from './wardrobe';

const seeds = Array.from({ length: 400 }, (_, i) => i * 7919);
const choices = (gender: 'female' | 'male', what: 'hair' | 'outfit') =>
  new Set<string>(seeds.map((seed) => looksOf({ gender, seed, name: 0 })[what]));

it('gives the same person the same looks', () => {
  const persona = { gender: 'female', seed: 77, name: 3 } as const;
  expect(looksOf(persona)).toEqual(looksOf({ ...persona, name: 9 }));
});

it('never gives women and men the same hair or clothes', () => {
  for (const what of ['hair', 'outfit'] as const) {
    const men = choices('male', what);
    expect([...choices('female', what)].filter((choice) => men.has(choice))).toEqual([]);
  }
});
