import { useLayoutEffect, useRef } from 'react';
import { useOffice, useTexts } from '../../client';
import type { Agent, Status } from '../../core/agent';
import { personaName } from '../../core/persona';
import { commonTexts } from '../../i18n/texts';
import { useFonts } from '../scene/useFonts';
import type { World } from '../world';
import styles from './overlay.module.css';

/** States that need more than a colour. */
const SYMBOLS: Partial<Record<Status, string>> = { waiting: '?', done: '✓', error: '!', unknown: '…' };

/** Names above the heads. The scene moves them; React only fills them. `quiet` leaves only those who are waiting. */
export function Tags({ world, quiet = false }: { world: World; quiet?: boolean }) {
  const agents = useOffice((state) => state.agents);
  const visible = useOffice((state) => state.settings.labels);
  // Drawn again once the font is there: the labels are measured after every render.
  useFonts();
  return (
    <div className={styles.tags} aria-hidden="true">
      {agents.map((agent) => (
        <Tag key={agent.id} agent={agent} world={world} labelled={visible && (!quiet || agent.status === 'waiting')} />
      ))}
      <Bubble world={world} />
    </div>
  );
}

function Tag({ agent, world, labelled }: { agent: Agent; world: World; labelled: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const language = useOffice((state) => state.settings.language);
  const selected = useOffice((state) => state.selectedId === agent.id);
  const common = useTexts(commonTexts);
  const { id, status, doing } = agent;
  const symbol = SYMBOLS[status];
  const sign = symbol && <span className={styles.symbol}>{symbol}</span>;
  const name = personaName(agent.persona, language);

  useLayoutEffect(() => {
    const element = ref.current!;
    const { tags } = world;
    const { up = 0, small = false, body = null } = tags.get(id) ?? {};
    tags.set(id, { element, width: element.offsetWidth, height: element.offsetHeight, up, small, body });
  });
  useLayoutEffect(() => () => void world.tags.delete(id), [world, id]);

  // Without labels only what needs attention keeps its sign.
  const bare = !labelled && !selected;
  return (
    <div ref={ref} className={styles.tag} data-status={status} data-selected={selected} data-bare={bare}>
      {status === 'waiting' && sign}
      <span className={styles.pill}>
        {status !== 'waiting' && (sign ?? <i className={styles.dot} />)}
        <span className={styles.name}>{name}</span>
        {selected && <span className={styles.doing}>{common(doing ? `does.${doing}` : `status.${status}`)}</span>}
      </span>
    </div>
  );
}

const SHOWN = 240;

/** What the agent is answering, above their head. The panel has the whole text. */
function Bubble({ world }: { world: World }) {
  const line = useOffice((state) => state.chat?.lines.at(-1));
  if (line?.from !== 'agent') return null;
  const { text } = line;
  const cut = text.length > SHOWN ? `…${text.slice(text.indexOf(' ', text.length - SHOWN))}` : text;
  return (
    <div
      ref={(element) => {
        world.bubble = element;
      }}
      className={styles.bubble}
    >
      {cut || <span className={styles.typing} />}
    </div>
  );
}
