import { useOffice, useReducedMotion, useTexts } from '../client';
import { MOTIONS, QUALITIES } from '../client/settings';
import { SETTINGS_BUTTON } from './closing';
import controls from './controls.module.css';
import { Icon } from './Icon';
import { LanguagePicker, ThemePicker } from './pickers';
import { Segmented } from './Segmented';
import styles from './Settings.module.css';
import { SHORTCUTS } from './shortcuts';
import { uiTexts } from './texts';
import { useAnswer } from './Updates';

/** A native popover: it closes with Escape or a click elsewhere and gives the focus back by itself. */
export function Settings() {
  const t = useTexts(uiTexts);
  const { quality, motion, labels, turning } = useOffice((state) => state.settings);
  const mode = useOffice((state) => state.mode);
  const service = useOffice((state) => state.service);
  const change = useOffice((state) => state.change);
  const still = useReducedMotion();
  const answer = useAnswer();
  return (
    <>
      <button
        id={SETTINGS_BUTTON}
        className={controls.icon}
        popoverTarget="settings"
        aria-label={t('settings')}
        title={t('settings')}
      >
        <Icon name="settings" />
      </button>
      <section id="settings" popover="auto" className={styles.sheet} aria-labelledby="settings-title">
        <header>
          <h2 id="settings-title">{t('settings')}</h2>
          <button
            className={controls.icon}
            popoverTarget="settings"
            popoverTargetAction="hide"
            aria-label={t('close')}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className={styles.pair}>
          <div>
            <p className={styles.name}>{t('theme.label')}</p>
            <ThemePicker />
          </div>
          <div>
            <p className={styles.name}>{t('language.label')}</p>
            <LanguagePicker />
          </div>
        </div>
        <div>
          <Segmented
            legend={t('quality.label')}
            legendShown
            value={quality}
            options={QUALITIES.map((id) => [id, t(`quality.${id}`)])}
            onChange={(id) => change({ quality: id })}
          />
          <p className={styles.hint}>{t('quality.hint')}</p>
        </div>
        <div>
          <Segmented
            legend={t('motion.label')}
            legendShown
            value={motion}
            options={MOTIONS.map((id) => [id, t(`motion.${id}`)])}
            onChange={(id) => change({ motion: id })}
          />
          <p className={styles.hint}>{t('motion.hint')}</p>
        </div>
        <div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={turning}
              onChange={(event) => change({ turning: event.target.checked })}
            />
            {t('turning.label')}
          </label>
          {turning && still && <p className={styles.hint}>{t('turning.still')}</p>}
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={labels}
              onChange={(event) => change({ labels: event.target.checked })}
            />
            {t('labels.label')}
          </label>
        </div>
        {mode === 'live' && service && (
          <div>
            <p className={styles.name}>{t('talk.label')}</p>
            <p className={styles.hint}>{t(service.chat ? 'talk.on' : 'talk.off')}</p>
          </div>
        )}
        {mode === 'live' && service?.updates && (
          <div>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={service.updates.allowed === true}
                onChange={(event) => void answer(event.target.checked)}
              />
              {t('updates.label')}
            </label>
            <p className={styles.hint}>{t('updates.hint')}</p>
          </div>
        )}
        {(['outside', 'inside'] as const).map((place) => (
          <div key={place}>
            <h3 className={styles.name}>{t(`keys.${place}`)}</h3>
            <dl className={styles.keys}>
              {SHORTCUTS[place].map(([keys, meaning]) => (
                <div key={meaning}>
                  <dt>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dt>
                  <dd>{t(meaning)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>
    </>
  );
}
