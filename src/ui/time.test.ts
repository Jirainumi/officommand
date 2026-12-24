import { expect, it } from 'vitest';
import { duration } from './time';

const minutes = (count: number) => duration(0, count * 60_000);

it('speaks in minutes and hours, never in seconds', () => {
  expect(minutes(0.9)).toEqual({ unit: 'now' });
  expect(minutes(1)).toEqual({ unit: 'minutes', minutes: 1 });
  expect(minutes(59.9)).toEqual({ unit: 'minutes', minutes: 59 });
  expect(minutes(60)).toEqual({ unit: 'hours', hours: 1 });
  expect(minutes(125)).toEqual({ unit: 'hoursMinutes', hours: 2, minutes: 5 });
});

it('does not go below zero when the clocks disagree', () => {
  expect(duration(5_000, 0)).toEqual({ unit: 'now' });
});
