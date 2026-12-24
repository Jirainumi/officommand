import { useElapsed } from './words';

export function Elapsed({ since, className }: { since: number; className?: string }) {
  return (
    <time className={className} dateTime={new Date(since).toISOString()}>
      {useElapsed(since)}
    </time>
  );
}
