import { create } from 'zustand';
import type { FailureCode, UpdateFailure } from '../core/protocol';

type NoticeText =
  | 'camera.followNobody'
  | 'conversation.demo'
  | 'conversation.nothing'
  | 'conversation.failed'
  | 'update.installed'
  | `update.${UpdateFailure}`
  | `failure.${FailureCode}`;

const SHOWN_MS = 9_000;

/** One short message at the edge of the page, kept as a text key so that it follows the language. */
export const useNotice = create<{ text: NoticeText | null }>()(() => ({ text: null }));

let timer: ReturnType<typeof setTimeout> | undefined;
export function showNotice(text: NoticeText | null) {
  clearTimeout(timer);
  useNotice.setState({ text });
  if (text) timer = setTimeout(() => showNotice(null), SHOWN_MS);
}
