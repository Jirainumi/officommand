import type { Mode } from '../client/store';
import type { Agent } from '../core/agent';
import { conversationUrl } from '../core/protocol';

export type ConversationRoute =
  /** An ordinary link that the operating system hands to the Claude app. */
  | { kind: 'link'; href: string }
  /** The browser pane inside the Claude app blocks such links, so the local service opens the conversation. */
  | { kind: 'service'; sessionId: string }
  /** Demo agents have no conversation; the button says so. */
  | { kind: 'demo' };

/** `null` when there is nothing to open: subagents have no conversation of their own. */
export function conversationRoute(
  agent: Pick<Agent, 'sessionId' | 'parentId'>,
  mode: Mode,
  userAgent: string,
): ConversationRoute | null {
  if (agent.parentId !== null) return null;
  if (mode === 'demo') return { kind: 'demo' };
  const href = conversationUrl(agent.sessionId);
  if (!href) return null;
  return userAgent.includes('Claude/')
    ? { kind: 'service', sessionId: agent.sessionId }
    : { kind: 'link', href };
}
