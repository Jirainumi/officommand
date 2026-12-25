import { useEffect, useState } from 'react';
import { useOffice, useTexts } from '../client';
import { Command } from './Command';
import controls from './controls.module.css';
import { Logo } from './Logo';
import { switchMode } from './mode';
import styles from './NoConnection.module.css';
import { uiTexts } from './texts';

/** Longer than an update takes, even when the old version has to come back. */
const RESTART_MS = 120_000;

export function NoConnection() {
  const t = useTexts(uiTexts);
  const known = useOffice((state) => state.service !== null);
  const restarting = useOffice(({ service }) => service?.updates?.step === 'restarting');
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), RESTART_MS);
    return () => clearTimeout(timer);
  }, []);
  if (restarting && !late) {
    return (
      <main className={styles.screen}>
        <Logo lit={false} size={72} />
        <div role="status">
          <h2>{t('restarting.title')}</h2>
          <p>{t('restarting.text')}</p>
        </div>
      </main>
    );
  }
  return (
    <main className={styles.screen}>
      <Logo lit={false} size={72} />
      <div role="alert">
        <h2>{t('lost.title')}</h2>
      </div>
      <p>{t('lost.start')}</p>
      <Command>npm start</Command>
      {!known && (
        <>
          <p>{t('lost.setup')}</p>
          <Command>npm run setup</Command>
        </>
      )}
      <p className={styles.waiting}>{t('lost.waiting')}</p>
      <button className={controls.primary} onClick={() => switchMode('demo')}>
        {t('lost.demo')}
      </button>
    </main>
  );
}
