// Vitest replaces imported style sheets with nothing, `?raw` included, so this test reads the file itself.
// eslint-disable-next-line no-restricted-imports
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { THEMES } from '../client/themes';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r', '');
const css = read('./tokens.css');
const landing = read('../landing/Landing.module.css');

function tokensOf(selector: string, from = css): Record<string, string> {
  const block = from.slice(from.indexOf(`${selector} {`)).split('}')[0]!;
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#\w{6});/g)].map((m) => [m[1], m[2]]));
}

function contrast(a: string, b: string): number {
  const luminance = (color: string) => {
    const [red, green, blue] = [1, 3, 5].map((at) => {
      const value = parseInt(color.slice(at, at + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const base = tokensOf(':root');

it.each(['landing page', ...THEMES])('keeps text and marks readable: %s', (name) => {
  const own = name === 'landing page' ? {} : tokensOf(`[data-theme='${name}']`);
  if (name !== 'landing page') expect(Object.keys(own)).not.toHaveLength(0);
  const tokens = { ...base, ...own };
  for (const text of ['ink', 'soft', 'alarm']) {
    for (const surface of ['ground', 'raised']) {
      const ratio = contrast(tokens[text]!, tokens[surface]!);
      expect(ratio, `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  for (const box of ['done', 'idle']) {
    for (const other of ['ground', 'raised', 'done-ink']) {
      const ratio = contrast(tokens[box]!, tokens[other]!);
      expect(ratio, `${box} against ${other}`).toBeGreaterThanOrEqual(3);
    }
  }
});

it.each(THEMES)('keeps the colors of the landing page readable: %s', (name) => {
  const tokens = {
    ...base,
    ...tokensOf(`[data-theme='${name}']`),
    ...tokensOf('.page', landing),
    ...tokensOf(`:global([data-theme='${name}']) .page`, landing),
  };
  for (const [text, surface] of [
    ['ink', 'ground'],
    ['soft', 'ground'],
    ['ink', 'raised'],
    ['soft', 'raised'],
    ['wall-ink', 'wall'],
    ['wall-soft', 'wall'],
  ] as const) {
    expect(contrast(tokens[text]!, tokens[surface]!), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  }
});

it('keeps notes readable', () => {
  expect(contrast(base['note-ink']!, base.note!)).toBeGreaterThanOrEqual(7);
  expect(contrast(base['note-soft']!, base.note!)).toBeGreaterThanOrEqual(4.5);
});
