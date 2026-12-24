// Runs before anything is built or installed, so it uses nothing but Node.js itself.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const built = join(root, 'dist', 'cli', 'main.mjs');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 19)) {
  fail(`Officommand needs Node.js 20.19 or newer. This is ${process.versions.node}.`);
}

if (!packagesAreInstalled()) {
  step('Installing the packages', ['ci', '--include=dev', '--no-audit', '--no-fund']);
}
// Stopping must not depend on a build, and a build would pull the pages away from the office that is still running.
const upToDate = () => process.argv[2] === 'stop' || newestSource() <= statSync(built).mtimeMs;
if (!existsSync(built) || !upToDate()) {
  step('Building', ['run', 'build', '--silent']);
}
await import(pathToFileURL(built).href);

/** Compares what npm has installed with what package-lock.json asks for. */
function packagesAreInstalled() {
  const packages = (file) => JSON.parse(readFileSync(join(root, file), 'utf8')).packages;
  try {
    const installed = packages('node_modules/.package-lock.json');
    return Object.entries(packages('package-lock.json')).every(
      ([path, { version, optional }]) =>
        path === '' || (installed[path] ? installed[path].version === version : optional),
    );
  } catch {
    return false;
  }
}

function newestSource() {
  const settings = ['tsconfig.json', 'vite.config.ts', 'vite.cli.config.ts', 'vite.hook.config.ts'];
  const files = ['index.html', 'package.json', 'package-lock.json', ...settings].map((name) => join(root, name));
  for (const folder of ['src', 'app', 'public', 'licenses']) {
    if (!existsSync(join(root, folder))) continue;
    for (const entry of readdirSync(join(root, folder), { recursive: true })) {
      if (!/\.test\.tsx?$/.test(entry)) files.push(join(root, folder, entry));
    }
  }
  return Math.max(...files.map((file) => statSync(file).mtimeMs));
}

function step(what, args) {
  process.stdout.write(`${what} ...\n`);
  const options = { cwd: root, encoding: 'utf8' };
  const npm = process.env.npm_execpath;
  // Started by npm, we know where its script is. Otherwise a shell has to find it; the words are all fixed.
  const { status, stdout, stderr } = npm
    ? spawnSync(process.execPath, [npm, ...args], options)
    : spawnSync(`npm ${args.join(' ')}`, { ...options, shell: true });
  if (status !== 0) fail(`${what} did not work.\n${stdout ?? ''}${stderr ?? ''}`);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
