import { useState } from 'react';
import { useOffice, useTexts } from '../client';
import type { Agent } from '../core/agent';
import { Activity } from './Activity';
import { AgentList } from './AgentList';
import { groupByProject, matches, movesFor, usableFilter, type Filter } from './agents';
import controls from './controls.module.css';
import { Icon } from './Icon';
import { Segmented } from './Segmented';
import styles from './Side.module.css';
import { uiTexts } from './texts';
import { UpdateQuestion } from './Updates';
import { useNames } from './words';

/** Agents or activity, both narrowed by the same filter. */
export function Side() {
  const t = useTexts(uiTexts);
  const [view, setView] = useState<'agents' | 'activity'>('agents');
  const [chosen, setFilter] = useState<Filter>(null);
  const agents = useOffice((state) => state.agents);
  const moves = useOffice((state) => state.moves);
  const select = useOffice((state) => state.select);
  const filter = usableFilter(chosen, agents);

  return (
    <aside className={styles.side} aria-label={t('side.label')}>
      <div className={styles.head}>
        <Segmented
          legend={t('view.label')}
          value={view}
          options={[
            ['agents', t('view.agents')],
            ['activity', t('view.activity')],
          ]}
          onChange={setView}
        />
        <FilterPicker agents={agents} filter={filter} onChange={setFilter} />
      </div>
      <div className={styles.scroll}>
        <UpdateQuestion />
        {view === 'agents' ? (
          <AgentList agents={agents.filter((agent) => matches(filter, agent))} onOpen={select} />
        ) : (
          <Activity moves={movesFor(filter, agents, moves)} />
        )}
      </div>
    </aside>
  );
}

interface FilterPickerProps {
  agents: Agent[];
  filter: Filter;
  onChange: (filter: Filter) => void;
}

/** One menu for both kinds of filter: every project, and inside it every session. */
function FilterPicker({ agents, filter, onChange }: FilterPickerProps) {
  const t = useTexts(uiTexts);
  const names = useNames();
  const option = (value: Filter, label: string) => (
    <option key={JSON.stringify(value)} value={JSON.stringify(value)}>
      {label}
    </option>
  );
  return (
    <span className={controls.picker}>
      <Icon name="filter" />
      <select
        aria-label={t('filter.label')}
        value={JSON.stringify(filter)}
        onChange={(event) => onChange(JSON.parse(event.target.value) as Filter)}
      >
        {option(null, t('filter.everybody'))}
        {groupByProject(agents).map(({ project, teams }) => {
          const label = project ?? t('project.unknown');
          return (
            <optgroup key={label} label={label}>
              {option(
                { by: 'project', project },
                project ? t('filter.project', { project }) : t('filter.noProject'),
              )}
              {teams.map(({ main }) =>
                option(
                  { by: 'session', id: main.sessionId },
                  main.title ?? t('filter.session', { name: names(main) }),
                ),
              )}
            </optgroup>
          );
        })}
      </select>
      <Icon name="open" />
    </span>
  );
}
