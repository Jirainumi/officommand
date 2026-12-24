import { useEffect, useRef, useState } from 'react';
import { useOffice, useTexts } from '../client';
import type { Chat as Conversation } from '../client/store';
import { MAX_QUESTION_LENGTH } from '../core/protocol';
import styles from './Chat.module.css';
import { closeChat } from './closing';
import controls from './controls.module.css';
import { Icon } from './Icon';
import { uiTexts } from './texts';
import { useNames } from './words';

const SUGGESTIONS = ['chat.what', 'chat.why', 'chat.next'] as const;

export function Chat({ chat }: { chat: Conversation }) {
  const t = useTexts(uiTexts);
  const names = useNames();
  const { agents, moves, mode, ask } = useOffice();
  const [draft, setDraft] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const agent = agents.find(({ id }) => id === chat.agentId);
  const parent = agents.find(({ id }) => id === agent?.parentId);
  // Whoever has left is still named in the activity.
  const name = names(agent ?? moves.find(({ agentId }) => agentId === chat.agentId));

  useEffect(() => {
    const element = log.current;
    // Before the first question the notice is read from its beginning.
    if (!element || chat.lines.length === 0) return;
    // Reports at once, and again when the keyboard of a phone takes its room.
    const observer = new ResizeObserver(() => element.scrollTo({ top: element.scrollHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [chat.lines, chat.failure]);

  const send = (question: string) => {
    if (!agent || chat.answering || !question.trim()) return;
    setDraft('');
    input.current?.focus();
    void ask(question);
  };

  return (
    <section className={styles.chat} aria-label={t('chat.with', { name })}>
      <header className={styles.head}>
        <h2>{t('chat.with', { name })}</h2>
        <button
          className={controls.icon}
          aria-label={t('chat.close')}
          title={t('chat.close')}
          onClick={closeChat}
        >
          <Icon name="close" />
        </button>
      </header>

      <div
        ref={log}
        className={styles.log}
        role="log"
        aria-label={t('chat.with', { name })}
        aria-busy={chat.answering}
      >
        <div className={styles.notice}>
          <p>{t(mode === 'demo' ? 'chat.noticeDemo' : 'chat.notice')}</p>
          {parent && <p>{t('chat.parentAnswers', { name: names(parent) })}</p>}
          <p>{t('chat.single')}</p>
        </div>
        {chat.lines.map((line, i) => (
          <p key={i} className={styles[line.from]}>
            <span className={controls.unseen}>
              {line.from === 'user' ? t('chat.you') : name}:{' '}
            </span>
            {line.text || t('chat.answering', { name })}
          </p>
        ))}
        {chat.failure && (
          <p role="alert" className={styles.failure}>
            {t(`failure.${chat.failure}`)}
          </p>
        )}
        {!agent && <p className={styles.failure}>{t('chat.gone')}</p>}
      </div>

      {chat.lines.length === 0 && agent && (
        <div className={styles.suggestions}>
          {SUGGESTIONS.map((key) => (
            <button key={key} className={controls.button} onClick={() => send(t(key))}>
              {t(key)}
            </button>
          ))}
        </div>
      )}
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={input}
          autoFocus
          rows={1}
          maxLength={MAX_QUESTION_LENGTH}
          disabled={!agent}
          aria-label={t('chat.placeholder', { name })}
          placeholder={t('chat.placeholder', { name })}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send(draft);
          }}
        />
        <button
          className={controls.primary}
          aria-label={t('chat.send')}
          title={t('chat.send')}
          disabled={!agent || chat.answering || !draft.trim()}
        >
          <Icon name="send" />
        </button>
      </form>
    </section>
  );
}
