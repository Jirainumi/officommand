import { useState } from 'react';
import { useOffice, useTexts } from '../client';
import type { Agent } from '../core/agent';
import { waitingAgents, waitKey } from './agents';
import { ConversationLink } from './ConversationLink';
import controls from './controls.module.css';
import { Elapsed } from './Elapsed';
import { Icon } from './Icon';
import styles from './Notes.module.css';
import { uiTexts } from './texts';
import { useNames } from './words';

/** With more than this many the office would disappear: then one note, and a second one with all the other names. */
const FITS = 2;

/**
 * Sticky notes on the window of the office for those who wait, the latest on top. They ignore every filter.
 * An agent can wait for hours, so the notes can be put aside until somebody else starts to wait.
 */
export function Notes({ onOpen }: { onOpen: (agentId: string) => void }) {
  const t = useTexts(uiTexts);
  const names = useNames();
  const [aside, setAside] = useState<string[]>([]);
  const all = waitingAgents(useOffice((state) => state.agents)).reverse();
  const waiting = all.filter((agent) => !aside.includes(waitKey(agent)));
  if (waiting.length === 0) return null;
  const shown = waiting.length > FITS ? 1 : FITS;
  return (
    <section className={styles.notes} aria-label={t('note.label')}>
      <div className={styles.stack}>
        {waiting.slice(0, shown).map((agent) => (
          <Note key={waitKey(agent)} agent={agent} onOpen={() => onOpen(agent.id)} />
        ))}
        {waiting.length > shown && (
          <p className={styles.more}>
            {t('note.more')}
            {waiting.slice(shown).map((agent) => (
              <button key={agent.id} onClick={() => onOpen(agent.id)}>
                {names(agent)}
              </button>
            ))}
          </p>
        )}
      </div>
      <button
        className={`${controls.icon} ${styles.aside}`}
        aria-label={t('note.aside')}
        title={t('note.asideHint')}
        onClick={() => setAside(all.map(waitKey))}
      >
        <Icon name="close" />
      </button>
    </section>
  );
}

function Note({ agent, onOpen }: { agent: Agent; onOpen: () => void }) {
  const t = useTexts(uiTexts);
  const name = useNames()(agent);
  const parent = useOffice((state) => state.agents.find(({ id }) => id === agent.parentId));
  const parentName = useNames()(parent);
  const asked =
    agent.doing === 'awaitingAnswer' || agent.doing === 'awaitingPlanReview'
      ? agent.doing
      : 'awaitingPermission';
  return (
    <article className={styles.note}>
      <h2>{t(`note.${asked}`, { name })}</h2>
      <p>
        {[agent.project, parent ? t('agent.subagentOf', { name: parentName }) : agent.title]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <Elapsed since={agent.since} className={styles.time} />
      <div>
        <ConversationLink agent={agent} look="primary" />
        <button className={`${controls.quiet} ${styles.show}`} onClick={onOpen}>
          {t('note.show')}
        </button>
      </div>
    </article>
  );
}
