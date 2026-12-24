import { describe, expect, it } from 'vitest';
import { arrange, type Tag } from './labels';
import { randomFrom } from './random';

const tag = (id: string, x: number, y: number, more: Partial<Tag> = {}): Tag => ({
  id,
  x,
  y,
  width: 70,
  height: 20,
  rank: 1,
  wasSmall: false,
  ...more,
});

describe('arrange', () => {
  it('leaves labels alone that do not touch', () => {
    const spots = arrange([tag('a', 0, 100), tag('b', 100, 100)]);
    expect([...spots.values()]).toEqual([
      { up: 0, small: false },
      { up: 0, small: false },
    ]);
  });

  it('never lets two names cover each other, even in a crowd', () => {
    const random = randomFrom(4);
    const tags = Array.from({ length: 60 }, (_, i) => tag(`t${i}`, random() * 400, random() * 300));
    const spots = arrange(tags);
    const shown = tags
      .filter(({ id }) => !spots.get(id)!.small)
      .map((t) => ({ x: t.x, y: t.y - spots.get(t.id)!.up }));
    expect(shown.length).toBeGreaterThan(15);
    shown.forEach((a, i) => {
      for (const b of shown.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 70 || Math.abs(a.y - b.y) >= 20).toBe(true);
      }
    });
  });

  it('gives those who wait for the user the first choice', () => {
    const spots = arrange([tag('a', 0, 100), tag('waiting', 5, 98, { rank: 0 })]);
    expect(spots.get('waiting')).toEqual({ up: 0, small: false });
    expect(spots.get('a')!.up).toBeGreaterThan(0);
  });
});
