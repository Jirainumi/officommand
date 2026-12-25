import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { isBuiltin } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Rolldown } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { dependencies } from '../../package.json';
import type { LiveMessage } from '../core/protocol';
import { LIVE_PROTOCOL } from '../core/runtime';
import { VERSION } from '../core/version';
import { browserKey, proofFor } from '../hook/secrets';
import { PROGRAM_FILES } from '../service/bundle';
import { findClaude } from '../service/claude';
import { NEXT, packBundle, releaseAnswer, speaks } from '../service/fake-release';
import { installVersion, recordVersion, versionFolder } from '../service/versions';
import launcher from './autostart-launcher.mjs?raw';
import { dataFolder } from './data';
import { whoIsThere } from './running';
import { switchTo, type SwitchOptions } from './switch';

let root: string;
let home: string;
/** The project folder whose program the tests run. */
let project: string;
let chunks: Rolldown.OutputChunk[];
let env: NodeJS.ProcessEnv;
let port: number;
const started: ChildProcess[] = [];

/** The built program, which carries its packages and so runs from a temporary folder. */
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand komut satırı-'));
  const quiet = { logLevel: 'error' } as const;
  const cli = await build({ ...quiet, configFile: 'vite.cli.config.ts', build: { outDir: join(root, 'dist', 'cli') } });
  chunks = (cli as Rolldown.RolldownOutput).output.filter((file) => file.type === 'chunk');
  await build({ ...quiet, configFile: 'vite.hook.config.ts', build: { outDir: join(root, 'dist', 'hook') } });
  mkdirSync(join(root, 'dist', 'web', 'app'), { recursive: true });
  writeFileSync(join(root, 'dist', 'web', 'index.html'), 'landing');
  writeFileSync(join(root, 'dist', 'web', 'app', 'index.html'), 'app');
}, 30_000);
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

beforeEach(async () => {
  home = mkdtempSync(join(root, 'ev '));
  project = root;
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH')!;
  const folders = process.env[path]!.split(delimiter);
  port = await freePort();
  env = {
    ...process.env,
    // Without Claude Code, so that no test ever starts the real one.
    [path]: folders.filter((folder) => !findClaude({ PATH: folder })).join(delimiter),
    USERPROFILE: home,
    HOME: home,
    OFFICOMMAND_DATA_DIR: join(home, 'data'),
    CLAUDE_CONFIG_DIR: join(home, 'claude'),
    OFFICOMMAND_PORT: String(port),
    OFFICOMMAND_STARTUP_KEY: `HKCU\\Software\\officommand-test-${process.pid}`,
    INIT_CWD: home,
  };
});
afterEach(() => {
  for (const child of started.splice(0)) child.kill();
});

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

function launch(...args: string[]) {
  const child = spawn(process.execPath, [join(project, 'dist', 'cli', 'main.mjs'), ...args], {
    env,
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  started.push(child);
  const seen = { output: '' };
  child.stdout.on('data', (chunk) => (seen.output += chunk));
  child.stderr.on('data', (chunk) => (seen.output += chunk));
  const ended = new Promise<number | null>((resolve) => child.on('close', resolve));
  return { child, seen, ended };
}
async function run(...args: string[]) {
  const { seen, ended } = launch(...args);
  return { code: await ended, output: seen.output };
}
const officeAddress = () => `http://127.0.0.1:${port}`;
const token = () => readFileSync(join(home, 'data', 'token'), 'utf8').trim();
const watch = () =>
  new WebSocket(`${officeAddress().replace('http', 'ws')}/live`, [LIVE_PROTOCOL, browserKey(token())], {
    origin: officeAddress(),
  });
/** What the page does with the code in its address. */
const enter = (output: string) =>
  fetch(`${officeAddress()}/api/enter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: officeAddress() },
    body: JSON.stringify({ code: /\/app\/#code=(\S+)\n/.exec(output)?.[1] }),
  });
const settings = () => join(home, 'claude', 'settings.json');
const writeSettings = (text: string) => {
  mkdirSync(join(home, 'claude'), { recursive: true });
  writeFileSync(settings(), text);
};

describe('setup and remove', () => {
  it('asks nobody when nobody is there, and then installs no hooks', async () => {
    const { code, output } = await run('setup');
    expect(code).toBe(0);
    expect(output).toContain('no hooks were installed');
    expect(existsSync(settings())).toBe(false);
    expect(readdirSync(join(home, 'data')).sort()).toEqual(['backups', 'config.json', 'hook.mjs', 'token']);
    expect(output).not.toContain(token());
  });

  it('leaves the settings as they were, byte for byte', async () => {
    const foreign = { type: 'command', command: 'node x --other-tool' };
    const before = JSON.stringify({ model: 'opus', hooks: { Stop: [{ hooks: [foreign] }] } }, null, '\t').replaceAll('\n', '\r\n');
    writeSettings(before);
    expect((await run('setup', '--hooks', 'all')).code).toBe(0);
    expect(readFileSync(settings(), 'utf8')).toContain('--officommand-hook');
    expect((await run('hooks', 'status')).output).toMatch(/^installed: /);

    const dry = await run('remove', '--dry-run');
    expect(dry.output).toContain('Would change');
    expect(readFileSync(settings(), 'utf8')).toContain('--officommand-hook');

    const kept = await run('remove');
    expect(kept.output).toContain('Kept: ');
    expect(readFileSync(settings(), 'utf8')).toBe(before);
    expect((await run('remove', '--delete-data')).code).toBe(0);
    expect(existsSync(join(home, 'data'))).toBe(false);
  });

  it('takes a dry run for one when npm has kept the option to itself', async () => {
    await run('setup', '--hooks', 'none');
    env.npm_config_dry_run = 'true';
    expect((await run('hooks', 'install')).output).toBe(`Would change: ${settings()} (new file)\n`);
    expect(existsSync(settings())).toBe(false);

    delete env.npm_config_dry_run;
    await run('hooks', 'install');
    const installed = readFileSync(settings(), 'utf8');
    env.npm_config_dry_run = 'true';
    expect((await run('hooks', 'uninstall')).output).toContain('Would change');
    expect((await run('remove', '--delete-data')).output).toContain('Would ask before deleting');
    expect(readFileSync(settings(), 'utf8')).toBe(installed);
    expect(existsSync(join(home, 'data', 'token'))).toBe(true);
  });

  it.each(['setup', 'start', 'stop', 'autostart off', 'simulate', 'hooks status', 'hooks'])(
    'refuses a dry run where there is none, before anything happens: %s',
    async (command) => {
      const refused = { code: 1, output: expect.stringContaining(`"${command}" has no dry run`) };
      // Should this ever fail, at least no browser opens.
      const words = [...command.split(' '), '--no-open'];
      expect(await run(...words, '--dry-run')).toEqual(refused);
      env.npm_config_dry_run = 'true';
      expect(await run(...words)).toEqual(refused);
      expect(readdirSync(home)).toEqual([]);
    },
  );

  it('goes on with the other projects when one has read-only settings', async () => {
    const local = (name: string) => join(home, name, '.claude', 'settings.local.json');
    for (const name of ['one', 'two']) {
      mkdirSync(join(home, name));
      await run('hooks', 'install', '--project', name);
    }
    const before = readFileSync(local('one'), 'utf8');
    chmodSync(local('one'), 0o444);
    const { code, output } = await run('remove', '--delete-data');
    chmodSync(local('one'), 0o644);
    expect([code, output]).toEqual([1, expect.stringContaining(`${local('one')} was left untouched`)]);
    expect(readFileSync(local('one'), 'utf8')).toBe(before);
    expect(existsSync(local('two'))).toBe(false);
    expect((await run('remove', '--delete-data')).code).toBe(0);
    expect(existsSync(local('one'))).toBe(false);
  });

  it('finds the hooks of single projects again', async () => {
    mkdirSync(join(home, 'my shop'));
    const local = join(home, 'my shop', '.claude', 'settings.local.json');
    const first = await run('setup', '--project', 'my shop');
    expect([first.code, first.output]).toEqual([0, expect.stringContaining('.gitignore')]);
    expect((await run('hooks', 'install', '--project', 'my shop')).output).not.toContain('.gitignore');
    expect(existsSync(local)).toBe(true);
    expect(existsSync(settings())).toBe(false);
    await run('remove', '--delete-data');
    expect(existsSync(local)).toBe(false);
  });

  it('deletes nothing in a folder that is not ours, but takes the hooks out', async () => {
    await run('hooks', 'install');
    const ours = readFileSync(settings(), 'utf8');
    env.OFFICOMMAND_DATA_DIR = join(home, 'theirs');
    const files = ['version', 'updates.json', join('versions', '1.2.3', 'x')];
    mkdirSync(join(home, 'theirs', 'versions', '1.2.3'), { recursive: true });
    for (const name of files) writeFileSync(join(home, 'theirs', name), 'theirs');
    const { code, output } = await run('remove', '--delete-data');
    expect([code, output]).toEqual([1, expect.stringMatching(/do not look like ours[^]*updates\.json/)]);
    for (const name of files) expect(readFileSync(join(home, 'theirs', name), 'utf8')).toBe('theirs');
    expect(ours).toContain('--officommand-hook');
    expect(existsSync(settings()) && readFileSync(settings(), 'utf8')).not.toContain('--officommand-hook');
  });

  it('keeps files in the data folder that are not ours', async () => {
    await run('setup', '--hooks', 'none');
    for (const name of ['mine.txt', 'office.json', 'office.json.tmp', 'chat-settings.json']) {
      writeFileSync(join(home, 'data', name), 'x');
    }
    expect((await run('remove', '--delete-data')).output).toContain('Other files are still there');
    expect(readdirSync(join(home, 'data'))).toEqual(['mine.txt']);
  });

  it('keeps the data folder while a settings file could not be cleaned', async () => {
    await run('setup', '--hooks', 'all');
    writeSettings('{ broken');
    const { code, output } = await run('remove', '--delete-data');
    expect(code).toBe(1);
    expect(output).toContain('was left untouched');
    expect(existsSync(join(home, 'data', 'installs.json'))).toBe(true);
  });

  it.each([
    [['fly'], 'I do not understand'],
    [['hooks', 'dance'], 'I do not understand'],
    [['start', '--fast'], '--fast'],
    [['setup', '--hooks', 'some'], '--hooks has to be'],
    [['hooks', 'install', '--project', 'nowhere'], 'There is no folder'],
    [['simulate'], 'npm run setup'],
  ])('explains a mistake without a stack trace: %j', async (args, message) => {
    const { code, output } = await run(...args);
    expect(code).toBe(1);
    expect(output).toContain(message);
    expect(output).not.toMatch(/\n\s+at /);
  });

  it('explains a mistake in the config file', async () => {
    await run('setup', '--hooks', 'none');
    writeFileSync(join(home, 'data', 'config.json'), '{ "chatt": true }');
    const { code, output } = await run('start', '--no-open');
    expect(code).toBe(1);
    expect(output).toContain('chatt');
  });
});

describe('start and simulate', () => {
  it('shows a simulated office, says when it runs already, and stops', async () => {
    const service = launch('start', '--no-open');
    await expect.poll(() => service.seen.output, { timeout: 5_000 }).toContain('is running');
    const address = officeAddress();
    expect(await (await fetch(`${address}/app/`)).text()).toBe('app');

    const running = `Officommand is already running: ${address}/app/\nTo stop it: npm run stop\n`;
    expect(await run('start', '--no-open', '--no-code')).toEqual({ code: 0, output: running });
    const again = await run('start', '--no-open');
    expect([again.code, again.output.startsWith(running)]).toEqual([0, true]);
    expect(again.output).toContain('It works once, within 60 seconds');
    for (const output of [service.seen.output, again.output]) {
      expect(await (await enter(output)).json()).toEqual({ key: browserKey(token()) });
      expect((await enter(output)).status).toBe(403);
      expect(output).not.toContain(token());
      expect(output).not.toContain(browserKey(token()));
    }

    const seen: LiveMessage[] = [];
    const socket = watch();
    socket.on('message', (text) => seen.push(JSON.parse(String(text))));
    expect((await run('simulate', '--speed', '20')).output).toContain('Done');
    const agents = seen.flatMap((message) => message.agents);
    expect(new Set(agents.map((agent) => agent.status)).size).toBeGreaterThan(2);
    expect(agents.some((agent) => agent.parentId !== null)).toBe(true);
    expect(agents.some(({ status, doing }) => status === 'waiting' && doing === 'awaitingAnswer')).toBe(true);
    socket.close();

    service.child.kill();
    await service.ended;
    expect((await run('simulate')).output).toContain('Start Officommand first');
  }, 20_000);

  it('says at the start when talking is on but the Claude Code command line is missing', async () => {
    await run('setup', '--hooks', 'none');
    writeFileSync(join(home, 'data', 'config.json'), '{ "chat": true }');
    const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH')!;
    env = { ...env, [key]: '', USERPROFILE: home, HOME: home };
    const without = launch('start', '--no-open');
    await expect.poll(() => without.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    expect(without.seen.output).toMatch(/command line, which was not found\. Install it .* running: claude\n/);
    without.child.kill();
    await without.ended;

    // Only looked for, never started.
    mkdirSync(join(home, '.local', 'bin'), { recursive: true });
    writeFileSync(join(home, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'), '');
    const found = launch('start', '--no-open');
    await expect.poll(() => found.seen.output, { timeout: 5_000 }).toContain('Talking to agents is on.');
  }, 15_000);

  it('remembers the office even when it was killed', async () => {
    const first = launch('start', '--no-open');
    await expect.poll(() => first.seen.output, { timeout: 5_000 }).toContain('is running');
    const input = {
      session_id: '550e8400-e29b-41d4-a716-446655440000',
      hook_event_name: 'UserPromptSubmit',
      prompt: 'hunter2-SECRET',
      cwd: join(home, 'my shop'),
    };
    const hook = spawn(process.execPath, [join(home, 'data', 'hook.mjs')], {
      // The tests may themselves run inside Claude Code.
      env: { ...env, CLAUDE_PROJECT_DIR: undefined, OFFICOMMAND_NO_HOOK: undefined },
    });
    hook.stdin.end(JSON.stringify(input));
    await new Promise((resolve) => hook.on('close', resolve));
    const agents = async () => {
      const socket = watch();
      const text = await new Promise((resolve) => socket.on('message', resolve));
      socket.close();
      return (JSON.parse(String(text)) as LiveMessage).agents;
    };
    await expect.poll(agents).toMatchObject([{ status: 'working', project: 'my shop' }]);
    const before = await agents();
    const office = join(home, 'data', 'office.json');
    await expect
      .poll(() => existsSync(office) && readFileSync(office, 'utf8'), { timeout: 6_000 })
      .toContain('my shop');
    expect(readFileSync(office, 'utf8')).not.toContain('SECRET');
    first.child.kill('SIGKILL');
    await first.ended;

    const second = launch('start', '--no-open');
    await expect.poll(() => second.seen.output, { timeout: 5_000 }).toContain('is running');
    expect(await agents()).toEqual(before);

    const early = await run('remove', '--delete-data');
    expect([early.code, early.output]).toEqual([1, expect.stringMatching(/still running[^]*npm run stop/)]);
    expect(existsSync(office)).toBe(true);
    second.child.kill('SIGKILL');
    await second.ended;
    expect((await run('remove', '--delete-data')).code).toBe(0);
    expect(existsSync(join(home, 'data'))).toBe(false);
  }, 25_000);

  it('does not take the port of another program', async () => {
    const other = createServer((_, res) => res.end('something else'));
    await new Promise<void>((resolve) => other.listen(Number(env.OFFICOMMAND_PORT), '127.0.0.1', resolve));
    const { code, output } = await run('start', '--no-open');
    other.close();
    expect(code).toBe(1);
    expect(output).toContain('used by another program');
  });
});

describe('the office of somebody else', () => {
  it('is neither opened nor stopped nor told anything, and does not keep us from leaving', async () => {
    const theirs = launch('start', '--no-open');
    await expect.poll(() => theirs.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    const other = env.OFFICOMMAND_DATA_DIR;
    env.OFFICOMMAND_DATA_DIR = join(home, 'mine');

    const start = await run('start');
    expect([start.code, start.output]).toEqual([1, expect.stringMatching(/not the one of this data folder[^]*another "port"/)]);
    expect(start.output).not.toContain('#code=');
    const simulate = await run('simulate');
    expect([simulate.code, simulate.output]).toEqual([1, expect.stringContaining('not the one of this data folder')]);
    expect((await run('stop')).code).toBe(1);
    expect(await run('remove', '--delete-data')).toEqual({ code: 0, output: expect.stringContaining('Deleted: ') });

    env.OFFICOMMAND_DATA_DIR = other;
    expect((await run('stop')).output).toContain('was stopped');
  }, 15_000);

  it('gets neither token nor event when it only pretends to be an Officommand', async () => {
    await run('setup', '--hooks', 'none');
    let heard = '';
    const impostor = createServer((req, res) => {
      heard += JSON.stringify([req.method, req.url, req.headers]);
      req.on('data', (chunk) => (heard += chunk));
      const proof = proofFor('a guess', Number(env.OFFICOMMAND_PORT), 'x');
      req.on('end', () => res.end(JSON.stringify(req.method === 'GET' ? { service: 'officommand', version: '9' } : { proof })));
    });
    await new Promise<void>((resolve) => impostor.listen(Number(env.OFFICOMMAND_PORT), '127.0.0.1', resolve));
    for (const command of ['start', 'stop', 'simulate']) expect((await run(command)).code).toBe(1);
    impostor.close();
    expect(heard).toContain('/api/proof');
    expect(heard).not.toMatch(/authorization|SessionStart|\/api\/(events|stop|code)/);
    expect(heard).not.toContain(token());
  }, 15_000);
});

describe('stop', () => {
  const session = '550e8400-e29b-41d4-a716-446655440000';
  const report = () =>
    fetch(`http://127.0.0.1:${env.OFFICOMMAND_PORT}/api/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token()}` },
      body: JSON.stringify({ event: 'UserPromptSubmit', at: Date.now(), session }),
    });
  const saved = () => readFileSync(join(home, 'data', 'office.json'), 'utf8');

  it('lets the office save what it knows and ends it', async () => {
    const service = launch('start', '--no-open');
    await expect.poll(() => service.seen.output, { timeout: 5_000 }).toContain('is running');
    expect((await report()).status).toBe(204);
    expect(await run('stop')).toEqual({ code: 0, output: 'Officommand was stopped.\n' });
    expect(saved()).toContain(session);
    expect(await service.ended).toBe(0);
    expect(await run('stop')).toEqual({ code: 0, output: 'Officommand is not running.\n' });
  }, 15_000);

  it('is done when the office is gone, also if another program takes the port at once', async () => {
    const service = launch('start', '--no-open');
    await expect.poll(() => service.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    const other = createServer((_, res) => res.end('something else'));
    const grab = () => void other.listen(port, '127.0.0.1');
    other.on('error', () => setTimeout(grab, 1));
    grab();
    expect(await run('stop')).toEqual({ code: 0, output: 'Officommand was stopped.\n' });
    expect(other.listening).toBe(true);
    other.close();
  }, 20_000);

  it('leaves another program on the port alone and does not tell it the token', async () => {
    await run('setup', '--hooks', 'none');
    const heard: unknown[] = [];
    const other = createServer((req, res) => {
      heard.push([req.method, req.headers.authorization]);
      res.end('something else');
    });
    await new Promise<void>((resolve) => other.listen(Number(env.OFFICOMMAND_PORT), '127.0.0.1', resolve));
    const { code, output } = await run('stop');
    expect([code, output]).toEqual([0, expect.stringContaining('another program, which was left alone')]);
    expect(heard).toEqual([['GET', undefined]]);
    expect(other.listening).toBe(true);
    other.close();
  });

  it('is not obeyed from another data folder', async () => {
    const service = launch('start', '--no-open');
    await expect.poll(() => service.seen.output, { timeout: 5_000 }).toContain('is running');
    const own = env.OFFICOMMAND_DATA_DIR;
    for (const dir of ['never set up', 'set up']) {
      env.OFFICOMMAND_DATA_DIR = join(home, dir);
      if (dir === 'set up') await run('setup', '--hooks', 'none');
      const { code, output } = await run('stop');
      expect([code, output]).toEqual([1, expect.stringContaining('not the one of this data folder')]);
    }
    env.OFFICOMMAND_DATA_DIR = own;
    expect((await run('stop')).output).toContain('was stopped');
  }, 15_000);

  it.runIf(process.platform === 'win32')('and autostart: starts without a window, outlives its terminal, is removed', async () => {
    try {
      const on = await run('autostart', 'on');
      expect(on).toEqual({ code: 0, output: expect.stringContaining('running now, without a window') });
      expect((await run('autostart', 'status')).output).toMatch(/^Autostart is on\./);
      expect((await report()).status).toBe(204);
      const log = readFileSync(join(home, 'data', 'autostart.log'), 'utf8');
      expect(log).toContain('Officommand is running');
      expect(log).not.toContain(session);
      expect(log).not.toContain('#code=');

      expect((await run('remove', '--dry-run')).output).toContain('Would switch autostart off.');
      const early = await run('remove', '--delete-data');
      expect([early.code, early.output]).toEqual([1, expect.stringMatching(/Autostart is off[^]*npm run stop/)]);
      expect(await run('stop')).toEqual({ code: 0, output: 'Officommand was stopped.\n' });
      expect(saved()).toContain(session);
      expect((await run('autostart', 'status')).output).toContain('Autostart is off.');
      expect((await run('remove', '--delete-data')).code).toBe(0);
      expect(existsSync(join(home, 'data'))).toBe(false);
    } finally {
      await run('stop');
      spawnSync('reg.exe', ['delete', env.OFFICOMMAND_STARTUP_KEY!, '/f'], { stdio: 'ignore' });
    }
  }, 40_000);
});

describe('an update', () => {
  const data = () => dataFolder({ OFFICOMMAND_DATA_DIR: join(home, 'data') });
  const versionThere = async (address = officeAddress()) => {
    try {
      return ((await (await fetch(`${address}/api/health`)).json()) as { version: string }).version;
    } catch {
      return null;
    }
  };
  const post = (path: string, message: object) =>
    fetch(`${officeAddress()}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: officeAddress(),
        authorization: `Bearer ${browserKey(token())}`,
      },
      body: JSON.stringify(message),
    });
  const updates = async () => {
    const socket = watch();
    const text = await new Promise((resolve) => socket.on('message', resolve));
    socket.close();
    return (JSON.parse(String(text)) as LiveMessage).service.updates!;
  };
  /** The program that was built for these tests, as it would be with another version in package.json. */
  const filesOf = (version: string) =>
    Object.fromEntries(
      PROGRAM_FILES.map((path) => [
        path,
        readFileSync(join(root, 'dist', path), 'utf8').replaceAll(`"${VERSION}"`, `"${version}"`),
      ]),
    );

  /** The new version with another program, as if it had just been unpacked. */
  async function install(main: string) {
    await run('setup', '--hooks', 'none');
    const files = Object.entries({ ...filesOf(NEXT), 'cli/main.mjs': main });
    await installVersion(data().dir, NEXT, new Map(files.map(([path, content]) => [path, Buffer.from(content)])));
    writeFileSync(data().background, launcher);
  }
  /** What the process between the two versions does, with less patience. */
  async function switchOver(more: Partial<SwitchOptions> = {}): Promise<string[]> {
    const said: string[] = [];
    const before = { ...process.env };
    Object.assign(process.env, env);
    try {
      const say = (line: string) => said.push(line);
      await switchTo(NEXT, { data: data(), dist: join(project, 'dist'), port, say, patience: 2_500, trial: 1_000, ...more });
    } finally {
      for (const name of Object.keys(env)) if (!(name in before)) delete process.env[name];
      Object.assign(process.env, before);
    }
    return said;
  }

  /** Puts GitHub into every process from here on, the only way there is: in place of the `fetch` of Node.js. */
  function publish(files: Record<string, string>): void {
    const github = join(home, 'github');
    const packed = packBundle({ files });
    mkdirSync(github);
    writeFileSync(join(github, 'bundle'), packed);
    writeFileSync(join(github, 'release'), JSON.stringify(releaseAnswer(packed)));
    const program = `import { readFileSync } from 'node:fs';
      globalThis.fetch = async (address) =>
        new Response(readFileSync(new URL(address.startsWith('https://api.') ? 'release' : 'bundle', import.meta.url)));`;
    writeFileSync(join(github, 'fetch.mjs'), program);
    env.NODE_OPTIONS = `--import=${pathToFileURL(join(github, 'fetch.mjs')).href}`;
  }
  /** Starts the office in a terminal and lets its page ask for the update. */
  async function update(meanwhile = () => {}) {
    const terminal = launch('start', '--no-open');
    await expect.poll(() => terminal.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    meanwhile();
    expect((await post('/api/allow-updates', { allowed: true })).status).toBe(204);
    await expect.poll(async () => (await updates()).offer?.version, { timeout: 5_000 }).toBe(NEXT);
    expect((await post('/api/update', { version: NEXT })).status).toBe(202);
    return terminal;
  }

  beforeEach(() => {
    project = join(home, 'project');
    cpSync(join(root, 'dist'), join(project, 'dist'), { recursive: true });
  });
  afterEach(async () => {
    project = root;
    // What runs in the background is no child of ours. Some tests have changed where it is looked for.
    Object.assign(env, { OFFICOMMAND_PORT: String(port), OFFICOMMAND_DATA_DIR: data().dir });
    rmSync(data().config, { force: true });
    await run('stop');
    spawnSync('reg.exe', ['delete', env.OFFICOMMAND_STARTUP_KEY!, '/f'], { stdio: 'ignore' });
  });

  it('takes over from the terminal, and every command is the new version from then on', async () => {
    publish(filesOf(NEXT));
    const windows = process.platform === 'win32';
    if (windows) {
      expect((await run('autostart', 'on')).code).toBe(0);
      await run('stop');
    }
    const terminal = await update();
    await expect.poll(versionThere, { timeout: 30_000 }).toBe(NEXT);
    expect(await terminal.ended).toBe(0);
    expect(terminal.seen.output).toContain(`This is version ${VERSION}, from ${join(project, 'dist')}\n`);
    expect(terminal.seen.output).toMatch(
      new RegExp(`\\nVersion ${NEXT} takes over now and goes on without this window until you stop it with: npm run stop\\n$`),
    );
    await expect.poll(() => existsSync(data().version), { timeout: 5_000 }).toBe(true);
    await expect.poll(updates, { timeout: 5_000 }).toMatchObject({ allowed: true, offer: null, step: null, failure: null });
    expect(readFileSync(data().log, 'utf8')).toContain(`Version ${NEXT} has taken over.`);
    expect((await run('--version')).output).toBe(`${NEXT}\n`);
    expect((await run('start', '--no-open')).output).toContain('already running');
    expect((await run('stop')).output).toBe('Officommand was stopped.\n');

    const again = launch('start', '--no-open');
    await expect.poll(() => again.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    expect(again.seen.output).toContain(`This is version ${NEXT}, from ${versionFolder(data().dir, NEXT)}\n`);
    await run('stop');

    if (windows) {
      // Still the entry from before, which starts what is in the project folder.
      expect((await run('autostart', 'status')).output).toMatch(/^Autostart is on\.\n/);
      expect(readFileSync(data().autostart, 'utf8')).toContain(JSON.stringify(join(project, 'dist', 'cli', 'main.mjs')));
      const moved = join(home, 'moved');
      renameSync(project, moved);
      project = moved;
      expect((await run('autostart', 'status')).output).toContain('perhaps because the project folder was moved');
      expect((await run('autostart', 'on')).output).toContain('running now, without a window');
      expect(await versionThere()).toBe(NEXT);
      expect((await run('autostart', 'off')).output).toContain('Autostart is off.');
      await run('stop');
    }

    mkdirSync(join(project, '.git'));
    expect((await run('--version')).output).toBe(`${VERSION}\n`);
    rmSync(join(project, '.git'), { recursive: true });

    expect((await run('remove', '--delete-data')).code).toBe(0);
    expect(existsSync(data().dir)).toBe(false);
  }, 60_000);

  it('brings the old version back when the new one does not start, and the page can say so', async () => {
    const files = filesOf(NEXT);
    files['cli/main.mjs'] = `if (process.argv[2] === '--version') ${speaks(NEXT)}; else throw new Error('broken');`;
    publish(files);
    const terminal = await update();
    expect(await terminal.ended).toBe(0);
    await expect.poll(versionThere, { timeout: 30_000 }).toBe(VERSION);
    expect(await updates()).toMatchObject({ offer: { version: NEXT }, step: null, failure: 'notStarted' });
    expect(existsSync(data().version)).toBe(false);
    expect((await run('--version')).output).toBe(`${VERSION}\n`);
    expect(readFileSync(data().log, 'utf8')).toMatch(/did not start or did not stay\.[^]* comes back\./);
  }, 45_000);

  it('brings the old version back when the new one answers but ends soon after', async () => {
    const files = filesOf(NEXT);
    files['cli/main.mjs'] += `\nif (process.argv[2] === 'start') setTimeout(() => process.exit(3), 2_500);`;
    publish(files);
    await update();
    await expect.poll(versionThere, { timeout: 30_000 }).toBe(NEXT);
    // A page that has loaded itself for the new version does not take it for installed yet.
    expect(await updates()).toMatchObject({ step: 'restarting', failure: null });
    expect(existsSync(data().version)).toBe(false);
    await expect.poll(versionThere, { timeout: 30_000 }).toBe(VERSION);
    expect(await updates()).toMatchObject({ offer: { version: NEXT }, step: null, failure: 'notStarted' });
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    expect([existsSync(data().version), await versionThere()]).toEqual([false, VERSION]);
  }, 45_000);

  it('does not begin when the settings cannot be used any more', async () => {
    publish(filesOf(NEXT));
    const terminal = await update(() => writeFileSync(data().config, '{ "port": '));
    await expect.poll(async () => (await updates()).failure, { timeout: 10_000 }).toBe('notStarted');
    expect([await versionThere(), terminal.child.exitCode]).toEqual([VERSION, null]);
    expect(terminal.seen.output).toContain(`The settings in ${data().config} cannot be used`);
  }, 30_000);

  it('keeps the port and the data folder of the office that is running', async () => {
    publish(filesOf(NEXT));
    const other = await freePort();
    await run('setup', '--hooks', 'none');
    const settle = (at: number) => writeFileSync(data().config, JSON.stringify({ port: at }));
    settle(port);
    delete env.OFFICOMMAND_PORT;
    env.OFFICOMMAND_DATA_DIR = join('..', 'data');
    await update(() => settle(other));
    await expect.poll(versionThere, { timeout: 30_000 }).toBe(NEXT);
    await expect.poll(() => existsSync(data().version), { timeout: 10_000 }).toBe(true);
    expect(await versionThere(`http://127.0.0.1:${other}`)).toBeNull();

    env.OFFICOMMAND_PORT = String(port);
    expect((await run('stop')).output).toBe('Officommand was stopped.\n');
    delete env.OFFICOMMAND_PORT;
    // The next start is an ordinary one.
    const again = launch('start', '--no-open');
    await expect.poll(() => again.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    expect(again.seen.output).toContain(`is running: http://127.0.0.1:${other}/`);
    expect(again.seen.output).toContain(`This is version ${NEXT}`);
  }, 45_000);

  it('ends a new version that starts but never answers', async () => {
    const pid = join(home, 'pid');
    await install(
      `import { writeFileSync } from 'node:fs';
      writeFileSync(${JSON.stringify(pid)}, String(process.pid));
      setInterval(() => {}, 1_000);`,
    );
    const said = await switchOver();
    expect(() => process.kill(Number(readFileSync(pid, 'utf8')), 0)).toThrow('ESRCH');
    expect(said.slice(-2)).toEqual([`Version ${NEXT} did not start or did not stay.`, `Version ${VERSION} comes back.`]);
    expect(await versionThere()).toBe(VERSION);
    expect(await whoIsThere(data(), port)).toBe('us');
  }, 45_000);

  it('brings the old version back as soon as another program gives the port free again', async () => {
    await install(filesOf(NEXT)['cli/main.mjs']!);
    const old = launch('start', '--no-open');
    await expect.poll(() => old.seen.output, { timeout: 5_000 }).toContain('Ctrl+C');
    writeFileSync(data().updates, JSON.stringify({ allowed: true, nextTry: Date.now() + 60_000, found: null, failure: null }));

    const other = createServer((_, res) => res.end('something else'));
    const grab = () => void other.listen(port, '127.0.0.1');
    other.on('error', () => setTimeout(grab, 1));
    other.on('listening', () => setTimeout(() => (other.close(), other.closeAllConnections()), 3_000));
    grab();
    const said = await switchOver();
    expect(said).toContain(`Another program has taken port ${port}. Waiting for it to go.`);
    expect(await old.ended).toBe(0);
    expect(await versionThere()).toBe(VERSION);
    expect(existsSync(data().version)).toBe(false);
    expect(JSON.parse(readFileSync(data().updates, 'utf8'))).toMatchObject({ failure: 'notStarted' });
  }, 45_000);

  it('gives up with a reason when the port is not given free, and leaves the other program alone', async () => {
    await install(filesOf(NEXT)['cli/main.mjs']!);
    const other = createServer((_, res) => res.end('something else'));
    await new Promise<void>((resolve) => other.listen(port, '127.0.0.1', resolve));
    const said = await switchOver({ retry: 1_500 });
    expect(said.at(-1)).toBe(`Version ${VERSION} could not be started again. Start it with: npm start`);
    expect(other.listening).toBe(true);
    other.close();
  }, 30_000);

  it('does not bring back an office that was stopped again by command', async () => {
    await install('process.exit(1);');
    const back = switchOver({ trial: 4_000 });
    await expect.poll(versionThere, { timeout: 10_000 }).toBe(VERSION);
    expect((await run('stop')).output).toBe('Officommand was stopped.\n');
    await back;
    expect(await versionThere()).toBeNull();
  }, 30_000);

  it('works on when the version it has put in place cannot be read any more', async () => {
    await install('half a fi');
    await recordVersion(data().dir, NEXT);
    expect(await run('--version')).toEqual({ code: 0, output: `${VERSION}\n` });
  });

  it('needs no package beside it, and every package inside is one whose license is shipped', () => {
    expect(chunks.map(({ fileName }) => fileName)).toEqual(['main.mjs']);
    expect(chunks[0]!.imports.filter((name) => !isBuiltin(name))).toEqual([]);
    const inside = chunks[0]!.moduleIds.flatMap((id) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1] ?? []);
    expect([...new Set(inside)].sort()).toEqual(['jsonc-parser', 'ws', 'zod']);
    expect(Object.keys(dependencies)).toEqual(expect.arrayContaining(inside));
  });
});
