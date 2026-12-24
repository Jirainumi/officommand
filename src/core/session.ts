import { doingFor, type BackgroundKind, type Doing } from './activity';
import type { Move } from './agent';
import type { ErrorKind, HookEvent } from './event';

/** Hook processes start in parallel, so events this close together may carry swapped times. */
const JITTER_MS = 1_500;
/** No turn that reaches the model can finish this fast. */
const SHORTEST_TURN_MS = 300;
const MOVES_PER_AGENT = 10;
const MOVES_PER_SESSION = 120;

export const MAIN = '';
/** Stands for a permission prompt we know about only from its notification, without a tool name. */
const SOME_PERMISSION = '*';
const ELICITATION = 'elicitation';
/** What can be waited for once the name of a tool is taken away. */
export const WAITS = [SOME_PERMISSION, ELICITATION, 'AskUserQuestion', 'ExitPlanMode'] as const;

export const PHASES = ['idle', 'working', 'done', 'error', 'gone'] as const;

/** What the events said about one agent. Nothing in here depends on the current time. */
export interface AgentFacts {
  phase: (typeof PHASES)[number];
  phaseAt: number;
  startedAt: number;
  lastAt: number;
  turnAt: number;
  /** When the last turn ended; `null` if we have not seen one end since the agent last started. */
  endedAt: number | null;
  doing: Doing;
  file: string | null;
  /** Everything waiting for the user, by tool name, with the time it was last asked. */
  pending: Map<string, number>;
  error: ErrorKind | null;
  type: string | null;
  task: string | null;
  /** The parent's turn is blocked until this subagent returns. */
  foreground: boolean;
  /** It was busy before a long pause of ours. Whether it still is, only its next event can tell. */
  unsure: boolean;
  /** Main agent only: something asked in this turn is still open when the turn is over. */
  asks: boolean;
  /** Main agent only: what goes on although the turn is over. */
  background: BackgroundKind | null;
}

/** The turn is over and it is the user's move. */
export const hasEndedAsking = (agent: AgentFacts) => agent.phase === 'done' && agent.asks;

export interface SessionFacts {
  project: string | null;
  title: string | null;
  lastAt: number;
  /** By agent id; the main agent is under `MAIN`. */
  agents: Map<string, AgentFacts>;
  /** Agent tool calls whose subagent has not shown up yet. `id` is known if the call has already returned. */
  launches: { id: string | null; type: string | null; task: string | null; at: number }[];
  moves: { at: number; agent: string; kind: Move['kind']; file: string | null }[];
}

/** What Claude Code says about a running session when it is asked from outside. */
export const SESSION_STATUSES = ['busy', 'waiting', 'idle'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/**
 * Not a hook event, and never accepted as one: a session that had been seen waiting for the user was seen not waiting
 * any more. It has its place among the events, so that it keeps its effect when they are folded again.
 */
export interface Answered {
  event: 'Answered';
  at: number;
  /** Whatever was asked up to this time has been answered. */
  asked: number;
  /** The session does nothing any more, for example because the user refused. */
  idle: boolean;
}

export const emptySession = (): SessionFacts => ({
  project: null,
  title: null,
  lastAt: 0,
  agents: new Map(),
  launches: [],
  moves: [],
});

/** Folds events, already in order, into a copy of `base`. */
export function fold(base: SessionFacts, events: readonly (HookEvent | Answered)[]): SessionFacts {
  const session = structuredClone(base);
  for (const event of events) {
    if (event.event === 'Answered') endWaits(session, event);
    else apply(session, event);
  }
  return session;
}

function endWaits(session: SessionFacts, { at, asked, idle }: Answered): void {
  const agents = [...session.agents.values()];
  const answered = agents.filter(({ pending }) => {
    const before = pending.size;
    for (const [tool, askedAt] of pending) if (askedAt <= asked) pending.delete(tool);
    return pending.size < before;
  });
  if (answered.length === 0) return;
  session.lastAt = at;
  for (const agent of answered) agent.lastAt = at;

  if (!idle || agents.some(({ pending }) => pending.size > 0)) return;
  for (const agent of [session.agents.get(MAIN)!, ...answered]) {
    // Not a turn that has begun since.
    if (agent.phase === 'working' && agent.turnAt <= asked) endTurn(session, agent, agent.asks ? 'done' : 'idle', at);
  }
}

function apply(session: SessionFacts, e: HookEvent): void {
  session.lastAt = e.at;
  session.title = e.title ?? session.title;
  if (e.project && (!session.project || e.event === 'SessionStart')) session.project = e.project;

  if (!session.agents.has(MAIN)) session.agents.set(MAIN, newAgent(e.at));

  const id = e.agent ?? MAIN;
  let agent = session.agents.get(id);
  if (!agent) {
    // Claude Code's internal helpers report a SubagentStop without ever having started.
    if (e.event === 'SubagentStop') return;
    session.agents.set(id, (agent = newAgent(e.at)));
    agent.type = e.agentType ?? null;
    claimLaunch(session, id, agent);
  }
  agent.lastAt = e.at;

  if (agent.unsure) {
    agent.unsure = false;
    agent.pending.clear();
    agent.asks = false;
    agent.background = null;
  }
  // A subagent at work proves that the session goes on, but not that the user has answered its main agent.
  const main = session.agents.get(MAIN)!;
  if (main.unsure && main.pending.size === 0 && !hasEndedAsking(main)) {
    main.unsure = false;
    main.background = null;
  }

  const note = (kind: Move['kind'], file: string | null = null) =>
    addMove(session, { at: e.at, agent: id, kind, file });
  const tool = e.tool ?? SOME_PERMISSION;

  switch (e.event) {
    case 'SessionStart': {
      if (agent.phase === 'working' && e.at - agent.turnAt < JITTER_MS) break;
      if (agent.startedAt === e.at || agent.phase === 'gone') note('arrived');
      // Whatever ran under this id before belonged to a process that is no longer there.
      endSubagents(session, 'gone', e.at);
      setPhase(agent, 'idle', e.at);
      agent.endedAt = null;
      break;
    }
    case 'UserPromptSubmit':
    case 'SubagentStart':
      // Nobody is blocked on a subagent that is woken up again.
      if (agent.endedAt !== null) agent.foreground = false;
      startTurn(agent, e.at);
      note('started');
      break;

    case 'PreToolUse': {
      if (!resume(agent, e.at)) break;
      const doing = doingFor(tool, e.command);
      if (doing === 'awaitingAnswer' || doing === 'awaitingPlanReview') {
        agent.pending.set(tool, e.at);
      } else {
        agent.doing = doing;
        agent.file = e.file ?? null;
      }
      if (e.spawn) launch(session, e);
      note(doing, e.file);
      break;
    }
    case 'PermissionRequest':
      if (!resume(agent, e.at)) break;
      if (!agent.pending.has(tool)) note(waitingFor(tool));
      agent.pending.set(tool, e.at);
      break;
    case 'Notification:permission_prompt':
      // Repeats a request we usually know already, and does not say which subagent asked.
      if ([...session.agents.values()].some((a) => a.pending.size > 0)) break;
      if (!resume(agent, e.at)) break;
      agent.pending.set(SOME_PERMISSION, e.at);
      note('awaitingPermission');
      break;
    case 'Elicitation':
      if (!resume(agent, e.at)) break;
      agent.pending.set(ELICITATION, e.at);
      note('awaitingAnswer');
      break;
    case 'ElicitationResult':
      agent.pending.delete(ELICITATION);
      break;

    case 'PostToolUse':
    case 'PostToolUseFailure':
    case 'PermissionDenied': {
      agent.pending.delete(tool);
      agent.pending.delete(SOME_PERMISSION);
      if (e.spawn?.id) {
        const settle = e.spawn.finished ? finishLaunch : identifyLaunch;
        settle(session, e.spawn.id, e.spawn.task ?? null, e.at);
      }
      if (agent.endedAt === null) resume(agent, e.at);
      if (e.event === 'PostToolUseFailure') note('stepFailed');
      if (e.asks && id === MAIN && canLeaveQuestion(agent, e.at)) {
        agent.asks = true;
        if (hasEndedAsking(agent)) note('awaitingAnswer');
      }
      break;
    }
    case 'PostToolBatch':
      agent.pending.clear();
      if (agent.endedAt === null && resume(agent, e.at)) think(agent);
      // Calls that were refused never produce a subagent.
      session.launches = session.launches.filter((call) => e.at - call.at < JITTER_MS);
      break;

    case 'PreCompact':
      if (agent.phase === 'working') agent.doing = 'compacting';
      note('compacting');
      break;
    case 'PostCompact':
      think(agent);
      break;

    case 'Stop':
      if (agent.phase === 'working' && e.at - agent.turnAt < SHORTEST_TURN_MS) break;
      if (agent.phase === 'gone' && e.at - agent.phaseAt < JITTER_MS) break;
      // Not a repetition, but the end of a turn whose beginning we missed.
      if (agent.phase === 'done' && e.at - agent.phaseAt >= JITTER_MS) agent.asks = false;
      if (e.asks && id === MAIN) agent.asks = true;
      endTurn(session, agent, 'done', e.at);
      agent.background = id === MAIN ? (e.background ?? null) : null;
      if (agent.asks) note('awaitingAnswer');
      else if (!agent.background) note('finished');
      break;
    case 'SubagentStop':
      // It may be over already, because its result has come back.
      if (agent.phase === 'error' || agent.phase === 'done') break;
      endTurn(session, agent, 'done', e.at);
      note('finished');
      break;
    case 'StopFailure':
      endTurn(session, agent, 'error', e.at);
      agent.error = e.error ?? 'unknown';
      note('failed');
      break;
    case 'Interrupt':
      endTurn(session, agent, 'idle', e.at);
      note('interrupted');
      break;
    case 'Notification:idle_prompt':
      // Sent a minute after a turn ended. Only news if we missed the end itself.
      if (agent.phase === 'working') endTurn(session, agent, agent.asks ? 'done' : 'idle', e.at);
      break;
    case 'SessionEnd':
      endSubagents(session, 'gone', e.at);
      endTurn(session, agent, 'gone', e.at);
      if (agent.startedAt < e.at) note('left');
      break;
  }
}

function newAgent(at: number): AgentFacts {
  return {
    phase: 'idle',
    phaseAt: at,
    startedAt: at,
    lastAt: at,
    turnAt: at,
    endedAt: null,
    doing: 'thinking',
    file: null,
    pending: new Map(),
    error: null,
    type: null,
    task: null,
    foreground: false,
    unsure: false,
    asks: false,
    background: null,
  };
}

function setPhase(agent: AgentFacts, phase: AgentFacts['phase'], at: number): void {
  agent.phase = phase;
  agent.phaseAt = at;
  agent.pending.clear();
  agent.error = null;
  agent.background = null;
  if (phase !== 'done') agent.asks = false;
}

function think(agent: AgentFacts): void {
  agent.doing = 'thinking';
  agent.file = null;
}

function startTurn(agent: AgentFacts, at: number): void {
  setPhase(agent, 'working', at);
  agent.turnAt = at;
  agent.endedAt = null;
  think(agent);
}

/** False for a tool of the turn before: none can have run this soon after a prompt. */
const canLeaveQuestion = ({ phase, doing, turnAt }: AgentFacts, at: number) =>
  phase === 'done' || (phase === 'working' && !(doing === 'thinking' && at - turnAt < SHORTEST_TURN_MS));

/**
 * Makes sure the agent counts as working because it is using a tool. False when the event is a straggler of a
 * turn that has just ended.
 */
function resume(agent: AgentFacts, at: number): boolean {
  if (agent.phase === 'working') return true;
  if (agent.endedAt !== null && at - agent.endedAt < JITTER_MS) return false;
  startTurn(agent, at);
  return true;
}

function endTurn(
  session: SessionFacts,
  agent: AgentFacts,
  phase: AgentFacts['phase'],
  at: number,
): void {
  setPhase(agent, phase, at);
  agent.endedAt = at;
  // A turn cannot end while it is blocked on a subagent, so such a subagent is over even without its own event.
  if (agent === session.agents.get(MAIN) && phase !== 'gone') {
    endSubagents(session, phase === 'done' ? 'done' : 'idle', at, (sub) => sub.foreground);
  }
}

function endSubagents(
  session: SessionFacts,
  phase: AgentFacts['phase'],
  at: number,
  which: (sub: AgentFacts) => boolean = () => true,
): void {
  for (const [id, sub] of session.agents) {
    if (id === MAIN || sub.phase !== 'working' || !which(sub)) continue;
    setPhase(sub, phase, at);
    sub.endedAt = at;
  }
}

const DEFAULT_TYPE = 'general-purpose';
const sameType = (a: string | null, b: string | null) =>
  (a ?? DEFAULT_TYPE) === (b ?? DEFAULT_TYPE);

/** An Agent tool call: SubagentStart does not carry the task, so remember it until the subagent appears. */
function launch(session: SessionFacts, e: HookEvent): void {
  const { type = null, task = null } = e.spawn ?? {};
  const call = { id: null, type, task, at: e.at };
  for (const [id, sub] of session.agents) {
    const early = id !== MAIN && !sub.foreground && sub.task === null;
    if (early && e.at - sub.startedAt < JITTER_MS && sameType(sub.type, call.type)) {
      sub.task = call.task;
      sub.foreground = true;
      return;
    }
  }
  session.launches.push(call);
}

function claimLaunch(session: SessionFacts, id: string, sub: AgentFacts): void {
  const { launches } = session;
  let index = launches.findIndex((call) => call.id === id);
  if (index < 0) index = launches.findIndex((c) => c.id === null && sameType(c.type, sub.type));
  const [call] = index < 0 ? [] : launches.splice(index, 1);
  if (!call) return;
  sub.task = call.task;
  sub.foreground = call.id === null;
}

/** The Agent call returned and named its subagent. If that one is still at work, it runs in the background. */
function identifyLaunch(session: SessionFacts, id: string, task: string | null): void {
  const sub = session.agents.get(id);
  if (sub) {
    sub.task = task ?? sub.task;
    sub.foreground = false;
    return;
  }
  const call = session.launches.find((c) => c.id === null && c.task === task);
  if (call) call.id = id;
}

/** The Agent call returned with the result. Not every subagent reports a stop of its own then. */
function finishLaunch(session: SessionFacts, id: string, task: string | null, at: number): void {
  const sub = session.agents.get(id);
  if (!sub) {
    const index = session.launches.findIndex((c) => c.id === null && c.task === task);
    if (index >= 0) session.launches.splice(index, 1);
    return;
  }
  sub.task = task ?? sub.task;
  if (sub.phase !== 'working') return;
  sub.lastAt = at;
  sub.unsure = false;
  endTurn(session, sub, 'done', at);
  addMove(session, { at, agent: id, kind: 'finished', file: null });
}

export function waitingFor(tool: string): Doing {
  if (tool === ELICITATION) return 'awaitingAnswer';
  const doing = doingFor(tool);
  return doing === 'awaitingAnswer' || doing === 'awaitingPlanReview'
    ? doing
    : 'awaitingPermission';
}

export const withoutToolName = (tool: string): (typeof WAITS)[number] =>
  WAITS.find((wait) => wait === tool) ?? SOME_PERMISSION;

function addMove(session: SessionFacts, move: SessionFacts['moves'][number]): void {
  const own = session.moves.filter((m) => m.agent === move.agent);
  const last = own.at(-1);
  if (last?.kind === move.kind && last.file === move.file) return;
  if (own.length >= MOVES_PER_AGENT) session.moves.splice(session.moves.indexOf(own[0]!), 1);
  session.moves.push(move);
  if (session.moves.length > MOVES_PER_SESSION) session.moves.shift();
}
