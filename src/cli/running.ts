import { get } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { HEALTH, HEALTH_ROUTE, STOP_ROUTE } from '../service/server';
import { Problem, readToken, type DataFolder } from './data';

export type Occupant = 'us' | 'other' | 'nobody';

/** Who answers on the port. */
export function whoIsThere(port: number): Promise<Occupant> {
  return new Promise((resolve) => {
    const req = get(`http://127.0.0.1:${port}${HEALTH_ROUTE}`, { timeout: 2_000, agent: false }, (res) => {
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
}

export async function waitFor(port: number, whom: Occupant, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(150)) {
    if ((await whoIsThere(port)) === whom) return true;
  }
  return false;
}

/** Asks the service to save and stop. Never ends a process by force, so nobody else can be hit. */
export async function stopRunning(data: DataFolder, port: number): Promise<string> {
  const occupant = await whoIsThere(port);
  if (occupant === 'nobody') return 'Officommand is not running.';
  if (occupant === 'other') {
    return `Officommand is not running. Port ${port} belongs to another program, which was left alone.`;
  }

  let token = '';
  try {
    token = readToken(data);
  } catch {
    // Refused below, like any wrong token.
  }
  // No answer means that it ended in the meantime.
  const { status } = await fetch(`http://127.0.0.1:${port}${STOP_ROUTE}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: '{}',
  }).catch(() => ({ status: 204 }));
  if (status === 403) {
    throw new Problem(
      `The office on port ${port} was started with another data folder and does not obey this one: ${data.dir}`,
    );
  }
  if (status !== 204) {
    throw new Problem(
      'The office that is running does not know this command, probably because it was started before an update.\n' +
        'Press Ctrl+C in the window it runs in.',
    );
  }
  // The port becomes free only after everything has been saved.
  if (!(await waitFor(port, 'nobody', 10_000))) throw new Problem('The office was asked to stop but is still running.');
  return 'Officommand was stopped.';
}
