import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPOSITORY } from '../core/runtime';
import { VERSION } from '../core/version';
import { NEXT, programFiles } from '../service/fake-release';
import { programIn } from '../service/versions';
import { dataFolder, type DataFolder } from './data';
import { findNewer, isChangedCopy, isDownloaded } from './hand-over';

// Every look at a project starts Git.
vi.setConfig({ testTimeout: 30_000 });

let root: string;
let data: DataFolder;
let project: string;
let dist: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'officommand devir ğ-'));
  data = dataFolder({ OFFICOMMAND_DATA_DIR: join(root, 'data') });
  project = join(root, 'project');
  dist = join(project, 'dist');
  mkdirSync(dist, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

function install(version: string, recorded = version): string {
  const folder = join(data.versions, version);
  for (const [path, content] of Object.entries(programFiles())) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  writeFileSync(data.version, `${recorded}\n`);
  return folder;
}
const git = (...args: string[]) => {
  const options = { cwd: project, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: join(root, 'none') } } as const;
  execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...args], options);
};
/** A project as it is after `git clone`. */
function clone(): void {
  git('init', '--initial-branch=main');
  writeFileSync(join(project, 'a.txt'), 'a\n');
  writeFileSync(join(project, '.gitignore'), 'dist\n');
  git('add', '.');
  git('commit', '-m', 'one');
  git('init', '--bare', join(root, 'remote'));
  // Ours by name, but what is pushed stays here.
  git('remote', 'add', 'origin', `https://github.com/${REPOSITORY}.git`);
  git('config', 'remote.origin.pushurl', join(root, 'remote'));
  git('push', 'origin', 'main');
}

describe('the program in the project folder', () => {
  it('hands over to a newer version that an update has recorded', async () => {
    expect(await findNewer(data, dist)).toBeNull();
    const folder = install(NEXT);
    expect(await findNewer(data, dist)).toBe(programIn(folder));
  });

  it.each([VERSION, '0.0.1'])('runs itself when version %s is recorded', async (version) => {
    install(version);
    expect(await findNewer(data, dist)).toBeNull();
  });

  it('runs itself when what is recorded is no version, not there or not whole', async () => {
    install(NEXT, '99.2.0');
    expect(await findNewer(data, dist)).toBeNull();
    for (const text of ['', '../../x', `${NEXT}-beta`, 'latest']) {
      writeFileSync(data.version, text);
      expect(await findNewer(data, dist)).toBeNull();
    }
    for (const file of Object.keys(programFiles())) {
      const folder = install(NEXT);
      expect(await findNewer(data, dist)).not.toBeNull();
      rmSync(join(folder, file));
      expect(await findNewer(data, dist)).toBeNull();
    }
    // Put in place, but the switch did not get as far as recording it.
    install(NEXT);
    rmSync(data.version);
    expect(await findNewer(data, dist)).toBeNull();
  });

  it('is the only one that hands over, also when the data folder is reached another way', async () => {
    install(NEXT);
    install('99.2.0');
    const folder = join(data.versions, NEXT);
    expect(isDownloaded(data, folder)).toBe(true);
    expect(isDownloaded(data, dist)).toBe(false);
    expect(await findNewer(data, folder)).toBeNull();

    symlinkSync(data.dir, join(root, 'link'), 'junction');
    const linked = dataFolder({ OFFICOMMAND_DATA_DIR: join(root, 'link') });
    expect(isDownloaded(linked, folder)).toBe(true);
    unlinkSync(join(root, 'link'));
  });
});

describe('a copy of the project', () => {
  it('without Git counts as unchanged', async () => {
    expect(await isChangedCopy(project)).toBe(false);
  });

  it('is changed by edited files and by commits of its own, but not by new files or by being behind', async () => {
    clone();
    install(NEXT);
    expect(await isChangedCopy(project)).toBe(false);
    expect(await findNewer(data, dist)).not.toBeNull();
    writeFileSync(join(project, 'notes.txt'), 'x');
    expect(await isChangedCopy(project)).toBe(false);

    appendFileSync(join(project, 'a.txt'), 'b\n');
    expect(await isChangedCopy(project)).toBe(true);
    // Whatever an update has recorded, the user's own work runs.
    expect(await findNewer(data, dist)).toBeNull();
    git('commit', '-am', 'two');
    expect(await isChangedCopy(project)).toBe(true);
    git('push', 'origin', 'main');
    expect(await isChangedCopy(project)).toBe(false);
    git('reset', '--hard', 'HEAD~1');
    expect(await isChangedCopy(project)).toBe(false);
  });

  it('of a single version, as Git fetches it with --depth and --branch, is unchanged', async () => {
    clone();
    git('tag', 'v1.0.0');
    git('push', 'origin', 'v1.0.0');
    const address = pathToFileURL(join(root, 'remote')).href;
    const copy = join(root, 'copy');
    git('clone', '--depth', '1', '--branch', 'v1.0.0', address, copy);
    project = copy;
    git('remote', 'set-url', 'origin', `https://github.com/${REPOSITORY}.git`);
    expect(await isChangedCopy(copy)).toBe(false);
    appendFileSync(join(copy, 'a.txt'), 'b\n');
    git('commit', '-am', 'two');
    expect(await isChangedCopy(copy)).toBe(true);
  });

  it('is unchanged only when it comes from our repository', async () => {
    clone();
    for (const address of [
      `https://github.com/${REPOSITORY}`,
      'https://github.com/jirainumi/OFFICOMMAND.git',
      `https://somebody@github.com/${REPOSITORY}/`,
      `git@github.com:${REPOSITORY}.git`,
      `ssh://git@github.com/${REPOSITORY}.git`,
    ]) {
      git('remote', 'set-url', 'origin', address);
      expect(await isChangedCopy(project), address).toBe(false);
    }
    for (const address of [
      'https://github.com/somebody/officommand.git',
      `https://github.com/${REPOSITORY}-fork.git`,
      `https://example.com/${REPOSITORY}.git`,
      `https://example.com/x@github.com/${REPOSITORY}.git`,
      `https://github.com.example.com/${REPOSITORY}.git`,
      `git@example.com:${REPOSITORY}.git`,
      join(root, 'remote'),
    ]) {
      git('remote', 'set-url', 'origin', address);
      expect(await isChangedCopy(project), address).toBe(true);
    }
    git('remote', 'rename', 'origin', 'upstream');
    git('remote', 'set-url', 'upstream', `https://github.com/${REPOSITORY}.git`);
    expect(await isChangedCopy(project)).toBe(true);
  });

  it('counts as changed when Git cannot say', async () => {
    mkdirSync(join(project, '.git'));
    expect(await isChangedCopy(project)).toBe(true);
    rmSync(join(project, '.git'), { recursive: true });
    clone();
    const copy = join(root, 'copy');
    cpSync(project, copy, { recursive: true });
    const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH')!;
    vi.stubEnv(path, root);
    expect(await isChangedCopy(copy)).toBe(true);
    vi.unstubAllEnvs();
  });
});
