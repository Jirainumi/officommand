import { DOINGS, MILESTONES } from './activity';
import { ERROR_KINDS } from './event';
import { personaSchema } from './persona';
import { timestamp, z } from './schema';

export const STATUSES = [
  'idle',
  'working',
  'waiting',
  'done',
  'error',
  'offline',
  'unknown',
] as const;
export type Status = (typeof STATUSES)[number];

export const agentSchema = z.object({
  /** The session id for a main agent, `<session>/<agent>` for a subagent. */
  id: z.string(),
  sessionId: z.string(),
  /** The main agent of the same session, or `null` when this is the main agent. */
  parentId: z.string().nullable(),
  persona: personaSchema,
  status: z.enum(STATUSES),
  /** When the current status began. */
  since: timestamp,
  /** Set while `working` and `waiting`, otherwise `null`. */
  doing: z.enum(DOINGS).nullable(),
  /** File name behind `doing`, if the user allowed file names. */
  file: z.string().nullable(),
  project: z.string().nullable(),
  /** Name of the conversation; a subagent carries its parent's. `null` until a hook reports it. */
  title: z.string().nullable(),
  /** Subagents only: the short task description they were launched with. */
  task: z.string().nullable(),
  /** Subagents only: for example `Explore`. */
  type: z.string().nullable(),
  /** Set only while `status` is `error`. */
  error: z.enum(ERROR_KINDS).nullable(),
  startedAt: timestamp,
});
export type Agent = z.infer<typeof agentSchema>;

/** One line of the activity list. It carries the persona because the agent may have left already. */
export const moveSchema = z.object({
  id: z.string(),
  at: timestamp,
  agentId: z.string(),
  persona: personaSchema,
  kind: z.enum([...DOINGS, ...MILESTONES]),
  file: z.string().nullable(),
});
export type Move = z.infer<typeof moveSchema>;

export const snapshotSchema = z.object({
  /** Oldest first. */
  agents: z.array(agentSchema),
  /** Newest first. */
  moves: z.array(moveSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
