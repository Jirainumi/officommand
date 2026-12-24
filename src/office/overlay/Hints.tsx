import { useOffice, useTexts } from '../../client';
import { personaName } from '../../core/persona';
import { changeEyes, talk } from '../camera/visit';
import type { World } from '../world';
import { officeTexts } from '../texts';
import styles from './overlay.module.css';

/** The keys that work right now. Each hint is also a button, for touch screens. */
export function Hints({ world, facing }: { world: World; facing: string | null }) {
  const t = useTexts(officeTexts);
  const request = useOffice((state) => state.camera);
  const language = useOffice((state) => state.settings.language);
  const offersTalk = useOffice((state) => state.service?.chat ?? false);
  const leave = useOffice((state) => state.leave);
  const eyes = request.kind === 'eyes' ? request.agentId : null;
  const subject = useOffice((state) => state.agents.find(({ id }) => id === (eyes ?? facing)));
  if (request.kind !== 'walk' && !eyes) return null;

  const name = subject ? personaName(subject.persona, language) : '';
  const walk = () => world.walker.held.set('button', 'ahead');
  const stop = () => world.walker.held.delete('button');
  return (
    <>
      {!eyes && <div className={styles.aim} />}
      <div className={styles.hints}>
        {eyes ? (
          <strong className={styles.title}>{t('eyes.title', { name })}</strong>
        ) : (
          <button
            type="button"
            className={styles.forward}
            onPointerDown={walk}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            onContextMenu={(event) => event.preventDefault()}
          >
            {t('walk.forward')}
          </button>
        )}
        <div className={styles.row}>
          {subject && !eyes && (
            <button type="button" className={styles.offer} onClick={() => changeEyes(world)}>
              <kbd>V</kbd> {t('walk.eyes', { name })}
            </button>
          )}
          {subject && offersTalk && (
            <button type="button" className={styles.offer} onClick={() => talk(world)}>
              <kbd>E</kbd> {t('walk.talk')}
            </button>
          )}
          {!eyes && (
            <span className={styles.keys}>
              <kbd>W A S D</kbd> {t('walk.move')} <kbd>Shift</kbd> {t('walk.run')} <kbd>{t('walk.mouse')}</kbd>{' '}
              {t('walk.look')}
            </span>
          )}
          {eyes && (
            <button type="button" onClick={() => changeEyes(world)}>
              <kbd>V</kbd> {t('walk.back')}
            </button>
          )}
          <button type="button" onClick={leave}>
            <kbd>F</kbd> <kbd>Esc</kbd> {t('walk.leave')}
          </button>
        </div>
      </div>
    </>
  );
}
