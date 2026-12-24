import { describe, expect, it } from 'vitest';
import { DOINGS, MILESTONES } from '../core/activity';
import { STATUSES } from '../core/agent';
import { ERROR_KINDS } from '../core/event';
import { THEMES } from '../client/themes';
import { defineTexts, translator } from '.';
import { commonTexts } from './texts';

type Texts = Record<string, string>;
const modules = import.meta.glob<Record<string, unknown>>('../**/texts.ts', { eager: true });
const isDictionary = (value: unknown): value is { en: Texts; tr: Texts } =>
  typeof value === 'object' && value !== null && 'en' in value && 'tr' in value;
const dictionaries = Object.entries(modules).flatMap(([file, exports]) =>
  Object.values(exports)
    .filter(isDictionary)
    .map((texts) => ({ file, texts })),
);

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

it('finds a dictionary in every texts.ts', () => {
  expect(new Set(dictionaries.map((d) => d.file)).size).toBe(Object.keys(modules).length);
  expect(dictionaries.length).toBeGreaterThanOrEqual(5);
});

describe.each(dictionaries)('$file', ({ texts: { en, tr } }) => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());
  });

  it('has no empty text', () => {
    const empty = [...Object.entries(en), ...Object.entries(tr)].filter(([, text]) => !text.trim());
    expect(empty).toEqual([]);
  });

  it('has the same placeholders in both languages', () => {
    for (const key of Object.keys(en)) {
      expect([key, placeholders(tr[key]!)]).toEqual([key, placeholders(en[key]!)]);
    }
  });
});

it('has a word for every status, doing, milestone, error and theme', () => {
  const needed = [
    ...STATUSES.map((s) => `status.${s}`),
    ...[...DOINGS, ...MILESTONES].map((d) => `does.${d}`),
    ...ERROR_KINDS.map((e) => `error.${e}`),
    ...THEMES.map((t) => `theme.${t}`),
  ];
  expect(Object.keys(commonTexts.en)).toEqual(expect.arrayContaining(needed));
});

it('fills in placeholders', () => {
  const texts = defineTexts({
    en: { hello: 'Hello {name}, {count} new', plain: 'Plain' },
    tr: { hello: '{count} yeni, merhaba {name}', plain: 'Düz' },
  });
  expect(translator(texts, 'en')('hello', { name: 'Ada', count: 2 })).toBe('Hello Ada, 2 new');
  expect(translator(texts, 'tr')('hello', { name: 'Ada', count: 0 })).toBe('0 yeni, merhaba Ada');
  expect(translator(texts, 'tr')('plain')).toBe('Düz');
  // @ts-expect-error a text with placeholders needs its values
  expect(() => translator(texts, 'en')('hello')).toThrow();
});
