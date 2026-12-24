import { useOffice, useTexts } from '../client';
import { Command } from './Command';
import controls from './controls.module.css';
import { Logo } from './Logo';
import { switchMode } from './mode';
import styles from './NoConnection.module.css';
import { uiTexts } from './texts';

export function NoConnection() {
  const t = useTexts(uiTexts);
  const known = useOffice((state) => state.service !== null);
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
