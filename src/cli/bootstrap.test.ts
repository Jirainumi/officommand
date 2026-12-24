import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

let root: string;
const BUILT = 'dist/cli/main.mjs';
const SOURCES = [
  ...['index.html', 'package.json', 'package-lock.json', 'tsconfig.json'],
  ...['vite.config.ts', 'vite.cli.config.ts', 'vite.hook.config.ts'],
  ...['src/ui/App.tsx', 'app/index.html', 'public/icon.svg', 'licenses/a@1.0.0.txt'],
];
const NO_SOURCES = ['src/ui/App.test.tsx', 'README.md'];

const age = (file: string, seconds: number) => utimesSync(join(root, file), seconds, seconds);

/** A project in which everything is older than the build. Its npm does nothing. */
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'officommand-bootstrap-'));
  for (const file of [...SOURCES, ...NO_SOURCES, BUILT, 'npm.mjs', 'node_modules/.package-lock.json', 'src/cli/bootstrap.mjs']) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), file.endsWith('lock.json') ? '{"packages":{}}' : file.endsWith('.json') ? '{}' : '');
  }
  writeFileSync(join(root, BUILT), `process.stdout.write('started')`);
  copyFileSync(join(import.meta.dirname, 'bootstrap.mjs'), join(root, 'src/cli/bootstrap.mjs'));
  for (const file of [...SOURCES, ...NO_SOURCES, 'src/cli/bootstrap.mjs']) age(file, 1_000);
  // Folders count too: their time changes when a file in them is added or removed.
  for (const folder of ['src/ui', 'src/cli']) age(folder, 1_000);
  age(BUILT, 2_000);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (command: string) => {
  const npm = join(root, 'npm.mjs');
  // Windows ignores the case of these names, and the tests may have inherited either.
  const env = { ...process.env, NPM_EXECPATH: npm, npm_execpath: npm };
  const { stdout, stderr } = spawnSync(process.execPath, [join(root, 'src/cli/bootstrap.mjs'), command], { encoding: 'utf8', env });
  return stdout + stderr;
};

it('builds again before the start when something that goes into the build is newer', () => {
  expect(run('start')).toBe('started');
  for (const file of [...SOURCES, ...NO_SOURCES]) {
    age(file, 3_000);
    expect([file, run('start')]).toEqual([file, SOURCES.includes(file) ? 'Building ...\nstarted' : 'started']);
    expect(run('stop')).toBe('started');
    age(file, 1_000);
  }
});
