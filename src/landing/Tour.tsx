import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useOffice, useReducedMotion, useTexts } from '../client';
import type { Theme } from '../client/themes';
import type { Agent } from '../core/agent';
import { ConversationLink } from '../ui/ConversationLink';
import controls from '../ui/controls.module.css';
import { Elapsed } from '../ui/Elapsed';
import { Icon } from '../ui/Icon';
import { StatusMark } from '../ui/StatusMark';
import { uiTexts } from '../ui/texts';
import { useNames, useSummary } from '../ui/words';
import classic from './stills/classic.webp';
import leather from './stills/leather.webp';
import mediterranean from './stills/mediterranean.webp';
import night from './stills/night.webp';
import nordic from './stills/nordic.webp';
import pastel from './stills/pastel.webp';
import { castOf, shotOf, stillBox, STOPS, type Layout, type Stop } from './stops';
import { landingTexts } from './texts';
import { ThemeRooms } from './ThemeRooms';
import styles from './Tour.module.css';

const OfficeView = lazy(() =>
  // Not reached, for example because the service has stopped. The rest of the page does not need it.
  import('../office/OfficeView').catch(() => ({ default: NoOffice })),
);

/** The opening view with nobody in it, until the office itself is there. Taken with tools/stills. */
const STILLS: Record<Theme, string> = { night, leather, mediterranean, nordic, pastel, classic };

/** The first that fits. The style sheets change at the same sizes. */
const LAYOUTS = [
  ['low', matchMedia('(min-width: 640px) and (max-width: 1000px) and (max-height: 500px)')],
  ['narrow', matchMedia('(max-width: 860px)')],
  ['tall', matchMedia('(min-height: 900px) and (max-aspect-ratio: 5/4)')],
  ['middle', matchMedia('(max-width: 1250px)')],
] as const;
const layoutNow = (): Layout => LAYOUTS.find(([, query]) => query.matches)?.[0] ?? 'wide';
const watchLayout = (onChange: () => void) => {
  for (const [, query] of LAYOUTS) query.addEventListener('change', onChange);
  return () => {
    for (const [, query] of LAYOUTS) query.removeEventListener('change', onChange);
  };
};

/** The office stays where it is while the texts move on, and turns to whatever the present one is about. */
export function Tour() {
  const theme = useOffice((state) => state.settings.theme);
  // The theme the office was first drawn in. Later ones need no still.
  const [drawn, setDrawn] = useState<Theme | null>(null);
  const layout = useSyncExternalStore(watchLayout, layoutNow);
  const texts = useRef<HTMLDivElement>(null);
  const stop = useStop(texts, layout === 'narrow');
  const casts = useCasts();
  const cast = casts[stop];
  const [first] = cast;

  // The label of whoever the text is about also says what they are doing.
  const chosen = stop === 'free' ? null : (first?.id ?? null);
  useEffect(() => useOffice.getState().select(chosen), [chosen]);
  useEffect(() => {
    if (stop !== 'ask') useOffice.getState().closeChat();
  }, [stop]);

  const ids = cast.map(({ id }) => id).join(' ');
  const shot = useMemo(() => shotOf(stop, ids ? ids.split(' ') : [], layout), [stop, ids, layout]);

  return (
    <div className={styles.tour} data-stop={stop}>
      <div className={styles.held}>
        <Suspense fallback={null}>
          <OfficeView shot={shot} onDrawn={() => setDrawn(useOffice.getState().settings.theme)} />
        </Suspense>
        <img
          className={styles.picture}
          style={stillBox(layout)}
          src={STILLS[drawn ?? theme]}
          alt=""
          data-drawn={drawn !== null}
        />
      </div>
      <div ref={texts} className={styles.texts}>
        <Opening />
        <Halt id="waiting">
          <Waiting agent={casts.waiting[0]} />
        </Halt>
        <Halt id="team">
          <Team cast={casts.team} />
        </Halt>
        <Halt id="free">
          <Free />
        </Halt>
        <Halt id="screen" />
        <Halt id="ask">
          <Ask agent={casts.ask[0]} />
        </Halt>
      </div>
      <div className={styles.strip}>
        <Live />
        <ThemeRooms />
      </div>
    </div>
  );
}

function NoOffice() {
  return <p className={styles.missing}>{useTexts(landingTexts)('office.missing')}</p>;
}

/** The stop whose text crosses the middle of the room there is for texts. */
function useStop(texts: React.RefObject<HTMLElement | null>, below: boolean): Stop {
  const [stop, setStop] = useState<Stop>('opening');
  useEffect(() => {
    const line = below ? 68 : 55;
    const observer = new IntersectionObserver(
      (entries) => {
        const reached = entries.find(({ isIntersecting }) => isIntersecting);
        if (reached) setStop((reached.target as HTMLElement).dataset.stop as Stop);
      },
      { rootMargin: `-${line}% 0px -${100 - line}% 0px` },
    );
    for (const section of texts.current!.children) observer.observe(section);
    return () => observer.disconnect();
  }, [texts, below]);
  return stop;
}

/** Who every stop is about. The texts before and after the present one can be in sight too. */
function useCasts(): Record<Stop, Agent[]> {
  const agents = useOffice((state) => state.agents);
  const before = useRef<Partial<Record<Stop, Agent[]>>>({});
  const casts = Object.fromEntries(
    STOPS.map((stop) => [stop, castOf(stop, agents, (before.current[stop] ?? []).map(({ id }) => id))]),
  ) as Record<Stop, Agent[]>;
  useEffect(() => {
    before.current = casts;
  });
  return casts;
}

function Opening() {
  const t = useTexts(landingTexts);
  const still = useReducedMotion();
  return (
    <section className={styles.opening} data-stop={STOPS[0]}>
      <h1>
        {t('hero.title')}{' '}
        <span>{t('hero.command')}</span>
      </h1>
      <p>{t('hero.text')}</p>
      <div className={styles.actions}>
        <a className={controls.primary} href="/app/">
          {t('hero.open')}
        </a>
        <a className={controls.button} href="/app/?demo">
          {t('hero.demo')}
        </a>
      </div>
      <p className={styles.scope}>{t('hero.scope')}</p>
      <a
        className={styles.onward}
        href="#tour"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('tour')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
        }}
      >
        {t('hero.onward')}
        <Icon name="down" />
      </a>
    </section>
  );
}

function Halt({ id, children }: { id: Exclude<Stop, 'opening'>; children?: ReactNode }) {
  const t = useTexts(landingTexts);
  return (
    <section id={id === 'waiting' ? 'tour' : undefined} className={styles.halt} data-stop={id}>
      <h2>{t(`${id}.title`)}</h2>
      <p>{t(`${id}.text`)}</p>
      {children && <div className={styles.now}>{children}</div>}
    </section>
  );
}

/** The note as it looks in the program. */
function Waiting({ agent }: { agent: Agent | undefined }) {
  const t = useTexts(landingTexts);
  const ui = useTexts(uiTexts);
  const name = useNames()(agent);
  if (!agent) return <p>{t('waiting.nobody')}</p>;
  const asked =
    agent.doing === 'awaitingAnswer' || agent.doing === 'awaitingPlanReview'
      ? agent.doing
      : 'awaitingPermission';
  return (
    <div className={styles.note}>
      <strong>{ui(`note.${asked}`, { name })}</strong>
      <p>{[agent.project, agent.title].filter(Boolean).join(' · ')}</p>
      <ConversationLink agent={agent} look="primary" />
      <Elapsed since={agent.since} />
    </div>
  );
}

function Team({ cast }: { cast: Agent[] }) {
  const names = useNames();
  const summary = useSummary();
  return (
    <ul className={styles.team}>
      {cast.map((agent) => (
        <li key={agent.id} data-sub={agent.parentId !== null}>
          <StatusMark status={agent.status} />
          <strong>{names(agent)}</strong>
          <span>{summary(agent)}</span>
          {agent.task && <small>{agent.task}</small>}
        </li>
      ))}
    </ul>
  );
}

function Free() {
  const t = useTexts(landingTexts);
  const names = useNames();
  const free = useOffice((state) => state.agents).filter(({ status }) => status === 'idle');
  if (free.length === 0) return null;
  return (
    <p className={styles.free}>
      <StatusMark status="idle" />
      {t('free.now', { names: free.map(names).join(', ') })}
    </p>
  );
}

/** The answer appears above the agent's head, and here for whoever cannot see the office. */
function Ask({ agent }: { agent: Agent | undefined }) {
  const t = useTexts(landingTexts);
  const name = useNames()(agent);
  const chat = useOffice((state) => state.chat);
  const answer = chat && !chat.answering ? chat.lines.at(-1)?.text : '';
  const ask = () => {
    if (!agent) return;
    const { openChat, ask: send } = useOffice.getState();
    openChat(agent.id);
    void send(t('ask.question'));
  };
  return (
    <>
      {agent && (
        <button className={controls.primary} onClick={ask} disabled={chat?.answering}>
          {t('ask.button', { name })}
        </button>
      )}
      <p role="status" className={controls.unseen}>
        {answer}
      </p>
    </>
  );
}

/** What is going on in the office at this moment. */
function Live() {
  const t = useTexts(landingTexts);
  const count = (status: Agent['status']) => (state: { agents: Agent[] }) =>
    state.agents.filter((agent) => agent.status === status).length;
  const working = useOffice(count('working'));
  const waiting = useOffice(count('waiting'));
  return (
    <div className={styles.live}>
      <p>
        <span>
          <StatusMark status="working" />
          {t('live.working', { n: working })}
        </span>
        <span>
          <StatusMark status="waiting" />
          {t('live.waiting', { n: waiting })}
        </span>
      </p>
      <p>{t('live.demo')}</p>
    </div>
  );
}
