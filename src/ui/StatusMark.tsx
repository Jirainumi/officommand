import type { Status } from '../core/agent';
import styles from './StatusMark.module.css';

/** Every state has a shape of its own, so that it can be told apart without colour. */
const SHAPES: Record<Status, string> = {
  idle: 'M8 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7',
  working: 'M8 3a5 5 0 1 0 0 10a5 5 0 0 0 0-10',
  waiting: 'M8 4v5M8 11.8v.2',
  done: 'M3.5 8.5l3 3l6-7',
  error: 'M4 4l8 8M12 4l-8 8',
  offline: 'M8 3a5 5 0 1 0 0 10a5 5 0 0 0 0-10M4.5 11.5l7-7',
  unknown: 'M5.5 6c0-3.5 5-3.5 5-.5c0 2-2.5 2-2.5 4M8 12.3v.2',
};

export function StatusMark({ status }: { status: Status }) {
  return (
    <svg className={styles.mark} data-status={status} viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHAPES[status]} />
    </svg>
  );
}
