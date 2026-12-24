import { useTexts } from '../client';
import controls from './controls.module.css';
import { Icon } from './Icon';
import styles from './Notice.module.css';
import { showNotice, useNotice } from './showNotice';
import { uiTexts } from './texts';

export function Notice() {
  const t = useTexts(uiTexts);
  const text = useNotice((state) => state.text);
  return (
    <div role="status" className={styles.place}>
      {text && (
        <p className={styles.notice}>
          {t(text)}
          <button className={controls.icon} aria-label={t('close')} onClick={() => showNotice(null)}>
            <Icon name="close" />
          </button>
        </p>
      )}
    </div>
  );
}
