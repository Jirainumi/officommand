import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import process from 'node:process';
import { setTimeout as wait } from 'node:timers/promises';
import { VERSION } from '../core/version';
import { noteFailure } from '../service/updates';
import { programIn, recordVersion, versionFolder } from '../service/versions';
import launcher from './autostart-launcher.mjs?raw';
import type { DataFolder } from './data';
import { isRunning, stopRunning, waitFor, whoIsThere } from './running';

/** The part of an update that replaces the running service. Only the service calls it, so the help does not list it. */
export const SWITCH = 'switch';
const START = ['start', '--no-open', '--no-code'];

/** The office that is running. */
interface Office {
  data: DataFolder;
  /** Folder of its program. */
  dist: string;
  port: number;
}

/** Starts the process that calls `switchTo`. */
export function beginSwitch(office: Office, version: string): void {
  writeFileSync(office.data.background, launcher, { mode: 0o600 });
  runInBackground(office, office.dist, SWITCH, version);
}

/**
 * Runs one of our programs without a window, apart from us. It has no console at all then. A console program that it
 * starts would open one, so everything the service starts has `windowsHide`.
 */
function runInBackground({ data, port }: Office, dist: string, ...args: string[]): ChildProcess {
  const child = spawn(process.execPath, [data.background, programIn(dist), ...args], {
    // Not in the project folder, which could not be moved as long as the office runs.
    cwd: homedir(),
    // What the running office has, whatever the settings say by now and wherever a relative path leads from there.
    env: { ...process.env, OFFICOMMAND_DATA_DIR: data.dir, OFFICOMMAND_PORT: String(port) },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {});
  child.unref();
  return child;
}
const isOver = ({ pid, exitCode, signalCode }: ChildProcess) =>
  pid === undefined || exitCode !== null || signalCode !== null;

export interface SwitchOptions extends Office {
  say: (line: string) => void;
  /** How long the new version may take to answer. */
  patience?: number;
  /** How long a version has to go on answering before it counts as running. */
  trial?: number;
  /** How long to try to bring the old version back. */
  retry?: number;
}

/**
 * Puts a downloaded version in place of the service that is running, or brings that one back. Runs in a process of its
 * own, with the code from before the update. Nothing is recorded until the new version has proved itself, so whenever
 * this ends too early the next start is one of the version from before.
 */
export async function switchTo(version: string, options: SwitchOptions): Promise<void> {
  const { data, port, say, patience = 45_000, trial = 5_000 } = options;
  say(`Version ${version} is to take over from ${VERSION}.`);
  let next: ChildProcess | undefined;
  try {
    await stopRunning(data, port);
    next = runInBackground(options, versionFolder(data.dir, version), ...START);
    let since = 0;
    for (const end = Date.now() + patience; (since || Date.now() < end) && !isOver(next); await wait(150)) {
      since = (await isRunning(data, port, version)) ? since || Date.now() : 0;
      if (!since || Date.now() - since < trial) continue;
      await recordVersion(data.dir, version);
      return say(`Version ${version} has taken over.`);
    }
    say(`Version ${version} did not start or did not stay.`);
  } catch (error) {
    say(`Version ${version} cannot take over. ${(error as Error).message}`);
  }
  next?.kill('SIGKILL');
  await waitFor(data, port, (occupant) => occupant !== 'us', 5_000);
  // The office matters more than the reason.
  await noteFailure(data.dir, 'notStarted').catch(() => {});
  await bringBack(options);
}

/** Starts the version from before. Whatever is in the way may go again, such as another program on the port. */
async function bringBack(options: SwitchOptions): Promise<void> {
  const { data, dist, port, say, trial = 5_000, retry = 60_000 } = options;
  say(`Version ${VERSION} comes back.`);
  let child: ChildProcess | undefined;
  let since = 0;
  let isTaken = false;
  for (const end = Date.now() + retry; Date.now() < end; await wait(500)) {
    const occupant = await whoIsThere(data, port);
    since = occupant === 'us' ? since || Date.now() : 0;
    if (since) {
      if (Date.now() - since >= trial) return;
    } else if (occupant === 'nobody') {
      // It ends like that only when it is told to, so somebody has stopped it by now.
      if (child?.exitCode === 0) return;
      if (!child || isOver(child)) child = runInBackground(options, dist, ...START);
    } else if (!isTaken) {
      isTaken = true;
      say(`Another program has taken port ${port}. Waiting for it to go.`);
    }
  }
  say(`Version ${VERSION} could not be started again. Start it with: npm start`);
}
