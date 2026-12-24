import { useOffice, useTexts } from '../client';
import type { Status } from '../core/agent';
import { TIMING } from '../core/engine';
import { DEFAULT_PORT } from '../core/runtime';
import { commonTexts, ROADMAP_LATER, ROADMAP_NEXT } from '../i18n/texts';
import { Command } from '../ui/Command';
import { StatusMark } from '../ui/StatusMark';
import { useNames } from '../ui/words';
import styles from './sections.module.css';
import { landingTexts } from './texts';

const SERVICE = `127.0.0.1:${DEFAULT_PORT}`;
const SILENT_MINUTES = TIMING.silent / 60_000;
const EXPIRY = { hours: TIMING.expiry / 3_600_000, waitingHours: TIMING.waitingExpiry / 3_600_000 };

/** Most important first: whoever waits, then the everyday states, then the rare ones. */
const STATES: Status[] = ['waiting', 'working', 'done', 'idle', 'error', 'unknown', 'offline'];

/** The key to the office above, with the names of those who are in each state while it is being read. */
export function States() {
  const t = useTexts(landingTexts);
  const common = useTexts(commonTexts);
  const names = useNames();
  const agents = useOffice((state) => state.agents);
  return (
    <section className={styles.states}>
      <h2>{t('states.title')}</h2>
      <p>{t('states.text')}</p>
      <table>
        <thead>
          <tr>
            <td colSpan={2} />
            <th scope="col">{t('states.now')}</th>
          </tr>
        </thead>
        <tbody>
          {STATES.map((status) => {
            const present = agents.filter((agent) => agent.status === status);
            return (
              <tr key={status} data-status={status}>
                <th scope="row" data-status={status}>
                  <StatusMark status={status} />
                  {common(`status.${status}`)}
                </th>
                <td>
                  {status === 'unknown'
                    ? t('states.unknown', { minutes: SILENT_MINUTES })
                    : t(`states.${status}`)}
                </td>
                <td data-nobody={present.length === 0}>
                  {present.map(names).join(', ') || t('states.nobody')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const ROOMS = ['claude', 'hook', 'service', 'browser'] as const;

/** A floor plan: the building is the computer, and what happens walks through its rooms. */
export function HowItWorks() {
  const t = useTexts(landingTexts);
  return (
    <section className={styles.how}>
      <h2>{t('how.title')}</h2>
      <figure>
        <figcaption>{t('how.computer')}</figcaption>
        <ol>
          {ROOMS.map((id) => (
            <li key={id}>
              <h3>{t(`how.${id}.title`)}</h3>
              <p>{t(`how.${id}.text`)}</p>
            </li>
          ))}
        </ol>
      </figure>
    </section>
  );
}

const KEPT = ['prompts', 'commands', 'files', 'tools', 'paths', 'errors'] as const;
/** The fields of `HookEvent` in `core/event.ts`, in words. */
const SENT = [
  'event',
  'ids',
  'project',
  'title',
  'tool',
  'command',
  'subagent',
  'error',
  'asks',
  'file',
] as const;

/** The hook is the wall between the two lists. */
export function Data() {
  const t = useTexts(landingTexts);
  return (
    <section id="data" className={styles.data}>
      <h2>{t('data.title')}</h2>
      <p>{t('data.text')}</p>
      <div className={styles.kept}>
        <h3>{t('data.kept')}</h3>
        <ul>
          {KEPT.map((id) => (
            <li key={id}>{t(`data.kept.${id}`)}</li>
          ))}
        </ul>
      </div>
      <div className={styles.sent}>
        <h3>{t('data.sent')}</h3>
        <ul>
          {SENT.map((id) => (
            <li key={id}>{t(`data.sent.${id}`)}</li>
          ))}
        </ul>
      </div>
      <div className={styles.rules}>
        <p>{t('data.service', { address: SERVICE })}</p>
        <p>{t('data.talk')}</p>
        <p>{t('data.saved')}</p>
      </div>
    </section>
  );
}

const STEPS = [
  ['npm install', 'install.packages'],
  ['npm run setup', 'install.setup'],
  ['npm start', 'install.start'],
] as const;

export function Install() {
  const t = useTexts(landingTexts);
  return (
    <section id="install" className={styles.install}>
      <h2>{t('install.title')}</h2>
      <p>{t('install.text')}</p>
      <ol>
        {STEPS.map(([command, text]) => (
          <li key={command}>
            <Command>{command}</Command>
            <p>
              {t(text)}
              {text === 'install.start' && ` ${t('install.address', { address: `http://${SERVICE}/app/` })}`}
            </p>
          </li>
        ))}
      </ol>
      <p>{t('install.systems')}</p>
      <div className={styles.restart}>
        <h3>{t('restart.title')}</h3>
        <p>
          {t('restart.text')} {t('restart.expiry', EXPIRY)}
        </p>
        <div>
          <Command>npm run autostart -- on</Command>
          <p>{t('install.autostart')}</p>
        </div>
      </div>
    </section>
  );
}

const QUESTIONS = [
  'tools',
  'tokens',
  'slow',
  'allowed',
  'name',
  'talk',
  'stop',
  'remove',
  'anthropic',
] as const;

export function Questions() {
  const t = useTexts(landingTexts);
  return (
    <section id="questions" className={styles.questions}>
      <h2>{t('questions.title')}</h2>
      <div>
        {QUESTIONS.map((id) => (
          <details key={id}>
            <summary>{t(`questions.${id}.q`)}</summary>
            <p>{t(`questions.${id}.a`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** The board that also hangs on the wall of the office. */
export function Roadmap() {
  const t = useTexts(landingTexts);
  const common = useTexts(commonTexts);
  return (
    <section id="roadmap" className={styles.roadmap}>
      <h2>{t('roadmap.title')}</h2>
      <p>{t('roadmap.text')}</p>
      <div>
        <h3>{t('roadmap.next')}</h3>
        <ul>
          {ROADMAP_NEXT.map((key) => (
            <li key={key}>{common(key)}</li>
          ))}
        </ul>
      </div>
      <div>
        <h3>{t('roadmap.later')}</h3>
        <ul>
          {ROADMAP_LATER.map((key) => (
            <li key={key}>{common(key)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
