import { useOffice, useTexts } from '../client';
import type { Agent } from '../core/agent';
import { groupByProject } from './agents';
import styles from './AgentList.module.css';
import { rowId } from './closing';
import { Command } from './Command';
import { ConversationLink } from './ConversationLink';
import { Elapsed } from './Elapsed';
import { StatusMark } from './StatusMark';
import { uiTexts } from './texts';
import { useNames, useSummary } from './words';

interface Props {
  agents: Agent[];
  onOpen: (agentId: string) => void;
}

export function AgentList({ agents, onOpen }: Props) {
  const t = useTexts(uiTexts);
  if (agents.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{t('agents.empty')}</p>
        <p>{t('agents.emptyHint')}</p>
        <p>{t('agents.emptyHooks')}</p>
        <Command>npm run hooks -- status</Command>
      </div>
    );
  }
  return groupByProject(agents).map(({ project, teams }) => (
    <section key={project ?? ''} className={styles.project}>
      <h2>{project ?? t('project.unknown')}</h2>
      <ul>
        {teams.map(({ main, subagents }) => (
          <li key={main.id}>
            <Row agent={main} onOpen={onOpen} />
            {subagents.length > 0 && (
              <ul className={styles.subagents}>
                {subagents.map((agent) => (
                  <li key={agent.id}>
                    <Row agent={agent} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  ));
}

function Row({ agent, onOpen }: { agent: Agent; onOpen: Props['onOpen'] }) {
  const names = useNames();
  const summary = useSummary();
  const selected = useOffice((state) => state.selectedId === agent.id);
  // People know their work by the conversation or the task, not by the name we made up for the agent.
  const about = agent.parentId === null ? agent.title : (agent.task ?? agent.type);
  return (
    <div className={styles.row} data-status={agent.status}>
      <button
        id={rowId(agent.id)}
        className={styles.open}
        aria-current={selected || undefined}
        onClick={() => onOpen(agent.id)}
      >
        <StatusMark status={agent.status} />
        <span className={styles.name}>{names(agent)}</span>
        <Elapsed since={agent.since} className={styles.time} />
        <span className={styles.summary}>{summary(agent)}</span>
        {about && <span className={styles.about}>{about}</span>}
      </button>
      <ConversationLink agent={agent} look="icon" />
    </div>
  );
}
