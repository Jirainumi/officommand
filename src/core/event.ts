import { BACKGROUND_KINDS, COMMAND_KINDS } from './activity';
import { ERROR_KINDS, EVENT_NAMES } from './event-names';
import { idSchema, text, timestamp, z } from './schema';

export * from './event-names';

/**
 * Everything the hook may send, and nothing else: unknown fields are an error, so a hook that leaks a new field
 * is refused by the service instead of being quietly accepted.
 */
export const hookEventSchema = z.strictObject({
  event: z.enum(EVENT_NAMES),
  /** When the hook process started, in epoch milliseconds. */
  at: timestamp,
  session: idSchema,
  /** `agent_id`: set only when the event happened inside a subagent. */
  agent: idSchema.optional(),
  /** `agent_type` of that subagent. */
  agentType: text(80).optional(),
  /** Name of the project folder, never its path. */
  project: text(120).optional(),
  /** `session_title`. */
  title: text(200).optional(),
  tool: text(120).optional(),
  command: z.enum(COMMAND_KINDS).optional(),
  /** File name without its folder. Sent only when the user turned it on. */
  file: text(120).optional(),
  /** Only for the Agent tool: the subagent being launched. `id` is known once the call returns. */
  spawn: z
    .strictObject({
      id: idSchema.optional(),
      type: text(80).optional(),
      task: text(200).optional(),
      /** The call has brought back the subagent's result. Left out for no, also when it only went to the background. */
      finished: z.literal(true).optional(),
    })
    .optional(),
  /**
   * The main agent has left something for the user to answer: a question at the end of the turn (`Stop`), or one that
   * a tool has put on the screen (`PostToolUse`). Left out for no.
   */
  asks: z.literal(true).optional(),
  /** Only for `Stop`: work that the main agent has left running and that ends by itself. Left out for none. */
  background: z.enum(BACKGROUND_KINDS).optional(),
  error: z.enum(ERROR_KINDS).optional(),
});
export type HookEvent = z.infer<typeof hookEventSchema>;
