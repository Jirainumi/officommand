import { useTexts } from '../client';
import type { Move } from '../core/agent';
import { commonTexts } from '../i18n/texts';
import styles from './Activity.module.css';
import { uiTexts } from './texts';
import { useClock, useNames } from './words';

interface Props {
  moves: Move[];
  /** Left out where all lines are about the same agent. */
  named?: boolean;
}

/** What happened, newest first. */
export function Activity({ moves, named = true }: Props) {
  const t = useTexts(uiTexts);
  const common = useTexts(commonTexts);
  const names = useNames();
  const clock = useClock();
  if (moves.length === 0) return <p className={styles.empty}>{t('activity.empty')}</p>;
  return (
    <ol className={styles.moves}>
      {moves.map((move) => (
        <li key={move.id} data-kind={move.kind}>
          <time dateTime={new Date(move.at).toISOString()}>{clock(move.at)}</time>
          <p>
            {named && <strong>{names(move)}</strong>} {common(`does.${move.kind}`)}
            {move.file && <span className={styles.file}> {move.file}</span>}
          </p>
        </li>
      ))}
    </ol>
  );
}
