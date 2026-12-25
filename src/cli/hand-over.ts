import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { REPOSITORY } from '../core/runtime';
import { isNewer, VERSION } from '../core/version';
import { isComplete, programIn, recordedVersion, versionFolder } from '../service/versions';
import type { DataFolder } from './data';

/** The variable that tells a downloaded version where the program in the project folder is. */
export const PROJECT_PROGRAM = 'OFFICOMMAND_PROGRAM';

const GIT_MS = 10_000;
/** Our repository, in the forms in which Git may know its address. */
const OURS = new RegExp(`^(https://([^/@]+@)?|(ssh://)?git@)github\\.com[:/]${REPOSITORY}(\\.git)?/?$`, 'i');

/** Whether the program in this folder came with an update. */
export function isDownloaded(data: DataFolder, dist: string): boolean {
  const real = realpathSync.native;
  return existsSync(data.versions) && real(dirname(dist)) === real(data.versions);
}

/**
 * The program that an update has put in place of the one in `dist`. `null` when `dist` is to run itself, which is always
 * right when something about the other one is not as it should be.
 */
export async function findNewer(data: DataFolder, dist: string): Promise<string | null> {
  // Only the project folder hands over, so nothing can go round in circles.
  if (isDownloaded(data, dist)) return null;
  const version = recordedVersion(data.dir);
  if (!version || !isNewer(version, VERSION)) return null;
  const folder = versionFolder(data.dir, version);
  if (!isComplete(folder) || (await isChangedCopy(dirname(dist)))) return null;
  return programIn(folder);
}

/** Whether the project was downloaded with Git and may hold work of the user, which no update may put aside. */
export async function isChangedCopy(project: string): Promise<boolean> {
  if (!existsSync(join(project, '.git'))) return false;
  const git = async (...args: string[]) => {
    const options = { cwd: project, timeout: GIT_MS, windowsHide: true };
    // Without locks, so that we never stand in the way of what the user does with Git just now.
    return (await promisify(execFile)('git', ['--no-optional-locks', ...args], options)).stdout.trim();
  };
  try {
    const [origin, ...found] = await Promise.all([
      git('remote', 'get-url', 'origin'),
      git('status', '--porcelain', '--untracked-files=no'),
      // Whoever has fetched a single version has its tag but no branch.
      git('rev-list', '--max-count=1', 'HEAD', '--not', '--remotes', '--tags'),
    ]);
    return !OURS.test(origin) || found.some(Boolean);
  } catch {
    // Without an answer the copy may well be changed.
    return true;
  }
}
