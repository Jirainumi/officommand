import { get } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { isOurOffice, tellOffice, type Reply } from '../hook/office';
import { HEALTH, HEALTH_ROUTE, STOP_ROUTE } from '../service/server';
import { Problem, readToken, type DataFolder } from './data';

/** `foreign` is an Officommand that does not know the token in our data folder. */
export type Occupant = 'us' | 'foreign' | 'other' | 'nobody';

const PATIENCE_MS = 2_000;

/** Who answers on the port. */
export async function whoIsThere(data: DataFolder, port: number): Promise<Occupant> {
  const occupant = await new Promise<Occupant>((resolve) => {
    const req = get(`http://127.0.0.1:${port}${HEALTH_ROUTE}`, { timeout: PATIENCE_MS, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (chunk: string) => {
        body += chunk;
        if (body.length > 1_000) res.destroy();
      });
      res.on('close', () => resolve(body.includes(`"service":"${HEALTH.service}"`) ? 'us' : 'other'));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', ({ code }: NodeJS.ErrnoException) =>
      resolve(code === 'ECONNREFUSED' ? 'nobody' : 'other'),
    );
  });
  // Anybody can say that name.
  return occupant === 'us' && !(await isOurOffice(port, tokenIn(data), PATIENCE_MS)) ? 'foreign' : occupant;
}

export async function waitFor(data: DataFolder, port: number, whom: Occupant, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(150)) {
    if ((await whoIsThere(data, port)) === whom) return true;
  }
  return false;
}

/** Sends a message with the token, after making sure that our own office gets it. `null` when it does not. */
export const tell = (data: DataFolder, port: number, route: string, message: object): Promise<Reply | null> =>
  tellOffice(port, tokenIn(data), route, message, PATIENCE_MS);

/** Without a token of our own no office is ours. */
function tokenIn(data: DataFolder): string {
  try {
    return readToken(data);
  } catch {
    return '';
  }
}

export const foreignOffice = (data: DataFolder, port: number) =>
  `The Officommand on port ${port} is not the one of this data folder: ${data.dir}\n` +
  'It may belong to another account on this computer.';
export const STARTED_BEFORE_UPDATE =
  'If it is your own and was started before an update, press Ctrl+C in its window. Without a window, sign out and in again.';

/** Asks the service to save and stop. Never ends a process by force, so nobody else can be hit. */
export async function stopRunning(data: DataFolder, port: number): Promise<string> {
  const occupant = await whoIsThere(data, port);
  if (occupant === 'nobody') return 'Officommand is not running.';
  if (occupant === 'other') {
    return `Officommand is not running. Port ${port} belongs to another program, which was left alone.`;
  }
  if (occupant === 'foreign') {
    throw new Problem(`${foreignOffice(data, port)} It was left alone.\n${STARTED_BEFORE_UPDATE}`);
  }
  // No answer means that it ended in the meantime.
  await tell(data, port, STOP_ROUTE, {});
  // The port becomes free only after everything has been saved.
  if (!(await waitFor(data, port, 'nobody', 10_000))) throw new Problem('The office was asked to stop but is still running.');
  return 'Officommand was stopped.';
}
