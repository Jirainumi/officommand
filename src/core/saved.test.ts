import { describe, expect, it } from 'vitest';
import type { Status } from './agent';
import { OfficeEngine, TIMING } from './engine';
import type { EventName, HookEvent } from './event';
import { MAX_SAVED_LENGTH, parseOffice, serializeOffice, type SavedOffice } from './saved';

const T0 = 1_800_000_000_000;
const SEC = 1_000;
const MIN = 60 * SEC;
const SHORT = 20;
const LONG = TIMING.shortPause / SEC + 1;

type Details = Omit<Partial<HookEvent>, 'event' | 'at'>;
const ev = (seconds: number, event: EventName, details: Details = {}): HookEvent => ({
  event,
  at: T0 + seconds * SEC,
  session: 's1',
  ...details,
});
const play = (...events: HookEvent[]) => {
  const engine = new OfficeEngine();
  for (const e of events) engine.receive(e, e.at);
  return engine;
};

/** Stops an office at one second and opens it again at another, through the text of the file. */
function reopen(engine: OfficeEngine, stop: number, begin: number, fileNames = true): OfficeEngine {
  const office = parseOffice(serializeOffice(engine.save(T0 + stop * SEC)), T0 + begin * SEC, fileNames);
  const next = new OfficeEngine();
  next.restore(office!, T0 + begin * SEC);
  return next;
}
const statusAt = (engine: OfficeEngine, seconds: number, id = 's1') =>
  engine.snapshot(T0 + seconds * SEC).agents.find((agent) => agent.id === id)?.status;

const start = ev(0, 'SessionStart', { project: 'shop', title: 'Basket' });
const ask = ev(10, 'UserPromptSubmit');
const edit = ev(11, 'PreToolUse', { tool: 'Edit', file: 'cart.ts' });
const bash = { tool: 'Bash', command: 'test' } as const;
const team = [
  start,
  ask,
  ev(12, 'PreToolUse', { tool: 'Agent', spawn: { type: 'Explore', task: 'Find the prices' } }),
  ev(12.2, 'SubagentStart', { agent: 'a1', agentType: 'Explore' }),
  ev(14, 'PreToolUse', { agent: 'a1', tool: 'Grep' }),
];

/** Every status, with the second at which the service stops. */
const cases: [Status, string, HookEvent[], number][] = [
  ['idle', 'after opening', [start], 5],
  ['working', 'with a file', [start, ask, edit], 15],
  ['working', 'blocked on a subagent', team, 15],
  ['working', 'with a subagent in the background', [...team, ev(15, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1' } }), ev(16, 'Stop')], 17],
  ['working', 'with a test in the background', [start, ask, ev(14, 'Stop', { background: 'test' })], 15],
  ['working', 'with some command in the background', [start, ask, ev(14, 'Stop', { background: 'other' })], 15],
  ['waiting', 'for a permission', [start, ask, ev(12, 'PreToolUse', bash), ev(13, 'PermissionRequest', bash)], 15],
  ['waiting', 'for an answer', [start, ask, ev(12, 'PreToolUse', { tool: 'AskUserQuestion' })], 15],
  ['waiting', 'for a look at the plan', [start, ask, ev(12, 'PreToolUse', { tool: 'ExitPlanMode' })], 15],
  ['waiting', 'for a form', [start, ask, ev(12, 'Elicitation')], 15],
  ['waiting', 'after a turn that ended with a question', [start, ask, ev(14, 'Stop', { asks: true })], 15],
  ['done', 'just now', [start, ask, ev(14, 'Stop')], 15],
  ['error', 'with its kind', [start, ask, ev(14, 'StopFailure', { error: 'rate_limit' })], 15],
  ['offline', 'just now', [start, ask, ev(14, 'SessionEnd')], 15],
  ['unknown', 'after silence', [start, ask], 10 + TIMING.silent / SEC],
];

describe('after a short pause', () => {
  it.each(cases)('%s %s: nobody can tell the difference, now or later', (status, _, events, stop) => {
    const original = play(...events);
    expect(statusAt(original, stop)).toBe(status);
    const reopened = reopen(original, stop, stop + SHORT);
    for (const later of [0, 5, 12, 30, 5 * 60, 13 * 60, 31 * 60, 3 * 3600, 4 * 3600]) {
      const at = T0 + (stop + SHORT + later) * SEC;
      expect(reopened.snapshot(at)).toEqual(original.snapshot(at));
    }
  });

  it('new events have the same effect as without the pause', () => {
    const original = play(...team);
    const reopened = reopen(original, 15, 15 + SHORT);
    const next = [
      ev(40, 'PostToolUse', { agent: 'a1', tool: 'Grep' }),
      ev(41, 'PreToolUse', { agent: 'a1', ...bash }),
      ev(42, 'PermissionRequest', { agent: 'a1', ...bash }),
      ev(50, 'PostToolUse', { agent: 'a1', ...bash }),
      ev(51, 'SubagentStop', { agent: 'a1' }),
      ev(51.2, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1', task: 'Find the prices' } }),
      ev(51.4, 'PostToolBatch'),
      ev(55, 'Stop'),
      ev(60, 'SessionEnd'),
    ];
    for (const e of next) {
      original.receive(e, e.at);
      reopened.receive(e, e.at);
      expect(reopened.snapshot(e.at + 100)).toEqual(original.snapshot(e.at + 100));
    }
  });

  it('a subagent launched before the pause still finds its task', () => {
    const reopened = reopen(play(...team.slice(0, 3)), 12.1, 14);
    reopened.receive(ev(14, 'SubagentStart', { agent: 'a1', agentType: 'Explore' }), T0 + 14 * SEC);
    const { agents } = reopened.snapshot(T0 + 15 * SEC);
    expect(agents[1]).toMatchObject({ parentId: 's1', task: 'Find the prices', type: 'Explore' });
    expect(agents[0]).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
  });

  it('an approved tool ends the wait although its name was not kept', () => {
    const tool = { tool: 'mcp__acme__pay' };
    const waiting = play(start, ask, ev(12, 'PreToolUse', tool), ev(13, 'PermissionRequest', tool));
    const reopened = reopen(waiting, 15, 20);
    expect(statusAt(reopened, 20)).toBe('waiting');
    reopened.receive(ev(21, 'PostToolUse', tool), T0 + 21 * SEC);
    expect(statusAt(reopened, 22)).toBe('working');
  });

  it('a card put up before the pause still counts when the turn ends after it', () => {
    const card = ev(12, 'PostToolUse', { tool: 'mcp__app__card', asks: true });
    const reopened = reopen(play(start, ask, card), 13, 20);
    expect(statusAt(reopened, 20)).toBe('working');
    reopened.receive(ev(22, 'Stop'), T0 + 22 * SEC);
    expect(statusAt(reopened, 23)).toBe('waiting');
  });

  it('repeated and older events change nothing', () => {
    const events = [start, ask, edit, ev(14, 'Stop')];
    const reopened = reopen(play(...events), 15, 20);
    const before = reopened.snapshot(T0 + 20 * SEC);
    for (const e of events) reopened.receive(e, T0 + 20 * SEC);
    expect(reopened.snapshot(T0 + 20 * SEC)).toEqual(before);
  });
});

describe('after a long pause', () => {
  it.each(cases)('%s %s: says so when it cannot know', (status, _, events, stop) => {
    const original = play(...events);
    const reopened = reopen(original, stop, stop + LONG);
    if (status === 'working' || status === 'waiting') {
      expect(statusAt(reopened, stop + LONG)).toBe('unknown');
    } else {
      const at = T0 + (stop + LONG) * SEC;
      expect(reopened.snapshot(at)).toEqual(original.snapshot(at));
    }
  });

  it.each(cases.filter(([status]) => status === 'working' || status === 'waiting'))(
    '%s %s: the next event puts it right',
    (_, __, events, stop) => {
      const now = stop + LONG;
      for (const [event, status] of [
        ['PreToolUse', 'working'],
        ['Stop', 'done'],
        ['UserPromptSubmit', 'working'],
        ['SessionEnd', 'offline'],
        ['Notification:permission_prompt', 'waiting'],
      ] as const) {
        const reopened = reopen(play(...events), stop, now);
        reopened.receive(ev(now + 1, event, event === 'PreToolUse' ? { tool: 'Read' } : {}), T0 + (now + 1) * SEC);
        expect([event, statusAt(reopened, now + 2)]).toEqual([event, status]);
      }
    },
  );

  it('stays in doubt over a second, short pause', () => {
    const once = reopen(play(start, ask), 12, 12 + LONG);
    const twice = reopen(once, 13 + LONG, 14 + LONG);
    expect(statusAt(twice, 14 + LONG)).toBe('unknown');
  });

  it('a subagent at work shows that its main agent works too, but not that a question was answered', () => {
    const news = ev(16 + LONG, 'PreToolUse', { agent: 'a1', tool: 'Read' });
    const working = reopen(play(...team), 15, 15 + LONG);
    expect(statusAt(working, 15 + LONG, 's1/a1')).toBe('unknown');
    working.receive(news, news.at);
    expect(statusAt(working, 17 + LONG)).toBe('working');
    expect(statusAt(working, 17 + LONG, 's1/a1')).toBe('working');

    const questions = [
      [ev(14.5, 'PreToolUse', { tool: 'AskUserQuestion' })],
      [ev(14.2, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1' } }), ev(14.5, 'Stop', { asks: true })],
    ];
    for (const question of questions) {
      const asking = reopen(play(...team, ...question), 15, 15 + LONG);
      asking.receive(news, news.at);
      expect(statusAt(asking, 17 + LONG)).toBe('unknown');
    }
  });

  it('work in the background is not believed in again because a subagent reports', () => {
    const background = ev(14.2, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1' } });
    const reopened = reopen(play(...team, background, ev(14.5, 'Stop', { background: 'test' })), 15, 15 + LONG);
    expect(statusAt(reopened, 15 + LONG)).toBe('unknown');
    for (const e of [ev(16 + LONG, 'PreToolUse', { agent: 'a1', tool: 'Read' }), ev(20 + LONG, 'SubagentStop', { agent: 'a1' })]) {
      reopened.receive(e, e.at);
      expect(statusAt(reopened, e.at / SEC - T0 / SEC)).toBe(e.event === 'SubagentStop' ? 'done' : 'working');
    }
  });

  it('a subagent whose result comes back right after the restart is over', () => {
    const result = ev(16 + LONG, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1', task: 'Find the prices', finished: true } });
    const reopened = reopen(play(...team), 15, 15 + LONG);
    expect(statusAt(reopened, 15 + LONG, 's1/a1')).toBe('unknown');
    reopened.receive(result, result.at);
    expect(statusAt(reopened, 17 + LONG, 's1/a1')).toBe('done');
    expect(statusAt(reopened, 17 + LONG)).toBe('working');
    expect(statusAt(reopened, 16 + LONG + TIMING.subagentLinger / SEC, 's1/a1')).toBeUndefined();
  });

  it('brings back nobody whose time was up, not even somebody who was waiting', () => {
    const request = ev(14.5, 'PermissionRequest', { agent: 'a1', ...bash });
    const office = play(...team, request);
    const halfAnHour = 15 + TIMING.subagentExpiry / SEC;
    expect(statusAt(reopen(office, 15, halfAnHour - 1), halfAnHour - 1, 's1/a1')).toBe('unknown');
    expect(statusAt(reopen(office, 15, halfAnHour), halfAnHour, 's1/a1')).toBeUndefined();
    const anHour = 14.5 + TIMING.expiry / SEC;
    expect(reopen(office, 15, anHour).snapshot(T0 + anHour * SEC)).toEqual({ agents: [], moves: [] });
  });

  it.each(cases.filter(([status]) => status !== 'offline'))(
    '%s %s: leaves as late as without the pause',
    (status, _, events, stop) => {
      const office = play(...events);
      const last = (events.at(-1)!.at - T0) / SEC;
      const limit = last + (status === 'waiting' ? 4 : 1) * 3_600;
      const soon = reopen(office, stop, stop + LONG);
      const late = reopen(office, stop, limit - 1);
      for (const engine of [soon, late]) {
        const before = statusAt(engine, limit - 1);
        expect(before).toBe(status === 'working' || status === 'waiting' ? 'unknown' : statusAt(office, limit - 1));
        expect(before).toBeDefined();
        expect(engine.snapshot(T0 + limit * SEC)).toEqual({ agents: [], moves: [] });
      }
      expect(reopen(office, stop, limit).snapshot(T0 + limit * SEC)).toEqual({ agents: [], moves: [] });
    },
  );
});

describe('names', () => {
  const crowd = Array.from({ length: 70 }, (_, i) => ev(i, 'SessionStart', { session: `session-${i}` }));
  const names = (engine: OfficeEngine, at: number) =>
    new Map(engine.snapshot(T0 + at * SEC).agents.map(({ id, persona }) => [id, persona]));

  it('stay with their agents, also those that depended on who came first', () => {
    const original = play(...crowd);
    expect(names(reopen(original, 80, 90), 90)).toEqual(names(original, 90));
  });

  it('stay reserved, also those of agents who left a moment ago', () => {
    const original = play(...crowd, ev(71, 'SessionEnd', { session: 'session-3' }));
    const reopened = reopen(original, 100, 110);
    for (const engine of [original, reopened]) {
      engine.receive(ev(111, 'SessionStart', { session: 'newcomer' }), T0 + 111 * SEC);
    }
    expect(names(reopened, 112)).toEqual(names(original, 112));
    expect(names(reopened, 112).has('session-3')).toBe(false);
  });
});

describe('the file', () => {
  const full = () =>
    play(...team, ev(15, 'PermissionRequest', bash), ev(16, 'PreToolUse', { agent: 'a1', tool: 'Read', file: 'cart.ts' }));

  it('contains exactly these fields', () => {
    const keys = new Set<string>();
    JSON.parse(serializeOffice(full().save(T0 + 17 * SEC)), (key, value: unknown) => {
      if (key && !/^\d+$/.test(key)) keys.add(key);
      return value;
    });
    expect([...keys].sort()).toEqual(
      [
        ...['format', 'savedAt', 'sessions'],
        ...['id', 'project', 'title', 'lastAt', 'agents', 'launches', 'moves'],
        ...['persona', 'gender', 'seed', 'name'],
        ...['phase', 'phaseAt', 'startedAt', 'turnAt', 'endedAt', 'doing', 'file', 'pending'],
        ...['error', 'type', 'task', 'foreground', 'unsure', 'asks', 'background'],
        ...['at', 'agent', 'kind'],
      ].sort(),
    );
  });

  it('loads as before when it was written before questions and background work were stored', () => {
    const now = T0 + 18 * SEC;
    const office = JSON.parse(serializeOffice(full().save(T0 + 17 * SEC)), (key, value: unknown) =>
      key === 'asks' || key === 'background' ? undefined : value,
    ) as SavedOffice;
    expect(JSON.stringify(office)).not.toMatch(/asks|background/);
    const engine = new OfficeEngine();
    engine.restore(parseOffice(JSON.stringify(office), now, true)!, now);
    expect(engine.snapshot(now)).toEqual(full().snapshot(now));
  });

  it('does not bring back file names after they were switched off', () => {
    const { agents, moves } = reopen(full(), 17, 18, false).snapshot(T0 + 18 * SEC);
    expect(agents.map(({ file }) => file)).toEqual([null, null]);
    expect(moves.every(({ file }) => file === null)).toBe(true);
    expect(reopen(full(), 17, 18).snapshot(T0 + 18 * SEC)).toEqual(full().snapshot(T0 + 18 * SEC));
  });

  it('leaves out made-up sessions', () => {
    const office = play(start, ev(1, 'SessionStart', { session: 'simulated-ab-a' })).save(T0 + 2 * SEC);
    expect(JSON.parse(serializeOffice(office)).sessions).toHaveLength(1);
  });

  it('stays small', () => {
    const busy = Array.from({ length: 10 }, (_, i) => `session-${i}`).flatMap((session, i) =>
      [undefined, 'a1', 'a2'].flatMap((agent) => [
        ev(i, agent ? 'SubagentStart' : 'UserPromptSubmit', { session, project: 'web-shop', title: 'Rework the basket', ...(agent && { agent, agentType: 'Explore' }) }),
        ...Array.from({ length: 12 }, (_, j) =>
          ev(i + j + 1, 'PreToolUse', { session, tool: j % 2 ? 'Read' : 'Edit', file: 'basket.ts', ...(agent && { agent }) }),
        ),
      ]),
    );
    const engine = play(...busy.sort((a, b) => a.at - b.at));
    expect(engine.snapshot(T0 + 30 * SEC).agents).toHaveLength(30);
    const { length } = serializeOffice(engine.save(T0 + 30 * SEC));
    expect(length).toBeGreaterThan(10_000);
    expect(length).toBeLessThan(50_000);
  });

  it('gives up the sessions not heard from for longest when it would become too large', () => {
    const [session] = play(start).save(T0 + SEC).sessions;
    const task = 'x'.repeat(200);
    const agents = Array.from({ length: 100 }, (_, i) => ({ ...session!.agents[0]!, id: i ? `a${i}` : '', task }));
    const sessions = Array.from({ length: 60 }, (_, i) => ({ ...session!, id: `s${i}`, agents }));
    const json = serializeOffice({ format: 1, savedAt: T0, sessions });
    expect(json.length).toBeLessThanOrEqual(MAX_SAVED_LENGTH);
    const kept = parseOffice(json, T0 + MIN, false)!.sessions;
    expect(kept.length).toBeGreaterThan(5);
    expect(kept[0]!.id).toBe('s0');
  });

  it('is refused as a whole when anything about it is wrong', () => {
    const json = serializeOffice(full().save(T0 + 17 * SEC));
    const now = T0 + 20 * SEC;
    const broken = (change: (office: SavedOffice) => unknown) => {
      const office = JSON.parse(json) as SavedOffice;
      change(office);
      return JSON.stringify(office);
    };
    expect(parseOffice(json, now, true)).not.toBeNull();
    for (const text of [
      '',
      'null',
      '[]',
      '{}',
      json.slice(0, -5),
      json + ' '.repeat(MAX_SAVED_LENGTH),
      broken((o) => Object.assign(o, { format: 2 })),
      broken((o) => Object.assign(o, { format: undefined })),
      broken((o) => Object.assign(o.sessions[0]!, { id: '../x' })),
      broken((o) => Object.assign(o.sessions[0]!, { title: 'x'.repeat(201) })),
      broken((o) => o.sessions[0]!.agents.shift()),
      broken((o) => Object.assign(o.sessions[0]!.agents[0]!, { phase: 'dancing' })),
      broken((o) => Object.assign(o.sessions[0]!.agents[0]!, { lastAt: '5' })),
      broken((o) => Object.assign(o.sessions[0]!.agents[0]!, { lastAt: -5 })),
      broken((o) => Object.assign(o.sessions[0]!.agents[0]!, { persona: null })),
      broken((o) => (o.sessions[0]!.moves = Array(1_001).fill(o.sessions[0]!.moves[0]))),
      broken((o) => (o.sessions = Array(1_001).fill(o.sessions[0]))),
    ]) {
      expect(parseOffice(text, now, true)).toBeNull();
    }
  });

  it('does not make new events look old when the clock was set back', () => {
    const json = serializeOffice(play(start, ask).save(T0 + 12 * SEC));
    const now = T0 - 60 * MIN;
    const engine = new OfficeEngine();
    engine.restore(parseOffice(json, now, false)!, now);
    engine.receive({ event: 'Stop', at: now + SEC, session: 's1' }, now + SEC);
    expect(engine.snapshot(now + 2 * SEC).agents[0]?.status).toBe('done');
  });
});
