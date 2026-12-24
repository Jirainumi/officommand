import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Status } from '../../core/agent';
import { OfficeEngine } from '../../core/engine';
import { hookEventSchema } from '../../core/event';
import type { Language } from '../../core/language';
import { liveMessageSchema, type LiveMessage } from '../../core/protocol';
import { Refusal } from '../source';
import { CYCLE_MS, demoEvents } from './script';
import { createDemoSource } from './source';

const BEGIN = 1_800_000_000_000;

describe('the demo script', () => {
  const engine = new OfficeEngine();
  const seconds: { at: number; agents: ReturnType<OfficeEngine['snapshot']>['agents'] }[] = [];
  let played = -Infinity;
  for (let time = 0; time <= 3 * CYCLE_MS; time += 1_000) {
    for (const event of demoEvents(BEGIN, played, time)) engine.receive(event, BEGIN + time);
    played = time;
    seconds.push({ at: time / 1_000, agents: engine.snapshot(BEGIN + time).agents });
  }
  const during = (from: number, to: number) => seconds.filter((s) => s.at >= from && s.at < to);
  const statuses = (from: number, to: number) =>
    new Set(during(from, to).flatMap((s) => s.agents.map((a) => a.status)));

  it('only uses events a real hook could send', () => {
    for (const event of demoEvents(BEGIN, -Infinity, CYCLE_MS)) {
      expect(hookEventSchema.safeParse(event).error).toBeUndefined();
    }
  });

  it('shows every state within the first fifteen seconds, and again in later cycles', () => {
    const all = new Set<Status>([
      'idle',
      'working',
      'waiting',
      'done',
      'error',
      'offline',
      'unknown',
    ]);
    expect(statuses(0, 15)).toEqual(all);
    expect(statuses(CYCLE_MS / 1_000, (2 * CYCLE_MS) / 1_000)).toEqual(all);
  });

  it('has two idle main agents at the same time long enough for a game', () => {
    for (const { agents } of [...during(0, 120), ...during(185, 300)]) {
      const idle = agents.filter((a) => a.status === 'idle' && !a.parentId).map((a) => a.id);
      expect(idle).toEqual(expect.arrayContaining(['demo-dark-mode', 'demo-startup']));
    }
  });

  it('hardly ever leaves the question open who is waiting', () => {
    const quiet = seconds.filter(({ agents }) => !agents.some((a) => a.status === 'waiting'));
    expect(quiet.length / seconds.length).toBeLessThan(0.05);
  });

  it('shows subagents with tasks under a parent that waits for them', () => {
    const { agents } = seconds[12]!;
    const team = agents.filter((a) => a.parentId === 'demo-checkout');
    expect(team.map((a) => a.task).sort()).toEqual(['task.discountTests', 'task.prices']);
    expect(agents.find((a) => a.id === 'demo-checkout')).toMatchObject({ doing: 'awaitingAgents' });
  });

  it('has a manageable number of agents of both genders', () => {
    for (const { agents } of seconds) {
      expect(agents.length).toBeGreaterThanOrEqual(5);
      expect(agents.length).toBeLessThanOrEqual(12);
      expect(new Set(agents.map((a) => a.persona.gender)).size).toBe(2);
    }
  });
});

describe('the demo source', () => {
  let language: Language = 'en';
  let latest: LiveMessage | undefined;
  const source = createDemoSource(() => language);
  let close = () => {};

  beforeEach(() => {
    vi.useFakeTimers({ now: BEGIN });
    language = 'en';
    close = source.open({ link: () => {}, office: (message) => (latest = message) });
  });
  afterEach(() => {
    close();
    vi.useRealTimers();
  });

  const title = () => latest?.agents.find((a) => a.id === 'demo-checkout')?.title;

  it('delivers at once, in the format of the service', () => {
    expect(liveMessageSchema.safeParse(latest).error).toBeUndefined();
    expect(latest?.agents.length).toBeGreaterThan(4);
  });

  it('follows the language while it runs', () => {
    expect(title()).toBe('A calmer checkout page');
    language = 'tr';
    vi.advanceTimersByTime(500);
    expect(title()).toBe('Daha sade bir ödeme sayfası');
  });

  it('answers in the language of the question and says that the answer is prepared', async () => {
    let answer = '';
    const request = { agentId: 'demo-checkout', question: 'What now?', language: 'tr' } as const;
    const done = source.ask(request, (text) => (answer += text), new AbortController().signal);
    await vi.runOnlyPendingTimersAsync();
    expect(answer).not.toBe('');
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(answer).toContain('demo');
  });

  it('refuses for somebody who is not there', async () => {
    const request = { agentId: 'nobody', question: 'Hello?', language: 'en' } as const;
    await expect(
      source.ask(request, () => {}, new AbortController().signal),
    ).rejects.toMatchObject(new Refusal('notInOffice'));
  });
});
