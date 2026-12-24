import { expect, it } from 'vitest';
import type { Agent, Move } from '../core/agent';
import {
  groupByProject,
  matches,
  movesFor,
  nextWaiting,
  usableFilter,
  waitingAgents,
  waitKey,
} from './agents';

function agent(id: string, more: Partial<Agent> = {}): Agent {
  const [sessionId = id, sub] = id.split('/');
  return {
    id,
    sessionId,
    parentId: sub ? sessionId : null,
    persona: { gender: 'female', seed: 1, name: 1 },
    status: 'working',
    since: 0,
    doing: null,
    file: null,
    project: 'shop',
    title: null,
    task: null,
    type: null,
    error: null,
    startedAt: 0,
    ...more,
  };
}
const outline = (agents: Agent[]) =>
  groupByProject(agents).map(({ project, teams }) => [
    project,
    teams.map(({ main, subagents }) => [main.id, ...subagents.map((sub) => sub.id)]),
  ]);

it('puts subagents under their main agent and agents under their project', () => {
  const office = [
    agent('a'),
    agent('b', { project: 'docs' }),
    agent('a/1'),
    agent('c'),
    agent('d', { project: null }),
  ];
  expect(outline(office)).toEqual([
    ['shop', [['a', 'a/1'], ['c']]],
    ['docs', [['b']]],
    [null, [['d']]],
  ]);
});

it('moves whoever waits to the top, with their team and project', () => {
  const office = [
    agent('a'),
    agent('b', { project: 'docs' }),
    agent('c', { project: 'docs' }),
    agent('c/1', { project: 'docs' }),
    agent('c/2', { project: 'docs', status: 'waiting' }),
  ];
  expect(outline(office)).toEqual([
    ['docs', [['c', 'c/2', 'c/1'], ['b']]],
    ['shop', [['a']]],
  ]);
});

it('still lists a subagent whose main agent is missing', () => {
  expect(outline([agent('a/1')])).toEqual([['shop', [['a/1']]]]);
});

it('lists the longest wait first', () => {
  const office = [
    agent('a', { status: 'waiting', since: 30 }),
    agent('b', { since: 1 }),
    agent('c', { status: 'waiting', since: 10 }),
  ];
  expect(waitingAgents(office).map(({ id }) => id)).toEqual(['c', 'a']);
});

it('filters by project and by session, subagents included', () => {
  const office = [agent('a'), agent('a/1'), agent('b'), agent('c', { project: null })];
  const shown = (filter: Parameters<typeof matches>[0]) =>
    office.filter((a) => matches(filter, a)).map(({ id }) => id);
  expect(shown(null)).toHaveLength(4);
  expect(shown({ by: 'project', project: 'shop' })).toEqual(['a', 'a/1', 'b']);
  expect(shown({ by: 'project', project: null })).toEqual(['c']);
  expect(shown({ by: 'session', id: 'a' })).toEqual(['a', 'a/1']);
});

it('drops a filter that no longer matches anybody', () => {
  const filter = { by: 'session', id: 'gone' } as const;
  expect(usableFilter(filter, [agent('a')])).toBeNull();
  expect(usableFilter({ by: 'session', id: 'a' }, [agent('a')])).toEqual({ by: 'session', id: 'a' });
});

it('filters activity like agents, and keeps the lines of subagents that have left', () => {
  const office = [agent('a'), agent('b', { project: 'docs' })];
  const moves = ['a', 'a/gone', 'b'].map((agentId) => ({ agentId }) as Move);
  const shown = (filter: Parameters<typeof movesFor>[0]) =>
    movesFor(filter, office, moves).map(({ agentId }) => agentId);
  expect(shown(null)).toHaveLength(3);
  expect(shown({ by: 'project', project: 'shop' })).toEqual(['a', 'a/gone']);
  expect(shown({ by: 'session', id: 'b' })).toEqual(['b']);
});

it('goes from one waiting agent to the next and starts over', () => {
  const office = [
    agent('a', { status: 'waiting', since: 2 }),
    agent('b'),
    agent('c', { status: 'waiting', since: 1 }),
  ];
  expect(nextWaiting(office, null)?.id).toBe('c');
  expect(nextWaiting(office, 'b')?.id).toBe('c');
  expect(nextWaiting(office, 'c')?.id).toBe('a');
  expect(nextWaiting(office, 'a')?.id).toBe('c');
});

it('takes a second wait of the same agent for a new one', () => {
  expect(waitKey(agent('a', { since: 1 }))).not.toBe(waitKey(agent('a', { since: 2 })));
});
