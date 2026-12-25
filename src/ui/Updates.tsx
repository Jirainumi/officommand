import { useState } from 'react';
import { useOffice, useTexts } from '../client';
import { Refusal } from '../client/source';
import type { FailureCode } from '../core/protocol';
import { releasePage } from '../core/runtime';
import { VERSION } from '../core/version';
import { SETTINGS_BUTTON, UPDATE_PANEL } from './closing';
import { Command } from './Command';
import controls from './controls.module.css';
import { Icon } from './Icon';
import settings from './Settings.module.css';
import { showNotice } from './showNotice';
import { uiTexts } from './texts';
import styles from './Updates.module.css';

const codeOf = (error: unknown): FailureCode => (error instanceof Refusal ? error.code : 'failed');

/** Tells the service whether to look for new versions. */
export function useAnswer() {
  const allowUpdates = useOffice((state) => state.allowUpdates);
  return async (allowed: boolean) => {
    try {
      await allowUpdates(allowed);
      return true;
    } catch (error) {
      showNotice(`failure.${codeOf(error)}`);
      return false;
    }
  };
}

/** Asked once, on top of the list, where it covers neither the office nor the notes of those who wait. */
export function UpdateQuestion() {
  const t = useTexts(uiTexts);
  const isOpen = useOffice((state) => state.link === 'open' && state.service?.updates?.allowed === null);
  const answer = useAnswer();
  if (!isOpen) return null;
  const choose = async (allowed: boolean) => {
    // The question is about to vanish. The settings are where the answer can be changed.
    if (await answer(allowed)) document.getElementById(SETTINGS_BUTTON)?.focus();
  };
  return (
    <section className={styles.question} aria-labelledby="update-question">
      <h2 id="update-question">{t('updates.question')}</h2>
      <p>{t('updates.what')}</p>
      <div>
        <button className={controls.button} onClick={() => void choose(true)}>
          {t('updates.yes')}
        </button>
        <button className={controls.button} onClick={() => void choose(false)}>
          {t('updates.no')}
        </button>
      </div>
    </section>
  );
}

const COMMANDS = ['npm run stop', 'git pull', 'npm run setup', 'npm start'];

/** Says that there is a new version. A native popover like the settings, with all there is to know about it. */
export function Update() {
  const t = useTexts(uiTexts);
  const updates = useOffice((state) => state.service?.updates);
  const update = useOffice((state) => state.update);
  const [refusal, setRefusal] = useState<FailureCode | null>(null);
  if (!updates?.offer) return null;
  const { offer, step, changed, failure } = updates;
  const { version } = offer;

  const begin = async () => {
    // Stays focusable, so that the focus has a place while the update goes on.
    if (step) return;
    setRefusal(null);
    try {
      await update(version);
    } catch (error) {
      const code = codeOf(error);
      // What is the matter then can be seen here already.
      if (code !== 'busy' && code !== 'disabled') setRefusal(code);
    }
  };

  return (
    <>
      <button className={`${controls.button} ${styles.out}`} popoverTarget={UPDATE_PANEL}>
        {t(step ? 'update.running' : 'update.out', { version })}
      </button>
      <section
        id={UPDATE_PANEL}
        popover="auto"
        className={`${settings.sheet} ${styles.panel}`}
        aria-labelledby="update-title"
      >
        <header>
          <h2 id="update-title">{t('update.title', { version })}</h2>
          <button
            className={controls.icon}
            popoverTarget={UPDATE_PANEL}
            popoverTargetAction="hide"
            aria-label={t('close')}
          >
            <Icon name="close" />
          </button>
        </header>
        <p className={styles.soft}>{t('update.current', { version: VERSION })}</p>
        <div>
          <h3 id="update-news" className={settings.name}>
            {t('update.news')}
          </h3>
          <div className={styles.notes} role="region" aria-labelledby="update-news" tabIndex={0}>
            {offer.notes || t('update.noNotes')}
          </div>
        </div>
        <a className={controls.button} href={releasePage(version)} target="_blank" rel="noreferrer">
          {t('update.page')}
          <Icon name="out" />
        </a>
        {changed ? (
          <>
            <p>{t('update.changed')}</p>
            <div className={styles.commands}>
              {COMMANDS.map((command) => (
                <Command key={command}>{command}</Command>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className={styles.soft}>{t('update.what')}</p>
            <p role="alert" className={styles.problem}>
              {refusal ? t(`failure.${refusal}`) : failure && t(`update.${failure}`)}
            </p>
            <div className={styles.choice}>
              <button className={controls.primary} aria-disabled={step !== null} onClick={() => void begin()}>
                {t(step ? `update.${step}` : 'update.start')}
              </button>
              {!step && (
                <button className={controls.button} popoverTarget={UPDATE_PANEL} popoverTargetAction="hide">
                  {t('update.later')}
                </button>
              )}
            </div>
            <p role="status" className={controls.unseen}>
              {step && t(`update.${step}`)}
            </p>
          </>
        )}
      </section>
    </>
  );
}
