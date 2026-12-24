import { snapshotSchema } from './agent';
import { LANGUAGES } from './language';
import { text, z } from './schema';

/**
 * The only message on the live socket, service to browser. It always carries the whole office, so a lost or
 * skipped message can never leave the browser out of step.
 */
export const serviceInfoSchema = z.object({
  version: z.string(),
  /** Whether the user turned on talking to agents, and this browser may use it. */
  chat: z.boolean(),
});
export type ServiceInfo = z.infer<typeof serviceInfoSchema>;

export const liveMessageSchema = snapshotSchema.extend({ service: serviceInfoSchema });
export type LiveMessage = z.infer<typeof liveMessageSchema>;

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

/** Address that opens a session in the Claude desktop app, or `null` when the id is not a real session's. */
export function conversationUrl(sessionId: string): string | null {
  return openConversationSchema.safeParse({ sessionId }).success
    ? `claude://resume?session=${sessionId}`
    : null;
}
