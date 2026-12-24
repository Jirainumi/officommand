import { isInside, useOffice, useTexts, type CameraMove } from '../client';
import styles from './CameraBar.module.css';
import controls from './controls.module.css';
import { Icon } from './Icon';
import { showNotice } from './showNotice';
import { uiTexts } from './texts';

/** The sign on the key, and its name for `aria-keyshortcuts`. */
const KEYS: Record<CameraMove, [sign: string, name: string]> = {
  up: ['↑', 'ArrowUp'],
  left: ['←', 'ArrowLeft'],
  right: ['→', 'ArrowRight'],
  down: ['↓', 'ArrowDown'],
  farther: ['−', '-'],
  closer: ['+', 'Plus'],
  turnLeft: ['Q', 'Q'],
  turnRight: ['E', 'E'],
};

/** Everything the camera can do, for people without a wheel, a second button or the shortcuts in mind. */
export function CameraBar() {
  const t = useTexts(uiTexts);
  const camera = useOffice((state) => state.camera);
  const selectedId = useOffice((state) => state.selectedId);
  const { aim, nudge } = useOffice.getState();
  if (isInside(camera)) return null;

  const step = (move: CameraMove) => {
    const [sign, name] = KEYS[move];
    const label = t(`camera.${move}`);
    return (
      <button
        className={`${controls.icon} ${styles[move]}`}
        aria-label={label}
        aria-keyshortcuts={name}
        title={`${label} (${sign})`}
        onClick={() => nudge(move)}
      >
        <Icon name={move} />
      </button>
    );
  };
  const following = camera.kind === 'follow';
  const follow = () => {
    if (following) aim({ kind: 'free' });
    else if (selectedId) aim({ kind: 'follow', agentId: selectedId });
    else showNotice('camera.followNobody');
  };

  return (
    <div className={styles.bar} role="group" aria-label={t('camera.label')}>
      <div className={styles.pan}>
        {step('up')}
        {step('left')}
        <button
          className={`${controls.icon} ${styles.home}`}
          aria-label={t('camera.home')}
          aria-keyshortcuts="R"
          title={`${t('camera.home')} (R)`}
          onClick={() => aim({ kind: 'home' })}
        >
          <Icon name="home" />
        </button>
        {step('right')}
        {step('down')}
      </div>
      <div className={styles.view}>
        {step('farther')}
        {step('closer')}
        {step('turnLeft')}
        {step('turnRight')}
        {/* Not `disabled`: it could not explain itself to the keyboard and on touch screens. */}
        <button
          className={controls.icon}
          aria-label={t('camera.follow')}
          aria-pressed={following}
          aria-disabled={!following && !selectedId}
          title={t(following || selectedId ? 'camera.follow' : 'camera.followNobody')}
          onClick={follow}
        >
          <Icon name="follow" />
        </button>
        <button
          className={`${controls.button} ${styles.walk}`}
          aria-keyshortcuts="F"
          onClick={() => aim({ kind: 'walk' })}
        >
          <Icon name="walk" />
          <span>{t('camera.walk')}</span>
          <kbd aria-hidden="true">F</kbd>
        </button>
      </div>
    </div>
  );
}
