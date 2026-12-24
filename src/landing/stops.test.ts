import { expect, it } from 'vitest';
import type { Agent, Status } from '../core/agent';
import { castOf, STOPS } from './stops';

const agent = (id: string, status: Status, parentId: string | null = null, since = 0) =>
  ({ id, status, parentId, since }) as Agent;
const ids = (agents: Agent[]) => agents.map(({ id }) => id);

const office = [
  agent('gone', 'offline'),
  agent('busy', 'working'),
  agent('boss', 'working'),
  agent('boss/1', 'working', 'boss'),
  agent('free-1', 'idle'),
  agent('free-2', 'idle'),
  agent('late', 'waiting', null, 20),
  agent('early', 'waiting', null, 10),
];

it('finds the right people for every stop', () => {
  expect(ids(castOf('waiting', office, []))).toEqual(['early']);
  expect(ids(castOf('team', office, []))).toEqual(['boss', 'boss/1']);
  expect(ids(castOf('free', office, []))).toEqual(['free-1', 'free-2']);
  expect(ids(castOf('screen', office, []))).toEqual(['busy']);
});

it('stays with somebody for as long as they fit', () => {
  expect(ids(castOf('waiting', office, ['late']))).toEqual(['late']);
  expect(ids(castOf('screen', office, ['free-1']))).toEqual(['busy']);
  expect(ids(castOf('ask', office, ['free-1']))).toEqual(['free-1']);
});

it('copes with an empty office and with one that has nobody for the stop', () => {
  for (const stop of STOPS) expect(castOf(stop, [], ['left'])).toEqual([]);
  expect(castOf('waiting', [agent('busy', 'working')], [])).toEqual([]);
  expect(ids(castOf('team', [agent('busy', 'working')], []))).toEqual(['busy']);
});
