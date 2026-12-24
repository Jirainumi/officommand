import { describe, expect, it } from 'vitest';
import { OfficeEngine, TIMING } from './engine';
import { hookEventSchema, type EventName, type HookEvent } from './event';

const T0 = 1_800_000_000_000;
const SEC = 1_000;
const MIN = 60 * SEC;

type Details = Omit<Partial<HookEvent>, 'event' | 'at'>;
/** An event `seconds` after the start of the test. */
const ev = (seconds: number, event: EventName, details: Details = {}): HookEvent => ({
  event,
  at: T0 + seconds * SEC,
  session: 's1',
  ...details,
});

/** Feeds each event at its own time and returns a way to look at the office at a given second. */
function play(events: HookEvent[], engine = new OfficeEngine()) {
  for (const e of events) engine.receive(e, e.at);
  const at = (seconds: number) => engine.snapshot(T0 + seconds * SEC);
  const agent = (seconds: number, id = 's1') => at(seconds).agents.find((a) => a.id === id);
  return { engine, at, agent };
}

const start = ev(0, 'SessionStart', { project: 'shop' });
const ask = ev(10, 'UserPromptSubmit');

describe('states of a main agent', () => {
  it('is idle after the session opens', () => {
    const { agent } = play([start]);
    expect(agent(1)).toMatchObject({ status: 'idle', doing: null, project: 'shop', since: T0 });
  });

  it('works while it has a request, and says what it does in plain terms', () => {
    const { agent } = play([start, ask]);
    expect(agent(11)).toMatchObject({ status: 'working', doing: 'thinking', since: ask.at });

    const writing = play([start, ask, ev(12, 'PreToolUse', { tool: 'Edit', file: 'cart.ts' })]);
    expect(writing.agent(13)).toMatchObject({ doing: 'writing', file: 'cart.ts', since: ask.at });

    const testing = play([start, ask, ev(12, 'PreToolUse', { tool: 'Bash', command: 'test' })]);
    expect(testing.agent(13)).toMatchObject({ doing: 'testing', file: null });

    const unheard = play([start, ask, ev(12, 'PreToolUse', { tool: 'mcp__maps__route' })]);
    expect(unheard.agent(13)).toMatchObject({ doing: 'usingTool' });
  });

  it('goes back to thinking when all tools of a step are through', () => {
    const { agent } = play([
      ask,
      ev(12, 'PreToolUse', { tool: 'Read' }),
      ev(13, 'PostToolUse', { tool: 'Read' }),
      ev(13.1, 'PostToolBatch'),
    ]);
    expect(agent(14)).toMatchObject({ status: 'working', doing: 'thinking' });
  });

  it('is done for a short while after finishing, then idle', () => {
    const { agent } = play([start, ask, ev(60, 'Stop')]);
    expect(agent(61)).toMatchObject({ status: 'done', since: T0 + 60 * SEC, doing: null });
    expect(agent(60 + TIMING.done / SEC)).toMatchObject({ status: 'idle' });
  });

  it('shows an error only for a real one, and keeps it until something new happens', () => {
    const failed = [start, ask, ev(20, 'StopFailure', { error: 'rate_limit' })];
    const { agent } = play(failed);
    expect(agent(21)).toMatchObject({ status: 'error', error: 'rate_limit' });
    expect(agent(3_000)).toMatchObject({ status: 'error' });

    const retried = play([...failed, ev(90, 'UserPromptSubmit')]);
    expect(retried.agent(91)).toMatchObject({ status: 'working', error: null });
  });

  it('does not call a failed tool an error', () => {
    const { agent, at } = play([
      ask,
      ev(12, 'PreToolUse', { tool: 'Bash', command: 'test' }),
      ev(20, 'PostToolUseFailure', { tool: 'Bash', command: 'test' }),
    ]);
    expect(agent(21)).toMatchObject({ status: 'working', error: null });
    expect(at(21).moves[0]).toMatchObject({ kind: 'stepFailed' });
  });

  it('becomes unknown, not an error, after a long silence, and recovers', () => {
    const { agent, engine } = play([ask, ev(12, 'PreToolUse', { tool: 'Bash' })]);
    const quiet = 12 + TIMING.silent / SEC;
    expect(agent(quiet - 1)).toMatchObject({ status: 'working' });
    expect(agent(quiet)).toMatchObject({ status: 'unknown', since: T0 + 12 * SEC });

    engine.receive(ev(quiet + 5, 'PostToolUse', { tool: 'Bash' }), T0 + (quiet + 5) * SEC);
    expect(agent(quiet + 6)).toMatchObject({ status: 'working', since: ask.at });
  });

  it('is idle, not done, after an interrupt', () => {
    const { agent } = play([ask, ev(15, 'Interrupt')]);
    expect(agent(16)).toMatchObject({ status: 'idle' });
  });

  it('goes offline when the session closes and leaves soon after', () => {
    const { agent } = play([start, ask, ev(20, 'SessionEnd')]);
    expect(agent(21)).toMatchObject({ status: 'offline' });
    expect(agent(20 + TIMING.offline / SEC)).toBeUndefined();
  });

  it('comes back when a closed session is resumed', () => {
    const { agent } = play([start, ev(20, 'SessionEnd'), ev(100, 'SessionStart')]);
    expect(agent(101)).toMatchObject({ status: 'idle' });
  });

  it('shows compaction as something it does', () => {
    const { agent } = play([ask, ev(20, 'PreCompact')]);
    expect(agent(21)).toMatchObject({ status: 'working', doing: 'compacting' });
    expect(play([ask, ev(20, 'PreCompact'), ev(30, 'PostCompact')]).agent(31)).toMatchObject({
      doing: 'thinking',
    });
  });

  it('learns the conversation name whenever an event brings it, and the project once', () => {
    const { agent } = play([
      start,
      ev(10, 'UserPromptSubmit', { title: 'Fix the cart', project: 'src' }),
      ev(60, 'Stop'),
    ]);
    expect(agent(5)).toMatchObject({ title: 'Fix the cart', project: 'shop' });
    expect(play([start]).agent(5)).toMatchObject({ title: null });
  });
});

describe('waiting for the user', () => {
  const bash = { tool: 'Bash', command: 'install' } as const;
  const asked = [ask, ev(12, 'PreToolUse', bash), ev(12.1, 'PermissionRequest', bash)];

  it('waits from the permission request until the tool has run', () => {
    expect(play(asked).agent(400)).toMatchObject({
      status: 'waiting',
      doing: 'awaitingPermission',
      since: T0 + 12_100,
    });
    expect(play([...asked, ev(30, 'PostToolUse', bash)]).agent(31)).toMatchObject({
      status: 'working',
    });
  });

  it('never turns unknown: the user may be away for hours', () => {
    expect(play(asked).agent(3 * 60 * 60)).toMatchObject({ status: 'waiting' });
  });

  it('keeps waiting when a different tool of the same step finishes', () => {
    const { agent } = play([
      ...asked,
      ev(12.2, 'PreToolUse', { tool: 'Read' }),
      ev(13, 'PostToolUse', { tool: 'Read' }),
    ]);
    expect(agent(14)).toMatchObject({ status: 'waiting' });
  });

  it.each([
    ev(30, 'PostToolBatch'),
    ev(30, 'PermissionDenied', bash),
    ev(30, 'PostToolUseFailure', bash),
    ev(30, 'UserPromptSubmit'),
    ev(30, 'Interrupt'),
    ev(30, 'Stop'),
    ev(30, 'StopFailure'),
    ev(30, 'SessionEnd'),
  ])('stops waiting on $event', (event) => {
    expect(play([...asked, event]).agent(31)?.status).not.toBe('waiting');
  });

  it('tells questions and plans apart from permissions', () => {
    const question = play([ask, ev(12, 'PreToolUse', { tool: 'AskUserQuestion' })]);
    expect(question.agent(13)).toMatchObject({ status: 'waiting', doing: 'awaitingAnswer' });

    const plan = play([
      ask,
      ev(12, 'PreToolUse', { tool: 'ExitPlanMode' }),
      ev(12.1, 'PermissionRequest', { tool: 'ExitPlanMode' }),
    ]);
    expect(plan.agent(13)).toMatchObject({ status: 'waiting', doing: 'awaitingPlanReview' });

    const form = [ask, ev(12, 'Elicitation')];
    expect(play(form).agent(13)).toMatchObject({ status: 'waiting', doing: 'awaitingAnswer' });
    expect(play([...form, ev(20, 'ElicitationResult')]).agent(21)).toMatchObject({
      status: 'working',
    });
  });

  it('believes a permission notification that had no request of its own', () => {
    const { agent } = play([
      ask,
      ev(12, 'PreToolUse', bash),
      ev(18, 'Notification:permission_prompt'),
    ]);
    expect(agent(19)).toMatchObject({ status: 'waiting', doing: 'awaitingPermission' });
  });

  it('does not blame the main agent when a subagent is the one asking', () => {
    const { agent } = play([
      ask,
      ev(12, 'SubagentStart', { agent: 'a1' }),
      ev(14, 'PermissionRequest', { agent: 'a1', tool: 'Bash' }),
      ev(20, 'Notification:permission_prompt'),
    ]);
    expect(agent(21, 's1/a1')).toMatchObject({ status: 'waiting' });
    expect(agent(21)).toMatchObject({ status: 'working' });
  });

  it('waits while a tool of the app blocks the turn with an offer', () => {
    const offer = [ask, ev(12, 'PreToolUse', { tool: 'AskUserQuestion' })];
    expect(play(offer).agent(13)).toMatchObject({ status: 'waiting', since: T0 + 12 * SEC });
    const answered = [...offer, ev(40, 'PostToolUse', { tool: 'AskUserQuestion' })];
    expect(play(answered).agent(41)).toMatchObject({ status: 'working' });
    expect(play([...answered, ev(50, 'Stop')]).agent(51)).toMatchObject({ status: 'done' });
  });

  it('takes the idle notification as the end of a turn, not as waiting', () => {
    const { agent } = play([ask, ev(80, 'Notification:idle_prompt')]);
    expect(agent(81)).toMatchObject({ status: 'idle' });
  });
});

describe('subagents', () => {
  const launch = (seconds: number, task: string, type = 'Explore') =>
    ev(seconds, 'PreToolUse', { tool: 'Agent', spawn: { type, task } });
  const begin = (seconds: number, agent: string, agentType = 'Explore') =>
    ev(seconds, 'SubagentStart', { agent, agentType });
  const returned = (seconds: number, id: string, task: string) =>
    ev(seconds, 'PostToolUse', { tool: 'Agent', spawn: { id, task, type: 'Explore' } });

  it('belong to the main agent and carry their task', () => {
    const { agent } = play([
      ev(0, 'SessionStart', { project: 'shop', title: 'Fix the cart' }),
      ask,
      launch(12, 'Find the price code'),
      begin(12.2, 'a1'),
      ev(14, 'PreToolUse', { agent: 'a1', agentType: 'Explore', tool: 'Grep' }),
    ]);
    expect(agent(15, 's1/a1')).toMatchObject({
      sessionId: 's1',
      parentId: 's1',
      type: 'Explore',
      task: 'Find the price code',
      status: 'working',
      doing: 'searching',
      project: 'shop',
      title: 'Fix the cart',
    });
    expect(agent(15)).toMatchObject({ parentId: null, status: 'working', doing: 'awaitingAgents' });
  });

  it('are done for a moment and then leave', () => {
    const { agent } = play([ask, begin(12, 'a1'), ev(20, 'SubagentStop', { agent: 'a1' })]);
    expect(agent(21, 's1/a1')).toMatchObject({ status: 'done' });
    expect(agent(20 + TIMING.subagentLinger / SEC, 's1/a1')).toBeUndefined();
  });

  it('keep their parent waiting for them after its own turn is over', () => {
    const running = [
      ask,
      launch(12, 'Find the price code'),
      begin(12.2, 'a1'),
      returned(12.4, 'a1', 'Find the price code'),
      ev(12.5, 'PostToolBatch'),
      ev(20, 'Stop'),
    ];
    expect(play(running.slice(0, -1)).agent(13)).toMatchObject({ doing: 'thinking' });
    expect(play(running).agent(100)).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
    expect(play(running).agent(100, 's1/a1')).toMatchObject({ status: 'working' });

    const { agent } = play([...running, ev(110, 'SubagentStop', { agent: 'a1' })]);
    expect(agent(111)).toMatchObject({ status: 'done', since: T0 + 110 * SEC });
  });

  it('count as a sign of life for a parent that is blocked on them', () => {
    const minutes = Array.from({ length: 30 }, (_, i) =>
      ev(60 * (i + 1), 'PreToolUse', { agent: 'a1', tool: 'Read' }),
    );
    const { agent } = play([ask, launch(12, 'Long search'), begin(12.2, 'a1'), ...minutes]);
    expect(agent(30 * 60 + 30)).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
  });

  it('get the right task each when several of one type start together', () => {
    const { agent } = play([
      ask,
      launch(12, 'First'),
      launch(12.05, 'Second'),
      launch(12.1, 'Write docs', 'general-purpose'),
      begin(12.2, 'c', 'general-purpose'),
      begin(12.3, 'b'),
      begin(12.4, 'a'),
      returned(12.5, 'a', 'First'),
      returned(12.6, 'b', 'Second'),
    ]);
    expect(agent(13, 's1/a')?.task).toBe('First');
    expect(agent(13, 's1/b')?.task).toBe('Second');
    expect(agent(13, 's1/c')?.task).toBe('Write docs');
  });

  it('find their task even when the start is reported before or long after the launch', () => {
    const before = play([ask, begin(12, 'a1'), launch(12.1, 'Search')]);
    expect(before.agent(13, 's1/a1')?.task).toBe('Search');

    const after = play([
      ask,
      launch(12, 'Search'),
      returned(12.1, 'a1', 'Search'),
      ev(12.2, 'PostToolBatch'),
      begin(12.3, 'a1'),
      ev(20, 'Stop'),
    ]);
    expect(after.agent(21, 's1/a1')).toMatchObject({ task: 'Search', status: 'working' });
  });

  it('do not inherit the task of a launch that was refused', () => {
    const { agent } = play([
      ask,
      launch(12, 'Refused'),
      ev(15, 'PostToolBatch'),
      launch(20, 'Accepted'),
      begin(20.1, 'a1'),
    ]);
    expect(agent(21, 's1/a1')?.task).toBe('Accepted');
  });

  it('end with the turn that was blocked on them', () => {
    const { agent } = play([
      ask,
      launch(12, 'Search'),
      begin(12.2, 'a1'),
      ev(20, 'Interrupt'),
    ]);
    expect(agent(21)).toMatchObject({ status: 'idle' });
    expect(agent(21, 's1/a1')).toMatchObject({ status: 'idle' });
    expect(agent(40, 's1/a1')).toBeUndefined();
  });

  it('come back under the same id when they are resumed', () => {
    const { agent } = play([
      ask,
      launch(12, 'Search'),
      begin(12.2, 'a1'),
      ev(20, 'SubagentStop', { agent: 'a1' }),
      begin(200, 'a1'),
      ev(210, 'Stop'),
    ]);
    expect(agent(100, 's1/a1')).toMatchObject({ status: 'working', task: 'Search' });
    expect(agent(211, 's1/a1')).toMatchObject({ status: 'working' });
  });

  describe('whose result came back to their parent', () => {
    const delivered = (seconds: number, id = 'a1', details: Details = {}) =>
      ev(seconds, 'PostToolUse', { tool: 'Agent', spawn: { id, task: 'Search', type: 'Explore', finished: true }, ...details });
    const running = [ask, launch(12, 'Search'), begin(12.2, 'a1'), ev(14, 'PreToolUse', { agent: 'a1', tool: 'Grep' })];
    const stop = ev(20, 'SubagentStop', { agent: 'a1' });
    const finishes = (moves: { agentId: string; kind: string }[], id = 's1/a1') =>
      moves.filter((move) => move.agentId === id && move.kind === 'finished').length;

    it('are over, and their parent is free again', () => {
      const { agent, at } = play([...running, delivered(20), ev(20.2, 'PostToolBatch')]);
      expect(agent(21, 's1/a1')).toMatchObject({ status: 'done', since: T0 + 20 * SEC, task: 'Search' });
      expect(agent(21)).toMatchObject({ status: 'working', doing: 'thinking' });
      expect(finishes(at(21).moves)).toBe(1);
      expect(agent(20 + TIMING.subagentLinger / SEC, 's1/a1')).toBeUndefined();

      const over = play([...running, delivered(20), ev(20.2, 'PostToolBatch'), ev(30, 'Stop')]);
      expect(over.agent(31)).toMatchObject({ status: 'done', since: T0 + 30 * SEC });
    });

    it('look the same as after a stop of their own', () => {
      const own = play([...running, stop]);
      const result = play([...running, delivered(20)]);
      for (const later of [20, 21, 40, 700]) {
        expect(result.agent(later, 's1/a1')).toEqual(own.agent(later, 's1/a1'));
      }
    });

    it('end once when both are reported, in either order', () => {
      for (const both of [[stop, delivered(21)], [delivered(20), { ...stop, at: T0 + 21 * SEC }]]) {
        const { agent, at } = play([...running, ...both, ev(21.1, 'PostToolUseFailure', { agent: 'a1', tool: 'Grep' })]);
        expect(agent(22, 's1/a1')).toMatchObject({ status: 'done', since: T0 + 20 * SEC });
        expect(agent(20 + TIMING.subagentLinger / SEC, 's1/a1')).toBeUndefined();
        expect(finishes(at(22).moves)).toBe(1);
      }
      const { engine, at } = play(running);
      for (const e of [ev(20.1, 'PostToolBatch'), stop, delivered(20), stop, delivered(20)]) engine.receive(e, T0 + 21 * SEC);
      expect(finishes(at(22).moves)).toBe(1);
      expect(at(22).agents).toMatchObject([{ doing: 'thinking' }, { status: 'done', since: T0 + 20 * SEC }]);
    });

    it('keep an error', () => {
      const failed = ev(19, 'StopFailure', { agent: 'a1', error: 'server_error' });
      const { agent, at } = play([...running, failed, delivered(20)]);
      expect(agent(21, 's1/a1')).toMatchObject({ status: 'error', error: 'server_error', since: T0 + 19 * SEC });
      expect(finishes(at(21).moves)).toBe(0);
    });

    it('are not invented when we never saw them, and leave no launch behind', () => {
      const { at, engine } = play([ask, launch(12, 'Search'), delivered(20)]);
      expect(at(21).agents.map((a) => a.id)).toEqual(['s1']);
      expect(engine.save(T0 + 21 * SEC).sessions[0]!.launches).toEqual([]);
      engine.receive(begin(22, 'b1'), T0 + 22 * SEC);
      expect(engine.snapshot(T0 + 23 * SEC).agents[1]).toMatchObject({ id: 's1/b1', task: null });
    });

    it('are not revived by their own late events', () => {
      const late = [
        ev(20.3, 'PreToolUse', { agent: 'a1', tool: 'Report' }),
        ev(20.4, 'PermissionRequest', { agent: 'a1', tool: 'Report' }),
        ev(20.5, 'PostToolUse', { agent: 'a1', tool: 'Report' }),
        ev(20.6, 'PostToolBatch', { agent: 'a1' }),
      ];
      const { agent } = play([...running, delivered(20), ...late]);
      expect(agent(21, 's1/a1')).toMatchObject({ status: 'done', since: T0 + 20 * SEC });
      expect(agent(20 + TIMING.subagentLinger / SEC, 's1/a1')).toBeUndefined();
    });

    it('can be woken up again, and then end by themselves', () => {
      const woken = [...running, delivered(20), begin(200, 'a1'), ev(210, 'Stop')];
      expect(play(woken).agent(211, 's1/a1')).toMatchObject({ status: 'working', task: 'Search' });
      const { agent } = play([...woken, ev(220, 'SubagentStop', { agent: 'a1' })]);
      expect(agent(221, 's1/a1')).toMatchObject({ status: 'done', since: T0 + 220 * SEC });
    });

    it('may have been launched by another subagent', () => {
      const nested = { ...launch(15, 'Search'), agent: 'a1' };
      const { agent } = play([...running, nested, begin(15.2, 'b1'), delivered(20, 'b1', { agent: 'a1' })]);
      expect(agent(21, 's1/b1')).toMatchObject({ status: 'done', since: T0 + 20 * SEC });
      expect(agent(21, 's1/a1')).toMatchObject({ status: 'working' });
      expect(agent(21)).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
    });

    it('do not end others that are still at work', () => {
      const { agent } = play([...running, launch(15, 'Other'), begin(15.2, 'b1'), delivered(20)]);
      expect(agent(21, 's1/b1')).toMatchObject({ status: 'working', task: 'Other' });
      expect(agent(21)).toMatchObject({ doing: 'awaitingAgents' });
    });
  });

  it('leave with their session', () => {
    const { agent, at } = play([ask, begin(12, 'a1'), ev(20, 'SessionEnd')]);
    expect(agent(21, 's1/a1')).toMatchObject({ status: 'offline' });
    expect(at(60).agents).toEqual([]);
  });

  it('are dropped when they never report back, and the parent stops waiting', () => {
    const { agent } = play([ask, begin(12, 'a1'), ev(20, 'Stop')]);
    expect(agent(12 + TIMING.silent / SEC, 's1/a1')).toMatchObject({ status: 'unknown' });
    expect(agent(12 + TIMING.silent / SEC)).toMatchObject({ status: 'idle' });
    expect(agent(12 + TIMING.subagentExpiry / SEC, 's1/a1')).toBeUndefined();
  });

  it("are not invented for Claude Code's internal helpers, which only report a stop", () => {
    const { at } = play([ask, ev(20, 'SubagentStop', { agent: 'helper' })]);
    expect(at(21).agents.map((a) => a.id)).toEqual(['s1']);
  });
});

describe('late, repeated and shuffled events', () => {
  const story = [
    start,
    ev(1, 'UserPromptSubmit', { title: 'Fix the cart' }),
    ev(2, 'PreToolUse', { tool: 'Agent', spawn: { type: 'Explore', task: 'Search' } }),
    ev(2.1, 'SubagentStart', { agent: 'a1', agentType: 'Explore' }),
    ev(4, 'PreToolUse', { agent: 'a1', agentType: 'Explore', tool: 'Grep' }),
    ev(5, 'PostToolUse', { agent: 'a1', agentType: 'Explore', tool: 'Grep' }),
    ev(8, 'SubagentStop', { agent: 'a1', agentType: 'Explore' }),
    ev(8.1, 'PostToolUse', { tool: 'Agent', spawn: { id: 'a1', type: 'Explore', task: 'Search' } }),
    ev(8.2, 'PostToolBatch'),
    ev(10, 'PreToolUse', { tool: 'Bash', command: 'install' }),
    ev(10.1, 'PermissionRequest', { tool: 'Bash', command: 'install' }),
    ev(15, 'PostToolUse', { tool: 'Bash', command: 'install' }),
    ev(15.1, 'PostToolBatch'),
    ev(18, 'Stop'),
  ];

  /** Small deterministic generator, so a failure can be repeated. */
  function random(seed: number) {
    return () => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return seed / 2 ** 32;
    };
  }

  it('lead to the same office in every order and with every event repeated', () => {
    for (const length of [5, 11, story.length]) {
      const told = story.slice(0, length);
      const now = T0 + 20 * SEC;
      const expected = play(told).engine.snapshot(now);
      for (let seed = 1; seed <= 60; seed++) {
        const next = random(seed);
        const shuffled = [...told, ...told]
          .map((event) => ({ event, key: next() }))
          .sort((a, b) => a.key - b.key);
        const engine = new OfficeEngine();
        for (const { event } of shuffled) engine.receive(event, now);
        expect(engine.snapshot(now)).toEqual(expected);
      }
    }
  });

  it('do not restart a turn when a tool event is stamped just after its end', () => {
    const { agent } = play([ask, ev(20, 'Stop'), ev(20.2, 'PostToolBatch')]);
    expect(agent(21)).toMatchObject({ status: 'done' });
    const stray = play([ask, ev(20, 'Interrupt'), ev(20.2, 'PreToolUse', { tool: 'Read' })]);
    expect(stray.agent(21)).toMatchObject({ status: 'idle' });
  });

  it('do show a turn that Claude Code starts by itself later on', () => {
    const { agent } = play([ask, ev(20, 'Stop'), ev(25, 'PreToolUse', { tool: 'Read' })]);
    expect(agent(26)).toMatchObject({ status: 'working', since: T0 + 25 * SEC });
  });

  it('keep a turn that began in the same moment the previous one ended', () => {
    const { agent } = play([ask, ev(20, 'UserPromptSubmit'), ev(20.05, 'Stop')]);
    expect(agent(21)).toMatchObject({ status: 'working' });
  });

  it('cannot turn back time once newer events have settled', () => {
    const { agent, engine } = play([ask, ev(20, 'Stop'), ev(100, 'SessionEnd')]);
    engine.receive(ev(200, 'SessionStart'), T0 + 200 * SEC);
    engine.receive(ev(300, 'UserPromptSubmit'), T0 + 300 * SEC);
    engine.receive(ev(50, 'StopFailure', { error: 'server_error' }), T0 + 301 * SEC);
    expect(agent(302)).toMatchObject({ status: 'working', error: null });
  });

  it('are not trusted when they claim to come from the future', () => {
    const engine = new OfficeEngine();
    engine.receive(ev(9_999, 'UserPromptSubmit'), T0);
    expect(engine.snapshot(T0).agents[0]).toMatchObject({ since: T0 });
  });
});

describe('joining a session in the middle', () => {
  it.each<[HookEvent, string]>([
    [ev(0, 'PreToolUse', { tool: 'Read' }), 'working'],
    [ev(0, 'PostToolUse', { tool: 'Read' }), 'working'],
    [ev(0, 'PermissionRequest', { tool: 'Bash' }), 'waiting'],
    [ev(0, 'Stop'), 'done'],
    [ev(0, 'StopFailure'), 'error'],
    [ev(0, 'Notification:idle_prompt'), 'idle'],
  ])('$0.event shows the agent as %s', (event, status) => {
    expect(play([event]).agent(0)?.status).toBe(status);
  });

  it('shows a subagent and its parent from the subagent’s events alone', () => {
    const { agent } = play([ev(0, 'PreToolUse', { agent: 'a1', agentType: 'Plan', tool: 'Read' })]);
    expect(agent(1, 's1/a1')).toMatchObject({ status: 'working', type: 'Plan', task: null });
    expect(agent(1)).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
  });

  it('does not show a session of which only the end was seen', () => {
    const { at } = play([ev(0, 'SessionEnd')]);
    expect(at(0)).toEqual({ agents: [], moves: [] });
  });
});

describe('forgetting', () => {
  const HOUR = 3_600;
  const bash = { tool: 'Bash' } as const;

  it.each<[string, HookEvent[]]>([
    ['idle', [start]],
    ['idle', [start, ask, ev(12, 'Stop')]],
    ['error', [start, ask, ev(12, 'StopFailure', { error: 'server_error' })]],
    ['unknown', [start, ask]],
  ])('drops a session that is %s after an hour without an event', (status, events) => {
    const { agent, at } = play(events);
    const last = (events.at(-1)!.at - T0) / SEC;
    expect(agent(last + HOUR - 1)).toMatchObject({ status });
    expect(at(last + HOUR)).toEqual({ agents: [], moves: [] });
  });

  it.each<[string, HookEvent, string?]>([
    ['a permission', ev(12, 'PermissionRequest', bash)],
    ['a permission for a subagent', ev(12, 'PermissionRequest', { ...bash, agent: 'a1' }), 's1/a1'],
    ['an answer', ev(12, 'PreToolUse', { tool: 'AskUserQuestion' })],
    ['a look at the plan', ev(12, 'PreToolUse', { tool: 'ExitPlanMode' })],
    ['a form', ev(12, 'Elicitation')],
    ['an answer after the turn', ev(12, 'Stop', { asks: true })],
  ])('keeps a session that waits for %s four hours', (_, event, id) => {
    const { agent, at } = play([start, ask, event]);
    expect(agent(12 + 4 * HOUR - 1, id)).toMatchObject({ status: 'waiting' });
    expect(at(12 + 4 * HOUR)).toEqual({ agents: [], moves: [] });
  });

  it('counts the hour from the event that ended the wait', () => {
    const { at } = play([start, ask, ev(12, 'PermissionRequest', bash), ev(3 * HOUR, 'PostToolUse', bash)]);
    expect(at(4 * HOUR - 1).agents).toHaveLength(1);
    expect(at(4 * HOUR)).toEqual({ agents: [], moves: [] });
  });

  it('keeps the activity of somebody who left readable for a while', () => {
    const { at } = play([start, ask, ev(20, 'SessionEnd')]);
    expect(at(60)).toMatchObject({ agents: [], moves: [{ kind: 'left' }, {}, {}] });
    expect(at(20 + TIMING.memory / SEC).moves).toEqual([]);
  });

  it('does not collect finished subagents over a long session', () => {
    const { engine } = play([ask]);
    for (let i = 0; i < 100; i++) {
      const at = 20 + i * 60;
      const agent = `a${i}`;
      engine.receive(ev(at, 'SubagentStart', { agent }), T0 + at * SEC);
      engine.receive(ev(at + 5, 'SubagentStop', { agent }), T0 + (at + 5) * SEC);
    }
    const remembered = new Set(engine.snapshot(T0 + 100 * MIN).moves.map((m) => m.agentId));
    expect(remembered.size).toBeLessThan(15);
  });
});

describe('the activity list', () => {
  it('has the newest first, without repeats or thinking', () => {
    const { at } = play([
      start,
      ask,
      ev(12, 'PreToolUse', { tool: 'Read' }),
      ev(13, 'PreToolUse', { tool: 'Read' }),
      ev(13.5, 'PostToolBatch'),
      ev(14, 'PreToolUse', { tool: 'Edit' }),
      ev(20, 'Stop'),
    ]);
    const kinds = at(21).moves.map((m) => m.kind);
    expect(kinds).toEqual(['finished', 'writing', 'reading', 'started', 'arrived']);
  });

  it('never loses the last moves of a quiet agent to a busy one', () => {
    const engine = new OfficeEngine();
    play([ev(0, 'PermissionRequest', { session: 'quiet', tool: 'Bash' })], engine);
    for (let i = 0; i < 40; i++) {
      const tools = ['Read', 'Edit', 'Grep'].map((tool, j) =>
        ev(i * 10 + j, 'PreToolUse', { session: `busy-${i % 20}`, tool }),
      );
      play(tools, engine);
    }
    const { moves } = engine.snapshot(T0 + 400 * SEC);
    expect(moves.some((m) => m.agentId === 'quiet')).toBe(true);
  });
});

describe('several sessions', () => {
  it('have separate agents with different names', () => {
    const engine = new OfficeEngine();
    const events = Array.from({ length: 70 }, (_, i) =>
      ev(i, 'SessionStart', { session: `session-${i}` }),
    );
    const { agents } = play(events, engine).at(70);
    expect(agents).toHaveLength(70);
    expect(new Set(agents.map((a) => `${a.persona.gender}${a.persona.name}`)).size).toBe(70);
  });
});

describe('a turn that ends with something for the user', () => {
  const tool = 'mcp__app__card';
  const card = [ev(50, 'PreToolUse', { tool }), ev(50.2, 'PostToolUse', { tool, asks: true })];
  const waiting = { status: 'waiting', doing: 'awaitingAnswer', since: T0 + 60 * SEC, error: null };

  it.each([
    ['the message asks', [start, ask, ev(60, 'Stop', { asks: true })]],
    ['a card was put up and the message asks nothing', [start, ask, ...card, ev(60, 'Stop')]],
    ['both', [start, ask, ...card, ev(60, 'Stop', { asks: true })]],
    ['the session was open before we were', [ev(60, 'Stop', { asks: true })]],
  ])('waits when %s', (_, events) => {
    const { agent, at } = play(events);
    for (const later of [60, 61, 60 + TIMING.done / SEC, 3 * 3_600]) expect(agent(later)).toMatchObject(waiting);
    expect(at(61).moves[0]).toMatchObject({ kind: 'awaitingAnswer' });
    expect(at(61).moves.some((move) => move.kind === 'finished')).toBe(false);
    expect(at(60 + TIMING.waitingExpiry / SEC).agents).toEqual([]);
  });

  it('goes on working until the turn is over', () => {
    const { agent } = play([start, ask, ...card]);
    expect(agent(51)).toMatchObject({ status: 'working' });
  });

  it.each([
    ['UserPromptSubmit', {}, 'working'],
    ['PreToolUse', { tool: 'Read' }, 'working'],
    ['SessionStart', {}, 'idle'],
    ['SessionEnd', {}, 'offline'],
  ] as const)('ends with %s', (event, details, status) => {
    const { agent } = play([start, ask, ...card, ev(60, 'Stop', { asks: true }), ev(90, event, details)]);
    expect(agent(91)).toMatchObject({ status });
  });

  it.each([
    ['a prompt', [ev(90, 'UserPromptSubmit'), ev(99, 'Stop')]],
    ['a turn that went on by itself', [ev(90, 'PreToolUse', { tool: 'Read' }), ev(99, 'Stop')]],
    ['a turn whose beginning was not seen', [ev(99, 'Stop')]],
  ])('does not leak into the next turn: %s', (_, next) => {
    const { agent } = play([start, ask, ...card, ev(60, 'Stop', { asks: true }), ...next]);
    expect(agent(100)).toMatchObject({ status: 'done', since: T0 + 99 * SEC });
  });

  it('does not count when it is stamped just after the next prompt', () => {
    const next = ev(60.1, 'UserPromptSubmit');
    const late = [ev(60.2, 'PostToolUse', { tool, asks: true }), ev(60.3, 'Stop', { asks: true })];
    expect(play([ask, next, ...late]).agent(61)).toMatchObject({ status: 'working' });
    expect(play([ask, next, ...late, ev(80, 'Stop')]).agent(81)).toMatchObject({ status: 'done' });
  });

  it.each([
    ['StopFailure', { error: 'server_error' }, 'error'],
    ['Interrupt', {}, 'idle'],
    ['SessionEnd', {}, 'offline'],
  ] as const)('is not waiting after %s, also when the card is reported late', (event, details, status) => {
    const over = [start, ask, ...card, ev(60, event, details), ev(60.2, 'PostToolUse', { tool, asks: true })];
    expect(play(over).agent(61)).toMatchObject({ status });
    const next = play([...over, ev(90, 'Stop')]);
    expect(next.agent(91)).toMatchObject({ status: 'done' });
  });

  it('waits also when the end of the turn is known only from the idle notification', () => {
    const { agent } = play([start, ask, ...card, ev(60, 'Notification:idle_prompt')]);
    expect(agent(61)).toMatchObject(waiting);
  });

  it('waits although background subagents are still at work', () => {
    const { agent } = play([ask, ev(12, 'SubagentStart', { agent: 'a1' }), ev(60, 'Stop', { asks: true })]);
    expect(agent(61)).toMatchObject(waiting);
    expect(agent(61, 's1/a1')).toMatchObject({ status: 'working' });
  });

  it('never makes a subagent or its main agent wait', () => {
    const sub = { agent: 'a1', asks: true } as const;
    const { agent } = play([
      ask,
      ev(12, 'SubagentStart', { agent: 'a1' }),
      ev(13, 'PostToolUse', { ...sub, tool }),
      ev(20, 'SubagentStop', sub),
      ev(60, 'Stop'),
    ]);
    expect(agent(21, 's1/a1')).toMatchObject({ status: 'done' });
    expect(agent(61)).toMatchObject({ status: 'done' });
  });

  it('does not depend on the order or number of events', () => {
    const events = [start, ask, ...card, ev(50.3, 'PostToolBatch'), ev(60, 'Stop')];
    const expected = play(events).at(70);
    expect(expected.agents[0]).toMatchObject(waiting);
    for (const order of [[5, 2, 3, 4], [3, 5, 2, 4, 3, 5], [2, 4, 5, 5, 3, 3]]) {
      const { engine } = play([start, ask]);
      for (const i of order) engine.receive(events[i]!, T0 + 61 * SEC);
      expect(engine.snapshot(T0 + 70 * SEC)).toEqual(expected);
    }
  });

  it('does not bring back a session whose end was stamped just before its last Stop', () => {
    const { agent } = play([start, ask, ev(60, 'SessionEnd'), ev(60.1, 'Stop', { asks: true })]);
    expect(agent(61)).toMatchObject({ status: 'offline' });
    expect(agent(60 + TIMING.offline / SEC)).toBeUndefined();
  });

  it('survives swapped times and a second Stop at the end', () => {
    const swapped = [ask, ev(60, 'Stop'), ev(60.1, 'PostToolUse', { tool, asks: true }), ev(60.2, 'PostToolBatch')];
    expect(play(swapped).agent(61)).toMatchObject(waiting);
    const twice = [ask, ...card, ev(59.9, 'Stop'), ev(60, 'Stop')];
    expect(play(twice).agent(61)).toMatchObject(waiting);
  });
});

describe('a turn that ends while work goes on in the background', () => {
  const over = (seconds: number, background?: HookEvent['background'], details: Details = {}) =>
    ev(seconds, 'Stop', { ...(background && { background }), ...details });
  const HOUR = 3_600;
  const kinds = (moves: { kind: string }[]) => moves.map(({ kind }) => kind);

  it.each([
    ['test', 'testing'],
    ['build', 'building'],
    ['check', 'checking'],
    ['install', 'installing'],
    ['git', 'versioning'],
    ['workflow', 'awaitingAgents'],
    ['mcp', 'usingTool'],
  ] as const)('goes on working for up to an hour: %s', (background, doing) => {
    const { agent, at } = play([start, ask, over(60, background)]);
    const working = { status: 'working', doing, since: ask.at };
    for (const later of [60, 100, 60 + TIMING.silent / SEC, 60 + HOUR - 1]) expect(agent(later)).toMatchObject(working);
    expect(at(60 + HOUR).agents).toEqual([]);
  });

  it.each([
    ['other', 'running'],
    ['search', 'searching'],
    ['read', 'reading'],
  ] as const)('believes in a command it cannot judge only for a short time: %s', (background, doing) => {
    const { agent } = play([start, ask, over(60, background)]);
    const limit = 60 + TIMING.silent / SEC;
    expect(agent(limit - 1)).toMatchObject({ status: 'working', doing });
    expect(agent(limit)).toMatchObject({ status: 'idle', doing: null, since: T0 + 60 * SEC });
  });

  it('counts the hour from the end of the turn, also when the session stays because of others', () => {
    const sub = Array.from({ length: 14 }, (_, i) => ev(300 * (i + 1), 'PreToolUse', { agent: 'a1', tool: 'Read' }));
    const { agent } = play([ask, ev(12, 'SubagentStart', { agent: 'a1' }), over(60, 'test'), ...sub, ev(4_201, 'SubagentStop', { agent: 'a1' })]);
    expect(agent(4_300)).toMatchObject({ status: 'idle' });
  });

  it('gives way to a question for the user', () => {
    const { agent, at } = play([start, ask, over(60, 'test', { asks: true })]);
    expect(agent(61)).toMatchObject({ status: 'waiting', doing: 'awaitingAnswer' });
    expect(agent(60 + 2 * HOUR)).toMatchObject({ status: 'waiting' });
    expect(kinds(at(61).moves)).not.toContain('finished');
  });

  it('says "finished" only when the work is over', () => {
    const running = [start, ask, over(60, 'test')];
    expect(kinds(play(running).at(61).moves)).toEqual(['started', 'arrived']);
    const { agent, at } = play([...running, over(300)]);
    expect(kinds(at(301).moves)).toEqual(['finished', 'started', 'arrived']);
    expect(agent(301)).toMatchObject({ status: 'done', since: T0 + 300 * SEC });
    expect(agent(300 + TIMING.done / SEC)).toMatchObject({ status: 'idle' });
  });

  it.each([
    ['UserPromptSubmit', {}, 'thinking', 'working'],
    ['PreToolUse', { tool: 'Read' }, 'reading', 'working'],
    ['Interrupt', {}, null, 'idle'],
    ['StopFailure', {}, null, 'error'],
    ['SessionStart', {}, null, 'idle'],
    ['SessionEnd', {}, null, 'offline'],
  ] as const)('is over with %s', (event, details, doing, status) => {
    const { agent } = play([start, ask, over(60, 'test'), ev(90, event, details)]);
    expect(agent(91)).toMatchObject({ status, doing });
    const next = play([start, ask, over(60, 'test'), ev(90, event, details), over(120)]);
    expect(next.agent(121)).toMatchObject({ status: 'done' });
  });

  it('is not disturbed by late events of the same turn, their order or repetition', () => {
    const late = [over(60, 'test'), ev(60.2, 'PostToolUse', { tool: 'Bash' }), ev(60.3, 'PostToolBatch'), ev(120, 'Notification:idle_prompt')];
    const events = [start, ask, ...late];
    expect(play(events).agent(121)).toMatchObject({ status: 'working', doing: 'testing' });
    const { engine } = play([ev(50, 'UserPromptSubmit')]);
    for (const i of [2, 0, 1, 0]) engine.receive(late[i]!, T0 + 61 * SEC);
    expect(engine.snapshot(T0 + 62 * SEC).agents[0]).toMatchObject({ status: 'working', doing: 'testing' });
  });

  it('names its subagents first, and the work behind them when they are done', () => {
    const events = [ask, ev(12, 'SubagentStart', { agent: 'a1' }), over(60, 'build')];
    expect(play(events).agent(61)).toMatchObject({ status: 'working', doing: 'awaitingAgents' });
    const { agent } = play([...events, ev(90, 'SubagentStop', { agent: 'a1', background: 'test' })]);
    expect(agent(91)).toMatchObject({ status: 'working', doing: 'building' });
    expect(agent(91, 's1/a1')).toMatchObject({ status: 'done' });
  });
});

describe('a look at the sessions from outside', () => {
  const HOUR = 3_600;
  const test = { tool: 'Bash', command: 'test' } as const;
  const asked = [ask, ev(12, 'PreToolUse', test), ev(12.1, 'PermissionRequest', test)];
  type Look = [seconds: number, status: 'busy' | 'waiting' | 'idle' | undefined];
  /** A look takes a moment. The status is from some time between its beginning and its end. */
  const see = (engine: OfficeEngine, [seconds, status]: Look) =>
    engine.observe(new Map([['s1', status]]), T0 + seconds * SEC, T0 + seconds * SEC + 200);
  /** Events and looks, each at its own time. */
  const live = (events: HookEvent[], ...looks: Look[]) => {
    const played = play([]);
    const { engine } = played;
    const story = [
      ...events.map((e) => ({ at: e.at, run: () => engine.receive(e, e.at) })),
      ...looks.map((look) => ({ at: T0 + look[0] * SEC, run: () => see(engine, look) })),
    ];
    for (const { run } of story.sort((a, b) => a.at - b.at)) run();
    return played;
  };
  const answered: Look[] = [[14, 'waiting'], [16, 'busy']];

  it('lets the agent go on with what it was doing once it is no longer waiting', () => {
    expect(live(asked, answered[0]!).agent(15)).toMatchObject({ status: 'waiting' });
    expect(live(asked, ...answered).agent(17)).toMatchObject({ status: 'working', doing: 'testing', since: ask.at });
  });

  it.each<[string, HookEvent[], string?]>([
    ['a question', [ev(12, 'PreToolUse', { tool: 'AskUserQuestion' })]],
    ['a plan', [ev(12, 'PreToolUse', { tool: 'ExitPlanMode' }), ev(12.1, 'PermissionRequest', { tool: 'ExitPlanMode' })]],
    ['a form', [ev(12, 'Elicitation')]],
    ['a request known only from its notification', [ev(12, 'Notification:permission_prompt')]],
    ['a subagent', [ev(11, 'SubagentStart', { agent: 'a1' }), ev(12, 'PermissionRequest', { agent: 'a1', ...test })], 's1/a1'],
  ])('works for %s', (_, events, id) => {
    expect(live([ask, ...events], answered[0]!).agent(15, id)).toMatchObject({ status: 'waiting' });
    expect(live([ask, ...events], ...answered).agent(17, id)).toMatchObject({ status: 'working' });
  });

  it.each<[string, Look[]]>([
    ['it was never seen waiting', [[12.2, 'busy'], [14, 'busy'], [16, 'idle'], [18, 'busy']]],
    ['it was seen waiting only before the request', [[8, 'waiting'], [12.5, 'busy'], [14, 'busy']]],
    ['it was seen waiting so soon that this may have been for something else', [[12.5, 'waiting'], [14, 'busy']]],
    ['it is still waiting', [[14, 'waiting'], [16, 'waiting'], [18, 'waiting']]],
    ['the status is missing', [[14, 'waiting'], [16, undefined]]],
  ])('changes nothing when %s', (_, looks) => {
    expect(live(asked, ...looks).at(20)).toEqual(play(asked).at(20));
  });

  it('remembers that it was waiting over looks that say nothing', () => {
    const { engine, agent, at } = live(asked, [14, 'waiting'], [16, undefined]);
    engine.observe(new Map([['stranger', 'busy']]), T0 + 18 * SEC, T0 + 18 * SEC);
    expect(agent(19)).toMatchObject({ status: 'waiting' });
    see(engine, [20, 'busy']);
    expect(agent(21)).toMatchObject({ status: 'working' });
    expect(at(21).agents).toHaveLength(1);
  });

  it.each<[string, HookEvent, string?]>([
    ['of another tool', ev(15, 'PermissionRequest', { tool: 'WebFetch' })],
    ['of the same tool, while the first one runs', ev(15, 'PermissionRequest', test)],
    ['made during the look that saw it waiting', ev(14.1, 'PermissionRequest', test)],
    ['made during the look that did not', ev(16.1, 'PermissionRequest', test)],
    ['of a subagent', ev(15, 'PermissionRequest', { agent: 'a1', ...test }), 's1/a1'],
  ])('leaves a newer request alone: %s', (_, newer, id) => {
    for (const status of ['busy', 'idle'] as const) {
      const { agent, engine } = live([...asked, newer], [14, 'waiting'], [16, status]);
      expect(agent(17, id)).toMatchObject({ status: 'waiting', since: newer.at });
      see(engine, [18, 'waiting']);
      see(engine, [20, 'busy']);
      expect(agent(21, id)).toMatchObject({ status: 'working' });
    }
  });

  it('does not depend on when the events arrive, or how often', () => {
    const events = [
      ...asked,
      ev(12.2, 'SubagentStart', { agent: 'a1' }),
      ev(12.3, 'PermissionRequest', { agent: 'a1', tool: 'WebFetch' }),
      ev(15, 'PermissionRequest', { tool: 'WebFetch' }),
    ];
    const expected = live([start, ...events], ...answered).at(20);
    expect(expected.agents).toMatchObject([{ status: 'waiting', since: T0 + 15 * SEC }, { status: 'working' }]);
    for (let late = 1; late < 2 ** events.length; late++) {
      const isLate = (_: HookEvent, i: number) => (late & (1 << i)) !== 0;
      const { engine, at } = live([start, ...events.filter((e, i) => !isLate(e, i))], ...answered);
      for (const e of [...events.filter(isLate).reverse(), ...events]) engine.receive(e, T0 + 19 * SEC);
      expect(at(20)).toEqual(expected);
    }
  });

  it('still counts when the events have settled and the request is repeated', () => {
    const { engine, agent } = live(asked, ...answered);
    for (const seconds of [17, 40, 50, 60]) {
      const news = ev(seconds, 'PreToolUse', { agent: 'a1', tool: 'Read' });
      for (const e of [news, ...asked]) engine.receive(e, news.at);
      expect(agent(seconds)).toMatchObject({ status: 'working' });
    }
  });

  it('is news after a long wait, so the agent neither turns unknown nor leaves', () => {
    const { agent, at } = live(asked, [3 * HOUR, 'waiting'], [3 * HOUR + 15, 'busy']);
    const seen = 3 * HOUR + 15;
    expect(agent(seen + 1)).toMatchObject({ status: 'working', doing: 'testing' });
    expect(agent(seen + TIMING.silent / SEC - 1)).toMatchObject({ status: 'working' });
    expect(agent(seen + TIMING.silent / SEC + 1)).toMatchObject({ status: 'unknown' });
    expect(at(seen + HOUR + 1).agents).toEqual([]);
  });

  describe('that finds the session idle', () => {
    const over: Look[] = [[14, 'waiting'], [16, 'idle']];
    const team = [
      ask,
      ev(11, 'PreToolUse', { tool: 'Agent', spawn: { type: 'Explore', task: 'Search' } }),
      ev(11.2, 'SubagentStart', { agent: 'a1', agentType: 'Explore' }),
      ev(12, 'PermissionRequest', { agent: 'a1', ...test }),
    ];

    it('takes the turn for over', () => {
      expect(live(asked, ...over).agent(17)).toMatchObject({ status: 'idle', doing: null });
      const { agent } = live(team, ...over);
      expect(agent(17)).toMatchObject({ status: 'idle' });
      expect(agent(17, 's1/a1')).toMatchObject({ status: 'idle' });
    });

    it('shows nobody as working, also when a subagent in the background had asked', () => {
      const { agent } = live([...team.slice(0, 1), ...team.slice(2), ev(13, 'Stop')], ...over);
      expect(agent(17, 's1/a1')).toMatchObject({ status: 'idle' });
      expect(agent(17)).toMatchObject({ status: 'done' });
    });

    it.each([
      ['Stop', {}],
      ['Stop', { asks: true }],
      ['Stop', { background: 'test' }],
      ['Interrupt', {}],
      ['StopFailure', { error: 'server_error' }],
      ['SessionEnd', {}],
      ['UserPromptSubmit', {}],
    ] as const)('leads to the usual result when %s %j arrives later', (event, details) => {
      const card = ev(11, 'PostToolUse', { tool: 'mcp__app__card', asks: true });
      for (const events of [asked, [ask, card, ...asked.slice(1)], team]) {
        for (const seconds of [15.9, 16.1, 17]) {
          const last = ev(seconds, event, details);
          const usual = play([...events, last]);
          const { engine, agent } = live(events, ...over);
          engine.receive(last, T0 + 18 * SEC);
          expect(agent(19)).toEqual(usual.agent(19));
          expect(agent(60)).toEqual(usual.agent(60));
        }
      }
    });

    it('does not end a turn that has begun since', () => {
      const next = ev(16.1, 'UserPromptSubmit');
      for (const events of [asked, team]) {
        expect(live([...events, next], ...over).agent(17)).toMatchObject({ status: 'working', since: next.at });
      }
    });
  });

  it('has nothing to do with a turn that ended with a question', () => {
    const events = [ask, ev(12, 'Stop', { asks: true })];
    const { at } = live(events, [14, 'waiting'], [16, 'busy'], [18, 'waiting'], [20, 'idle']);
    expect(at(21)).toEqual(play(events).at(21));
  });

  it('is worth it only while somebody waits during a turn', () => {
    const last = (...events: HookEvent[]) => play(events).engine.lastRequest(T0 + 20 * SEC);
    expect(last(start, ask)).toBeNull();
    expect(last(...asked)).toBe(T0 + 12_100);
    expect(last(...asked, ev(15, 'PermissionRequest', { session: 's2', agent: 'a1', ...test }))).toBe(T0 + 15 * SEC);
    expect(last(...asked, ev(15, 'PostToolUse', test))).toBeNull();
    expect(last(...asked, ev(15, 'SessionEnd'))).toBeNull();
    expect(last(ask, ev(12, 'Stop', { asks: true }))).toBeNull();
    expect(last(...asked.map((e) => ({ ...e, session: 'simulated-1' })))).toBeNull();
    expect(live(asked, ...answered).engine.lastRequest(T0 + 20 * SEC)).toBeNull();
  });
});

describe('the wire format', () => {
  it('refuses fields that are not on the list', () => {
    expect(hookEventSchema.safeParse(start).success).toBe(true);
    for (const extra of [{ prompt: 'hi' }, { cwd: '/home/me' }, { tool_input: {} }]) {
      expect(hookEventSchema.safeParse({ ...start, ...extra }).success).toBe(false);
    }
  });
});
