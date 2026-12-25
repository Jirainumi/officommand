import { lazy, Suspense, useEffect } from 'react';
import { useOffice, useTexts } from '../client';
import { isAway } from '../client/source';
import { waitingAgents } from './agents';
import styles from './App.module.css';
import { CameraBar } from './CameraBar';
import { Chat } from './Chat';
import controls from './controls.module.css';
import { Details } from './Details';
import { NoConnection } from './NoConnection';
import { NoKey } from './NoKey';
import { Notes } from './Notes';
import { Notice } from './Notice';
import { Side } from './Side';
import { uiTexts } from './texts';
import { TopBar } from './TopBar';
import { usePage } from './usePage';
import { useShortcuts } from './useShortcuts';
import { useNewVersion } from './useNewVersion';
import { useNames } from './words';

const OfficeView = lazy(() => import('../office/OfficeView'));

export function App() {
  const t = useTexts(uiTexts);
  const names = useNames();
  const link = useOffice((state) => state.link);
  const agents = useOffice((state) => state.agents);
  const selectedId = useOffice((state) => state.selectedId);
  const chat = useOffice((state) => state.chat);
  const theme = useOffice((state) => state.settings.theme);
  const selected = agents.find(({ id }) => id === selectedId);
  const waiting = waitingAgents(agents);

  useShortcuts();
  useNewVersion();
  usePage(waiting.length > 0 ? t('page.waiting', { count: waiting.length }) : 'Officommand');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  // The lit window in the logo is a signal in the browser tab as well.
  const quiet = waiting.length === 0;
  useEffect(() => {
    document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href = quiet
      ? '/icon-quiet.svg'
      : '/icon.svg';
  }, [quiet]);

  return (
    <div className={styles.app}>
      <TopBar />
      {link === 'lost' && <NoConnection />}
      {link === 'locked' && <NoKey />}
      <div
        className={styles.body}
        data-panel={Boolean(selected ?? chat)}
        data-chat={chat !== null}
        data-away={isAway(link)}
      >
        <Side />
        <Stage />
        {(selected ?? chat) && (
          <div className={styles.panel}>
            {selected && <Details agent={selected} />}
            {chat && <Chat key={chat.agentId} chat={chat} />}
          </div>
        )}
      </div>
      <Notice />
      <p aria-live="polite" className={controls.unseen}>
        {waiting.length > 0 && `${t('note.label')}: ${waiting.map(names).join(', ')}`}
      </p>
    </div>
  );
}

/** The office with what belongs on its window. */
function Stage() {
  const t = useTexts(uiTexts);
  const mode = useOffice((state) => state.mode);
  const link = useOffice((state) => state.link);
  const select = useOffice((state) => state.select);
  return (
    <main className={styles.office} aria-label={t('office.label')}>
      <Suspense fallback={<p className={styles.loading}>{t('office.loading')}</p>}>
        <OfficeView />
      </Suspense>
      <Notes onOpen={select} />
      {link === 'connecting' && <p className={styles.loading}>{t('link.connecting')}</p>}
      <div className={styles.sill}>
        {mode === 'demo' && <p className={styles.demo}>{t('demo.tag')}</p>}
        <CameraBar />
      </div>
    </main>
  );
}
