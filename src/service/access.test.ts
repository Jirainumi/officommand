import { expect, it } from 'vitest';
import { isSame, oneTimeCodes } from './access';

it('a code works once', () => {
  const codes = oneTimeCodes(3, 1_000);
  const [first, second] = [codes.issue(0), codes.issue(0)];
  expect(first).toMatch(/^[\w-]{22}$/);
  expect(second).not.toBe(first);
  expect([codes.use('', 1), codes.use(`${first}x`, 1)]).toEqual([false, false]);
  expect([codes.use(second, 1), codes.use(second, 1), codes.use(first, 1)]).toEqual([true, false, true]);
});

it('a code works only for a while', () => {
  const codes = oneTimeCodes(3, 1_000);
  const [first, second] = [codes.issue(0), codes.issue(500)];
  expect([codes.use(first, 1_000), codes.use(second, 1_499)]).toEqual([false, true]);
});

it('the oldest code makes room when there are too many', () => {
  const codes = oneTimeCodes(3, 1_000);
  const all = [0, 1, 2, 3].map((now) => codes.issue(now));
  expect(all.map((code) => codes.use(code, 4))).toEqual([false, true, true, true]);
});

it('secrets of different length can be compared', () => {
  expect([isSame('a', 'a'), isSame('a', 'ab'), isSame('', 'a')]).toEqual([true, false, false]);
});
