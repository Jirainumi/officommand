import { doingInBackground, mayNeverEnd } from './activity';
import type { Agent, Move, Snapshot, Status } from './agent';
import { EVENT_NAMES, type HookEvent } from './event';
import { createPersona, type Persona } from './persona';
import { SIMULATED } from './runtime';
import type { SavedOffice } from './saved';
import {
  emptySession,
  fold,
  hasEndedAsking,
  MAIN,
  waitingFor,
  withoutToolName,
  type AgentFacts,
  type Answered,
  type SessionFacts,
  type SessionStatus,
} from './session';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

export const TIMING = {
  /** How long events may arrive late or out of order and still be put in their right place. */
  reorder: 30 * SECOND,
  /** A finished main agent is `done` this long, then `idle`. */
  done: 30 * SECOND,
  /** A finished subagent leaves after this long. */
  subagentLinger: 12 * SECOND,
  /** A closed session stays `offline` this long before it leaves. */
  offline: 15 * SECOND,
  /**
   * Working without any event for this long is `unknown`. Claude Code cuts commands off at ten minutes. A command in
   * the background that may never end counts as work for as long.
   */
  silent: 12 * MINUTE,
  /** A subagent that never came back is dropped after this long without events. */
  subagentExpiry: 30 * MINUTE,
  /** A session is forgotten after this long without events. */
  expiry: 60 * MINUTE,
  /** The same while somebody in it waits for the user, who may not have seen the question yet. */
  waitingExpiry: 4 * 60 * MINUTE,
  /** Activity of those who left stays readable, and their names stay reserved, this long. */
  memory: 10 * MINUTE,
  /**
   * After a pause of the service shorter than this the last known states are shown as they were. It covers a
   * restart, an update or a crash. In a longer one a turn may have ended or a question been answered unseen.
   */
  shortPause: 2 * MINUTE,
  /**
   * A request is reported before its window is open. A session seen waiting so soon after it may be waiting for
   * something else.
   */
  opening: 1.5 * SECOND,
} as const;

const DEPARTED_MOVES = 100;

interface SessionLog {
  /** Everything up to `settledAt`, folded for good. */
  settled: SessionFacts;
  settledAt: number;
  /** Newer events in order. They are folded again whenever an earlier one turns up. */
  recent: (HookEvent | Answered)[];
  facts: SessionFacts;
  /** When it was last seen waiting for the user from outside; `null` once it has been seen otherwise. */
  waitingAt: number | null;
}

/**
 * Turns the event stream into agents. Free of clocks, timers and I/O: the caller passes the time in, so the
 * service, the demo and the tests all run exactly this code.
 */
export class OfficeEngine {
  readonly #sessions = new Map<string, SessionLog>();
  readonly #personas = new Map<string, Persona>();

  /** Accepts events in any order and any number of times. */
  receive(event: HookEvent, now: number): void {
    const e = event.at > now ? { ...event, at: now } : event;
    let log = this.#sessions.get(e.session);
    if (!log) {
      const settled = emptySession();
      log = { settled, settledAt: 0, recent: [], facts: settled, waitingAt: null };
      this.#sessions.set(e.session, log);
    }
    this.#enter(e.session, log, e, now);
  }

  /**
   * Takes in what Claude Code said about its sessions when it was asked between `began` and `now`. That shows what no
   * event reports: the user has answered. Only a change away from `waiting` proves it, because a session is also busy
   * until the window of a request opens. True if there was such a change.
   */
  observe(statuses: ReadonlyMap<string, SessionStatus | undefined>, began: number, now: number): boolean {
    let changed = false;
    for (const [sessionId, status] of statuses) {
      const log = this.#sessions.get(sessionId);
      if (!log || !status) continue;
      const { waitingAt } = log;
      log.waitingAt = status === 'waiting' ? began : null;
      if (status === 'waiting' || waitingAt === null) continue;
      const asked = waitingAt - TIMING.opening;
      this.#enter(sessionId, log, { event: 'Answered', at: now, asked, idle: status === 'idle' }, now);
      changed = true;
    }
    return changed;
  }

  /** When the user was last asked for something that `observe` could find answered; `null` if nothing is open. */
  lastRequest(now: number): number | null {
    const open = [...this.#sessions]
      .filter(([sessionId]) => !sessionId.startsWith(SIMULATED))
      .flatMap(([, { facts }]) =>
        [...facts.agents]
          .filter(([id, agent]) => describe(facts, id, agent, now)?.status === 'waiting')
          .flatMap(([, { pending }]) => [...pending.values()]),
      );
    return open.length > 0 ? Math.max(...open) : null;
  }

  #enter(sessionId: string, log: SessionLog, e: HookEvent | Answered, now: number): void {
    if (e.at < log.settledAt || log.recent.some((other) => compare(other, e) === 0)) return;

    log.recent.push(e);
    log.recent.sort(compare);
    const firstRecent = log.recent.findIndex((other) => other.at >= now - TIMING.reorder);
    const old = log.recent.splice(0, firstRecent < 0 ? log.recent.length : firstRecent);
    if (old.length > 0) {
      log.settled = fold(log.settled, old);
      log.settledAt = old.at(-1)!.at;
    }
    forgetOldSubagents(log.settled, now);
    log.facts = fold(log.settled, log.recent);

    for (const id of log.facts.agents.keys()) {
      const key = agentKey(sessionId, id);
      if (!this.#personas.has(key)) {
        this.#personas.set(key, createPersona(key, this.#personas.values()));
      }
    }
  }

  snapshot(now: number): Snapshot {
    this.#forgetOldSessions(now);
    const agents: Agent[] = [];
    const moves: Move[] = [];
    for (const [sessionId, { facts }] of this.#sessions) {
      const persona = (id: string) => this.#personas.get(agentKey(sessionId, id))!;
      for (const [id, agent] of facts.agents) {
        const view = describe(facts, id, agent, now);
        if (!view) continue;
        agents.push({
          id: agentKey(sessionId, id),
          sessionId,
          parentId: id === MAIN ? null : sessionId,
          persona: persona(id),
          ...view,
          project: facts.project,
          title: facts.title,
          task: agent.task,
          type: agent.type,
          startedAt: agent.startedAt,
        });
      }
      for (const { at, agent, kind, file } of facts.moves) {
        // A subagent forgotten after a while takes its lines with it.
        if (!facts.agents.has(agent)) continue;
        const agentId = agentKey(sessionId, agent);
        const id = `${agentId}@${at}:${kind}`;
        moves.push({ id, at, agentId, persona: persona(agent), kind, file });
      }
    }
    agents.sort((a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : 1));
    moves.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
    const present = new Set(agents.map((agent) => agent.id));
    return {
      agents,
      moves: moves.filter((move, i) => i < DEPARTED_MOVES || present.has(move.agentId)),
    };
  }

  /** Everything needed to go on after a restart. */
  save(now: number): SavedOffice {
    this.#forgetOldSessions(now);
    const sessions = [...this.#sessions].map(([id, { facts }]) => ({
      ...facts,
      id,
      agents: [...facts.agents].map(([agent, { pending, ...rest }]) => ({
        ...rest,
        id: agent,
        persona: this.#personas.get(agentKey(id, agent))!,
        pending: [...pending].map(([tool, at]): [ReturnType<typeof withoutToolName>, number] => [
          withoutToolName(tool),
          at,
        ]),
      })),
      moves: facts.moves.filter(({ agent }) => facts.agents.has(agent)),
    }));
    return { format: 1, savedAt: now, sessions: sessions.sort((a, b) => b.lastAt - a.lastAt) };
  }

  /** Continues from `save`, in a new engine. All time rules go on as if it had never stopped. */
  restore({ savedAt, sessions }: SavedOffice, now: number): void {
    for (const { id: sessionId, agents, ...session } of sessions) {
      const facts: SessionFacts = { ...session, agents: new Map() };
      for (const { id, persona, pending, ...agent } of agents) {
        // Several tools may have become one and the same wait. The earliest is set last and stays.
        const waits = new Map(pending.sort((a, b) => b[1] - a[1]));
        facts.agents.set(id, { ...agent, pending: waits });
        this.#personas.set(agentKey(sessionId, id), persona);
      }
      if (now - savedAt >= TIMING.shortPause) doubt(facts, savedAt);
      forgetOldSubagents(facts, now);
      // The events themselves are gone, so one from before the pause cannot be told from a repetition.
      const log = { settled: facts, settledAt: facts.lastAt + 1, recent: [], facts, waitingAt: null };
      this.#sessions.set(sessionId, log);
    }
  }

  #forgetOldSessions(now: number): void {
    for (const [sessionId, { facts }] of this.#sessions) {
      const gone = facts.agents.get(MAIN)?.phase === 'gone';
      // Also when we are `unsure`: after a long pause of ours the question may still be open.
      const waits = [...facts.agents.values()].some((a) => a.pending.size > 0 || hasEndedAsking(a));
      const keep = gone ? TIMING.memory : waits ? TIMING.waitingExpiry : TIMING.expiry;
      if (now - facts.lastAt >= keep) this.#sessions.delete(sessionId);
    }
    for (const key of this.#personas.keys()) {
      const [sessionId, id = MAIN] = key.split('/') as [string, string?];
      if (!this.#sessions.get(sessionId)?.facts.agents.has(id)) this.#personas.delete(key);
    }
  }
}

const agentKey = (sessionId: string, id: string) => (id === MAIN ? sessionId : `${sessionId}/${id}`);

const ORDER: readonly string[] = EVENT_NAMES;

/** Zero only for the same event received twice. */
function compare(a: HookEvent | Answered, b: HookEvent | Answered): number {
  const byTime = a.at - b.at || ORDER.indexOf(a.event) - ORDER.indexOf(b.event);
  if (byTime !== 0) return byTime;
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  return x === y ? 0 : x < y ? -1 : 1;
}

function forgetOldSubagents(session: SessionFacts, now: number): void {
  for (const [id, agent] of session.agents) {
    if (id === MAIN || isAsking(agent)) continue;
    const keep = agent.phase === 'working' ? TIMING.subagentExpiry : TIMING.memory;
    if (now - agent.lastAt >= keep) session.agents.delete(id);
  }
}

/** Marks everybody who was busy when the service stopped at `stoppedAt`. */
function doubt(session: SessionFacts, stoppedAt: number): void {
  const busy = [...session.agents].filter(([id, agent]) => {
    const status = describe(session, id, agent, stoppedAt)?.status;
    return status === 'working' || status === 'waiting';
  });
  for (const [, agent] of busy) agent.unsure = true;
}

type View = Pick<Agent, 'status' | 'since' | 'doing' | 'file' | 'error'>;

/** What an agent looks like at `now`, or `null` if it is not in the office. */
function describe(session: SessionFacts, id: string, agent: AgentFacts, now: number): View | null {
  const view = (status: Status, since: number, more: Partial<View> = {}): View => ({
    status,
    since,
    doing: null,
    file: null,
    error: null,
    ...more,
  });

  if (agent.phase === 'gone') {
    // We never saw the session itself, only its end.
    if (agent.startedAt === agent.phaseAt) return null;
    return now - agent.phaseAt < TIMING.offline ? view('offline', agent.phaseAt) : null;
  }

  if (id !== MAIN) {
    const main = session.agents.get(MAIN)!;
    if (main.phase === 'gone' && now - main.phaseAt >= TIMING.offline) return null;
    const over = agent.endedAt !== null && agent.phase !== 'working';
    if (over && now - agent.endedAt! >= TIMING.subagentLinger) return null;
    if (!isAsking(agent) && now - agent.lastAt >= TIMING.subagentExpiry) return null;
  }
  if (agent.unsure) return view('unknown', agent.lastAt);

  const [asked] = [...agent.pending].sort((a, b) => a[1] - b[1]);
  if (asked) return view('waiting', asked[1], { doing: waitingFor(asked[0]) });
  if (hasEndedAsking(agent)) return view('waiting', agent.phaseAt, { doing: 'awaitingAnswer' });
  if (agent.phase === 'error') return view('error', agent.phaseAt, { error: agent.error });

  const team = id === MAIN ? [...session.agents].filter(([key]) => key !== MAIN) : [];
  const busy = team.map(([, sub]) => sub).filter((sub) => isBusy(sub, now));

  if (agent.phase === 'working') {
    const heardAt = Math.max(agent.lastAt, ...busy.map((sub) => sub.lastAt));
    if (now - heardAt >= TIMING.silent) return view('unknown', heardAt);
    const blocked = agent.doing === 'delegating' && busy.some((sub) => sub.foreground);
    return view('working', agent.turnAt, {
      doing: blocked ? 'awaitingAgents' : agent.doing,
      file: agent.file,
    });
  }
  // The turn is over, but Claude Code wakes the session up again when background subagents report back.
  if (busy.length > 0) return view('working', agent.turnAt, { doing: 'awaitingAgents' });

  if (agent.phase === 'done') {
    const { background } = agent;
    // Nothing reports the end of such work, except that the session goes on.
    if (background && now - agent.phaseAt < (mayNeverEnd(background) ? TIMING.silent : TIMING.expiry)) {
      return view('working', agent.turnAt, { doing: doingInBackground(background) });
    }
    const doneAt = Math.max(agent.phaseAt, ...team.map(([, sub]) => sub.endedAt ?? 0));
    return view(now - doneAt < TIMING.done ? 'done' : 'idle', doneAt);
  }
  return view('idle', agent.phaseAt);
}

const isAsking = (agent: AgentFacts) => agent.pending.size > 0 && !agent.unsure;

const isBusy = (agent: AgentFacts, now: number) =>
  isAsking(agent) ||
  (agent.phase === 'working' && !agent.unsure && now - agent.lastAt < TIMING.silent);
