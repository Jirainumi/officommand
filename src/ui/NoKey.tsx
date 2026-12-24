import { useTexts } from '../client';
import { Command } from './Command';
import controls from './controls.module.css';
import { Logo } from './Logo';
import { switchMode } from './mode';
import styles from './NoConnection.module.css';
import { uiTexts } from './texts';

/** The service is there, but this browser was not let in yet. */
export function NoKey() {
  const t = useTexts(uiTexts);
  return (
    <main className={styles.screen}>
      <Logo lit={false} size={72} />
      <div role="alert">
        <h2>{t('locked.title')}</h2>
      </div>
      <p>{t('locked.why')}</p>
      <p>{t('locked.start')}</p>
      <Command>npm start</Command>
      <p>{t('locked.code')}</p>
      <Command>npm start -- --no-open</Command>
      <p className={styles.waiting}>{t('locked.waiting')}</p>
      <button className={controls.primary} onClick={() => switchMode('demo')}>
        {t('lost.demo')}
      </button>
    </main>
  );
}
