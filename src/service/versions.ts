import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { isVersion } from '../core/version';
import { PROGRAM_FILES } from './bundle';
import { replace, writeWhole } from './disk';
import { UpdateProblem } from './release';

/** Holds every downloaded version in a folder named after it. */
export const VERSIONS_FOLDER = 'versions';
/** Says which of them runs. Written only after that version has answered. */
export const VERSION_FILE = 'version';

const UNFINISHED = '.part';
const TRIAL_MS = 30_000;

export const versionFolder = (dataFolder: string, version: string) => join(dataFolder, VERSIONS_FOLDER, version);

export const programIn = (folder: string) => join(folder, PROGRAM_FILES[0]);

/** The version that an update has put in place of the one in the project folder. */
export function recordedVersion(dataFolder: string): string | null {
  try {
    const version = readFileSync(join(dataFolder, VERSION_FILE), 'utf8').trim();
    return isVersion(version) ? version : null;
  } catch {
    return null;
  }
}

export const recordVersion = (dataFolder: string, version: string) => writeWhole(join(dataFolder, VERSION_FILE), `${version}\n`);

export const isComplete = (folder: string) => PROGRAM_FILES.every((file) => existsSync(join(folder, file)));

/** Unpacks beside the final place, so that a folder with the name of a version is always complete. */
export async function installVersion(dataFolder: string, version: string, files: Map<string, Buffer>): Promise<void> {
  const folder = versionFolder(dataFolder, version);
  try {
    for (const [path, content] of files) {
      const target = join(folder + UNFINISHED, path);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      // `wx`: on Windows two names can mean the same file.
      await writeFile(target, content, { flag: 'wx', flush: true });
    }
    await replace(folder + UNFINISHED, folder, 100);
  } catch {
    throw new UpdateProblem('notSaved');
  }
}

/** Starts it once in a way that changes nothing. */
export async function runsHere(dataFolder: string, version: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const program = programIn(versionFolder(dataFolder, version));
  try {
    const options = { env, timeout: TRIAL_MS, windowsHide: true };
    const { stdout } = await promisify(execFile)(process.execPath, [program, '--version'], options);
    return stdout.trim() === version;
  } catch {
    return false;
  }
}

/** Deletes all versions but one, and only what has a name of ours. What cannot be deleted now goes the next time. */
export function deleteVersions(dataFolder: string, keep: string | null): void {
  const folder = join(dataFolder, VERSIONS_FOLDER);
  let names: string[] = [];
  try {
    names = readdirSync(folder);
  } catch {
    // There is none yet.
  }
  for (const name of names) {
    if (name === keep || !isVersion(basename(name, UNFINISHED))) continue;
    try {
      rmSync(join(folder, name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      // Something still has a file of it open.
    }
  }
}
