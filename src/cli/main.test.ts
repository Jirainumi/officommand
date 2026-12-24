import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { build } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { LiveMessage } from '../core/protocol';
import { LIVE_PROTOCOL } from '../core/runtime';
import { browserKey, proofFor } from '../hook/secrets';
import { findClaude } from '../service/claude';

let root: string;
let home: string;
let env: NodeJS.ProcessEnv;
const started: ChildProcess[] = [];

/** The built program, with its packages inside so that it runs from a temporary folder. */
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand komut satırı-'));
  const quiet = { logLevel: 'error' } as const;
  await build({
    ...quiet,
    configFile: 'vite.cli.config.ts',
    ssr: { noExternal: true },
    build: { outDir: join(root, 'dist', 'cli') },
  });
  await build({ ...quiet, configFile: 'vite.hook.config.ts', build: { outDir: join(root, 'dist', 'hook') } });
  mkdirSync(join(root, 'dist', 'web', 'app'), { recursive: true });
  writeFileSync(join(root, 'dist', 'web', 'index.html'), 'landing');
  writeFileSync(join(root, 'dist', 'web', 'app', 'index.html'), 'app');
}, 30_000);
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

beforeEach(async () => {
  home = mkdtempSync(join(root, 'ev '));
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH')!;
  const folders = process.env[path]!.split(delimiter);
  env = {
    ...process.env,
    // Without Claude Code, so that no test ever starts the real one.
    [path]: folders.filter((folder) => !findClaude({ PATH: folder })).join(delimiter),
    USERPROFILE: home,
    HOME: home,
    OFFICOMMAND_DATA_DIR: join(home, 'data'),
    CLAUDE_CONFIG_DIR: join(home, 'claude'),
    OFFICOMMAND_PORT: String(await freePort()),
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
  const child = spawn(process.execPath, [join(root, 'dist', 'cli', 'main.mjs'), ...args], {
    env,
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
const officeAddress = () => `http://127.0.0.1:${env.OFFICOMMAND_PORT}`;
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
