import { useOffice, useTexts } from '../client';
import { Refusal } from '../client/source';
import type { Agent } from '../core/agent';
import controls from './controls.module.css';
import { conversationRoute, type ConversationRoute } from './conversation';
import { Icon } from './Icon';
import { showNotice } from './showNotice';
import { uiTexts } from './texts';
import { useNames } from './words';

/** Opening the app takes the focus away from the page; if we still have it after this long, nothing opened. */
const APP_OPENS_WITHIN_MS = 2_500;

interface Props {
  agent: Agent;
  /** `icon` is for lists, where the row already says whose conversation it is. */
  look: 'icon' | 'button' | 'primary';
}

export function ConversationLink({ agent, look }: Props) {
  const t = useTexts(uiTexts);
  const name = useNames()(agent);
  const mode = useOffice((state) => state.mode);
  const openConversation = useOffice((state) => state.openConversation);
  const route = conversationRoute(agent, mode, navigator.userAgent);
  if (!route) return null;

  const open = async (chosen: ConversationRoute) => {
    if (chosen.kind === 'demo') return showNotice('conversation.demo');
    if (chosen.kind === 'link') {
      setTimeout(() => document.hasFocus() && showNotice('conversation.nothing'), APP_OPENS_WITHIN_MS);
      return;
    }
    try {
      await openConversation(chosen.sessionId);
    } catch (error) {
      const code = error instanceof Refusal ? error.code : 'failed';
      const known = code === 'notInOffice' || code === 'unreachable' || code === 'tooMany';
      showNotice(known ? `failure.${code}` : 'conversation.failed');
    }
  };

  const label = look === 'icon' ? t('conversation.openFor', { name }) : undefined;
  const shared = {
    className: controls[look],
    onClick: () => void open(route),
    title: label,
    'aria-label': label,
  };
  const content = (
    <>
      {look !== 'icon' && t('conversation.open')}
      <Icon name="out" />
    </>
  );
  return route.kind === 'link' ? (
    <a href={route.href} {...shared}>
      {content}
    </a>
  ) : (
    <button {...shared}>{content}</button>
  );
}
