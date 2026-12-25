import { useOffice, useTexts } from '../client';
import { nextWaiting, waitingAgents } from './agents';
import controls from './controls.module.css';
import { toggleFullScreen, useFullScreen } from './fullScreen';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { switchMode } from './mode';
import { LanguagePicker, ThemePicker } from './pickers';
import { Segmented } from './Segmented';
import { Settings } from './Settings';
import { uiTexts } from './texts';
import styles from './TopBar.module.css';
import { Update } from './Updates';

export function TopBar() {
  const t = useTexts(uiTexts);
  const mode = useOffice((state) => state.mode);
  const select = useOffice((state) => state.select);
  const selectedId = useOffice((state) => state.selectedId);
  const connected = useOffice((state) => state.link === 'open');
  const agents = useOffice((state) => state.agents);
  const working = agents.filter((agent) => agent.status === 'working').length;
  const waiting = waitingAgents(agents);

  return (
    <header className={styles.bar}>
      <h1 className={styles.home}>
        <a href="/" aria-label={t('home.link')}>
          <Logo lit={waiting.length > 0} />
          <span>Officommand</span>
        </a>
      </h1>
      <Segmented
        legend={t('mode.label')}
        value={mode}
        options={[
          ['live', t('mode.live')],
          ['demo', t('mode.demo')],
        ]}
        onChange={switchMode}
      />
      <div className={styles.counts}>
        {connected && <span>{t('count.working', { count: working })}</span>}
        {waiting[0] && (
          <button className={styles.waiting} onClick={() => select(nextWaiting(agents, selectedId)!.id)}>
            {t('count.waiting', { count: waiting.length })}
          </button>
        )}
        <Update />
      </div>
      <div className={styles.tools}>
        <ThemePicker className={styles.theme} />
        <LanguagePicker className={styles.language} />
        {document.fullscreenEnabled && <FullScreen />}
        <Settings />
      </div>
    </header>
  );
}

function FullScreen() {
  const t = useTexts(uiTexts);
  const active = useFullScreen();
  const label = t(active ? 'fullscreen.leave' : 'fullscreen.enter');
  return (
    <button
      className={controls.icon}
      aria-label={label}
      aria-keyshortcuts="Shift+F"
      title={`${label} (Shift+F)`}
      onClick={toggleFullScreen}
    >
      <Icon name={active ? 'shrink' : 'enlarge'} />
    </button>
  );
}
