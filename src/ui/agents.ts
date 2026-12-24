import type { Agent, Move } from '../core/agent';

/** `null` shows everybody. */
export type Filter = { by: 'project'; project: string | null } | { by: 'session'; id: string } | null;

export interface Team {
  main: Agent;
  subagents: Agent[];
}

export interface ProjectGroup {
  project: string | null;
  teams: Team[];
}

const isWaiting = (agent: Agent) => agent.status === 'waiting';
/** Keeps the given order, which is oldest first, so that rows do not jump around for smaller reasons. */
const waitingFirst = <T>(items: T[], waits: (item: T) => boolean) => [
  ...items.filter(waits),
  ...items.filter((item) => !waits(item)),
];
const teamWaits = ({ main, subagents }: Team) => isWaiting(main) || subagents.some(isWaiting);

export function groupByProject(agents: Agent[]): ProjectGroup[] {
  const present = new Set(agents.map((agent) => agent.id));
  const groups = new Map<string | null, Team[]>();
  for (const main of agents) {
    if (main.parentId !== null && present.has(main.parentId)) continue;
    const subagents = agents.filter((agent) => agent.parentId === main.id);
    const teams = groups.get(main.project) ?? [];
    teams.push({ main, subagents: waitingFirst(subagents, isWaiting) });
    groups.set(main.project, teams);
  }
  return waitingFirst(
    [...groups].map(([project, teams]) => ({ project, teams: waitingFirst(teams, teamWaits) })),
    ({ teams }) => teams.some(teamWaits),
  );
}

/** Who has been waiting for the user the longest comes first. */
export const waitingAgents = (agents: Agent[]) =>
  agents.filter(isWaiting).sort((a, b) => a.since - b.since);

/** One after the other, round and round. */
export const nextWaiting = (agents: Agent[], selectedId: string | null) => {
  const waiting = waitingAgents(agents);
  return waiting[(waiting.findIndex(({ id }) => id === selectedId) + 1) % waiting.length];
};

/** Tells one wait from the next one of the same agent. */
export const waitKey = ({ id, since }: Agent) => `${id} ${since}`;

export function matches(filter: Filter, agent: Agent): boolean {
  if (!filter) return true;
  return filter.by === 'project' ? agent.project === filter.project : agent.sessionId === filter.id;
}

/** A filter whose project or session has left the office would hide everybody for no visible reason. */
export const usableFilter = (filter: Filter, agents: Agent[]): Filter =>
  agents.some((agent) => matches(filter, agent)) ? filter : null;

/** Moves name only their agent. The session is part of that id, so agents who have left are still found by it. */
export function movesFor(filter: Filter, agents: Agent[], moves: Move[]): Move[] {
  if (!filter) return moves;
  const sessions = new Set(agents.filter((a) => matches(filter, a)).map((a) => a.sessionId));
  return moves.filter((move) => sessions.has(move.agentId.split('/')[0]!));
}
