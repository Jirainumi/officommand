import type { ChatRequest, FailureCode, LiveMessage } from '../core/protocol';

/**
 * `lost` stays until the connection is back; the source keeps trying on its own. `locked` means that the service is
 * there but this browser has no key for it; it stays until a key arrives or ours is accepted.
 */
export type Link = 'connecting' | 'open' | 'lost' | 'locked';

/** Whether a page of its own stands in place of the office. */
export const isAway = (link: Link) => link === 'lost' || link === 'locked';

export interface Sink {
  link(link: Link): void;
  office(message: LiveMessage): void;
}

/** Where agents come from: the local service, or the demo. */
export interface Source {
  /** Starts delivering and returns the way to stop. */
  open(sink: Sink): () => void;
  /** Resolves when the answer is complete. Rejects with a `Refusal`. */
  ask(request: ChatRequest, onText: (text: string) => void, signal: AbortSignal): Promise<void>;
  /** Opens a session in the Claude desktop app through the service. Rejects with a `Refusal`. */
  openConversation(sessionId: string): Promise<void>;
  /** The user's answer whether to look for new versions. Rejects with a `Refusal`. */
  allowUpdates(allowed: boolean): Promise<void>;
  /** Resolves when the update has begun; the live message tells the rest. Rejects with a `Refusal`. */
  update(version: string): Promise<void>;
}

export class Refusal extends Error {
  readonly code: FailureCode;
  constructor(code: FailureCode) {
    super(code);
    this.code = code;
  }
}
