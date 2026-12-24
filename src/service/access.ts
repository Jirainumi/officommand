import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** The only names of our own pages. Others can let a name of theirs point to this computer. */
export const isOwnHost = (host: string | undefined, port: number) =>
  host === `127.0.0.1:${port}` || host === `localhost:${port}`;
export const isOwnOrigin = (origin: string | undefined, port: number) =>
  origin?.startsWith('http://') === true && isOwnHost(origin.slice('http://'.length), port);

/** Takes the same time wherever the two differ, so that nobody can guess a secret piece by piece. */
export function isSame(given: string, expected: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Codes that let one browser in each, once and only for a while. Time is passed in. */
export function oneTimeCodes(most: number, lifetimeMs: number) {
  let open: { code: string; since: number }[] = [];
  const stillOpen = (now: number) => open.filter(({ since }) => now - since < lifetimeMs);
  return {
    /** When there are too many, the oldest makes room. */
    issue(now: number): string {
      const code = randomBytes(16).toString('base64url');
      open = [...stillOpen(now), { code, since: now }].slice(-most);
      return code;
    },
    use(given: string, now: number): boolean {
      const before = stillOpen(now);
      open = before.filter(({ code }) => !isSame(given, code));
      return open.length < before.length;
    },
  };
}
