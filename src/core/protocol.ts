import { snapshotSchema } from './agent';
import { LANGUAGES } from './language';
import { text, z } from './schema';

/**
 * Why an update did not happen: no connection, not the file that was announced, nothing for this computer, no room on
 * the disk, or it did not start and the version from before is back.
 */
export const UPDATE_FAILURES = ['offline', 'damaged', 'unsuitable', 'notSaved', 'notStarted'] as const;
export type UpdateFailure = (typeof UPDATE_FAILURES)[number];

const updatesSchema = z.object({
  /** Whether the service may look for new versions. `null` until the user has answered. */
  allowed: z.boolean().nullable(),
  /** The notes come from the internet: they are shown as plain text and as nothing else. */
  offer: z.object({ version: z.string(), notes: z.string() }).nullable(),
  /** The user has changed the program, so it is not replaced. */
  changed: z.boolean(),
  step: z.enum(['downloading', 'restarting']).nullable(),
  failure: z.enum(UPDATE_FAILURES).nullable(),
});
export type Updates = z.infer<typeof updatesSchema>;

/**
 * The only message on the live socket, service to browser. It always carries the whole office, so a lost or
 * skipped message can never leave the browser out of step.
 */
export const serviceInfoSchema = z.object({
  version: z.string(),
  /** Whether the user turned on talking to agents, and this browser may use it. */
  chat: z.boolean(),
  /** `null` where nothing can be updated: in the demo, and for a browser that is not on this computer. */
  updates: updatesSchema.nullable().default(null),
});
export type ServiceInfo = z.infer<typeof serviceInfoSchema>;

export const liveMessageSchema = snapshotSchema.extend({ service: serviceInfoSchema });
export type LiveMessage = z.infer<typeof liveMessageSchema>;
/** The part of the message that never changes its form, so that a page can also read it from a newer service. */
export const anyVersionSchema = z.object({ service: z.object({ version: z.string() }) });

/** Why a request could not be served. The HTTP body of every refusal is `{ "code": <one of these> }`. */
export const FAILURE_CODES = [
  'disabled',
  'forbidden',
  'notInOffice',
  'busy',
  'tooMany',
  'invalid',
  'timedOut',
  'claudeMissing',
  'unreachable',
  'failed',
] as const;
export type FailureCode = (typeof FAILURE_CODES)[number];
export const failureSchema = z.object({ code: z.enum(FAILURE_CODES) });

export const MAX_QUESTION_LENGTH = 500;

/**
 * POST ROUTES.chat. Every question stands alone: the copy of the session that answers it is thrown away.
 * A subagent has no session of its own, so its parent's session answers for it.
 */
export const chatRequestSchema = z.strictObject({
  agentId: z.string().min(1).max(260),
  question: text(MAX_QUESTION_LENGTH),
  language: z.enum(LANGUAGES),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** The answer streams back as one JSON object per line, ending with `end` or `failure`. */
export const chatEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('end') }),
  z.object({ type: z.literal('failure'), code: z.enum(FAILURE_CODES) }),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;

/** POST ROUTES.openConversation. Answers 204, or a refusal. */
export const openConversationSchema = z.strictObject({ sessionId: z.uuid() });

/** POST ROUTES.enter: the one-time code from the address, for the key that all browsers of this office share. */
export const enterSchema = z.strictObject({ code: z.string().regex(/^[\w-]{22}$/) });
export const enteredSchema = z.object({ key: z.string().regex(/^[\w-]{43}$/) });
/** What POST ROUTES.proof answers. */
export const provenSchema = z.object({ proof: z.string().regex(/^[\w-]{43}$/) });

/** POST ROUTES.allowUpdates. Answers 204, or a refusal. */
export const allowUpdatesSchema = z.strictObject({ allowed: z.boolean() });
/** POST ROUTES.update: the version the user has seen. Answers 202, or a refusal. The rest is in the live message. */
export const updateSchema = z.strictObject({ version: z.string().max(20) });

/** Address that opens a session in the Claude desktop app, or `null` when the id is not a real session's. */
export function conversationUrl(sessionId: string): string | null {
  return openConversationSchema.safeParse({ sessionId }).success
    ? `claude://resume?session=${sessionId}`
    : null;
}
