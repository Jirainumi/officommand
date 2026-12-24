import { useEffect, useRef, type ReactNode } from 'react';
import { useOffice, useTexts } from '../client';
import type { Agent } from '../core/agent';
import { Activity } from './Activity';
import { closeDetails, TALK_BUTTON } from './closing';
import { ConversationLink } from './ConversationLink';
import controls from './controls.module.css';
import styles from './Details.module.css';
import { Elapsed } from './Elapsed';
import { Icon } from './Icon';
import { StatusMark } from './StatusMark';
import { uiTexts } from './texts';
import { useClock, useNames, useSummary } from './words';

const MOVES_SHOWN = 8;

export function Details({ agent }: { agent: Agent }) {
  const t = useTexts(uiTexts);
  const names = useNames();
  const summary = useSummary();
  const clock = useClock();
  const { agents, moves, service, camera, chat, aim, leave, openChat } = useOffice();
  const heading = useRef<HTMLHeadingElement>(null);

  // Somebody steering the office with the keyboard keeps the focus there.
  useEffect(() => {
    if (document.activeElement?.tagName !== 'CANVAS') heading.current?.focus();
  }, [agent.id]);

  const parent = agents.find(({ id }) => id === agent.parentId);
  const subagents = agents.filter(({ parentId }) => parentId === agent.id);
  const view = (kind: 'follow' | 'eyes', stop: () => void) => {
    const active = camera.kind === kind && camera.agentId === agent.id;
    return {
      className: controls.button,
      'aria-pressed': active,
      onClick: () => (active ? stop() : aim({ kind, agentId: agent.id })),
    };
  };

  return (
    <section className={styles.details} aria-label={t('details.label', { name: names(agent) })}>
      <header className={styles.head}>
        <h2 ref={heading} tabIndex={-1}>
          {names(agent)}
        </h2>
        <button
          className={controls.icon}
          aria-label={t('details.close')}
          title={t('details.close')}
          onClick={closeDetails}
        >
          <Icon name="close" />
        </button>
      </header>

      <div className={styles.state} data-status={agent.status}>
        <p>
          <StatusMark status={agent.status} />
          <span>{summary(agent)}</span>
          <Elapsed since={agent.since} />
        </p>
        {agent.status === 'waiting' && <p>{t('details.waiting')}</p>}
        {agent.doing === 'awaitingPermission' && <p>{t('details.stillWaiting')}</p>}
        {agent.doing === 'awaitingAnswer' && <p>{t('details.untilAnswer')}</p>}
        {agent.status === 'unknown' && <p>{t('details.unknown')}</p>}
      </div>

      <div className={styles.actions}>
        <button
          className={controls.button}
          onClick={() => aim({ kind: 'focus', agentId: agent.id })}
        >
          <Icon name="focus" />
          {t('details.focus')}
        </button>
        <button {...view('follow', () => aim({ kind: 'free' }))}>
          <Icon name="follow" />
          {t('details.follow')}
        </button>
        <button {...view('eyes', leave)}>
          <Icon name="eyes" />
          {t('details.eyes')}
        </button>
        {service?.chat && (
          <button
            id={TALK_BUTTON}
            className={controls.button}
            aria-pressed={chat?.agentId === agent.id}
            onClick={() => openChat(agent.id)}
          >
            <Icon name="talk" />
            {t('details.talk')}
          </button>
        )}
      </div>

      <dl className={styles.facts}>
        {agent.task && <Fact label={t('details.task')}>{agent.task}</Fact>}
        {parent && (
          <Fact label={t('details.parent')}>
            <AgentButton agent={parent} />
          </Fact>
        )}
        <Fact label={t('details.conversation')}>
          {agent.title ?? <em>{t('details.conversationUnknown')}</em>}
          <ConversationLink agent={agent} look="button" />
        </Fact>
        <Fact label={t('details.project')}>{agent.project ?? t('project.unknown')}</Fact>
        {agent.type && <Fact label={t('details.type')}>{agent.type}</Fact>}
        {agent.file && <Fact label={t('details.file')}>{agent.file}</Fact>}
        <Fact label={t('details.arrived')}>
          {clock(agent.startedAt)}
        </Fact>
        {subagents.length > 0 && (
          <Fact label={t('details.subagents')}>
            <ul>
              {subagents.map((sub) => (
                <li key={sub.id}>
                  <AgentButton agent={sub} /> {summary(sub)}
                </li>
              ))}
            </ul>
          </Fact>
        )}
      </dl>

      <h3>{t('details.moves')}</h3>
      <Activity
        named={false}
        moves={moves.filter(({ agentId }) => agentId === agent.id).slice(0, MOVES_SHOWN)}
      />
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function AgentButton({ agent }: { agent: Agent }) {
  const select = useOffice((state) => state.select);
  return (
    <button className={styles.agent} onClick={() => select(agent.id)}>
      {useNames()(agent)}
    </button>
  );
}
