import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROGRAM_FILES } from '../service/bundle';
import { autostartOff, autostartOn, autostartStatus, startsThis, startupCommand } from './autostart';
import { dataFolder } from './data';
import { startupEntry, type StartupEntry } from './startup-entry';

// Every look at the entry starts PowerShell.
vi.setConfig({ testTimeout: 30_000 });

let root: string;
let said: string[];
let options: Parameters<typeof autostartOn>[0];
let entry: StartupEntry;
const key = `HKCU\\Software\\officommand-unit-${process.pid}`;
const reg = (...args: string[]) => spawnSync('reg.exe', args, { stdio: 'ignore' }).status;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand ğ & 100% x-'));
  const data = dataFolder({ OFFICOMMAND_DATA_DIR: join(root, 'data') });
  mkdirSync(data.dir);
  const dist = join(root, 'project', 'dist');
  for (const file of PROGRAM_FILES) {
    mkdirSync(join(dist, file, '..'), { recursive: true });
    writeFileSync(join(dist, file), '');
  }
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  said = [];
  entry = startupEntry({ ...process.env, OFFICOMMAND_STARTUP_KEY: key });
  options = { data, dist, port, entry, node: process.execPath, say: (line) => said.push(line) };
});
afterEach(() => {
  reg('delete', key, '/f');
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Registers without starting anything. */
function register(node = process.execPath): void {
  const { data, dist } = options;
  writeFileSync(data.launcher, '');
  const files = ['cli/main.mjs', 'web/index.html', 'hook/hook.mjs'].map((file) => join(dist, file));
  writeFileSync(data.autostart, JSON.stringify({ files, env: {} }));
  entry.write(startupCommand(data, node));
}
const status = () => {
  said = [];
  autostartStatus(options);
  return said.join('\n');
};

describe.runIf(process.platform === 'win32')('the entry in Windows', () => {
  it('is read back exactly, also with spaces, Turkish letters, & and %', () => {
    expect(entry.read()).toEqual({ command: null, switchedOff: false });
    register();
    expect(entry.read()).toEqual({ command: startupCommand(options.data, process.execPath), switchedOff: false });
    expect(entry.read().command).toContain('ğ & 100% x');
    entry.remove();
    expect(entry.read().command).toBeNull();
  });

  it('is on, off, or switched off by the user in Windows', () => {
    expect(status()).toContain('Autostart is off.');
    register();
    expect(status()).toMatch(/^Autostart is on\.\nLog: /);
    const approved = `${key}\\Explorer\\StartupApproved\\Run`;
    reg('add', approved, '/v', 'Officommand', '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f');
    expect(status()).toContain('switched off in Windows');
    register();
    expect(status()).toMatch(/^Autostart is on\./);
    autostartOff(options);
    expect(status()).toContain('Autostart is off.');
    expect(existsSync(options.data.launcher) || existsSync(options.data.autostart)).toBe(false);
    said = [];
    autostartOff(options);
    expect(said).toEqual(['Autostart is off already.']);
  });

  it('is reported when Node.js, the project folder or the data folder has moved', () => {
    register('C:\\gone\\node.exe');
    expect(status()).toMatch(/Node\.js is no longer here: C:\\gone\\node\.exe\nTo repair it: npm run autostart -- on/);

    register();
    options.dist = join(root, 'elsewhere', 'dist');
    expect(status()).toContain('It starts another copy of the program');
    rmSync(join(root, 'project'), { recursive: true });
    expect(status()).toContain('perhaps because the project folder was moved');
    rmSync(options.data.dir, { recursive: true });
    expect(status()).toContain('Its settings are missing or damaged');
  });

  it('counts as ours only for the same data folder', () => {
    expect(startsThis(options)).toBe(false);
    register();
    expect(startsThis(options)).toBe(true);
    expect(startsThis({ ...options, data: dataFolder({ OFFICOMMAND_DATA_DIR: join(root, 'other') }) })).toBe(false);
  });
});

describe('switching on', () => {
  const nothingLeft = () => {
    expect(entry.read().command).toBeNull();
    expect(existsSync(options.data.launcher) || existsSync(options.data.autostart)).toBe(false);
  };

  it.runIf(process.platform === 'win32')('is undone when Windows does not see it', async () => {
    let inside: string | null = null;
    const privateCopy = {
      read: () => ({ command: null, switchedOff: false }),
      write: (command: string) => void (inside = command),
      run: () => expect.unreachable(),
      remove: () => void (inside = null),
    };
    await expect(autostartOn({ ...options, entry: privateCopy })).rejects.toThrow(/Open PowerShell from the Start menu/);
    expect(inside).toBeNull();
    nothingLeft();

    const cannotRemove = { ...privateCopy, read: () => ({ command: 'x', switchedOff: false }) };
    expect(() => autostartOff({ ...options, entry: cannotRemove })).toThrow(/Windows still has the entry/);
  });

  it.runIf(process.platform === 'win32')('is undone when the office does not start, and shows why', async () => {
    rmSync(join(options.dist, 'web'), { recursive: true });
    await expect(autostartOn({ ...options, patience: 2_000 })).rejects.toThrow(
      /did not start in the background, so autostart stays off\.\n.*built program is missing: .*index\.html/,
    );
    nothingLeft();
  });

  it.runIf(process.platform === 'win32')('is refused while another program has the port', async () => {
    const other = createServer((_, res) => res.end('something else'));
    await new Promise<void>((resolve) => other.listen(options.port, '127.0.0.1', resolve));
    await expect(autostartOn(options)).rejects.toThrow(/used by another program/);
    other.close();
    nothingLeft();
  });

  it.runIf(process.platform === 'win32')('is refused while the office of somebody else has the port', async () => {
    const theirs = createServer((_, res) => res.end('{"service":"officommand","version":"0.9.1"}'));
    await new Promise<void>((resolve) => theirs.listen(options.port, '127.0.0.1', resolve));
    const untouched = {
      read: () => ({ command: null, switchedOff: false }),
      write: () => expect.unreachable(),
      run: () => expect.unreachable(),
      remove: () => expect.unreachable(),
    };
    await expect(autostartOn({ ...options, entry: untouched })).rejects.toThrow(/not the one of this data folder/);
    theirs.close();
    expect(existsSync(options.data.launcher)).toBe(false);
  });

  it('says on other systems that it does not exist there', async () => {
    const elsewhere = { ...options, platform: 'linux' as const };
    await expect(autostartOn(elsewhere)).rejects.toThrow(/only available on Windows/);
    autostartOff(elsewhere);
    autostartStatus(elsewhere);
    expect(said).toEqual(Array(2).fill('Starting together with the computer is only available on Windows for now.'));
    expect(startsThis(elsewhere)).toBe(false);
  });

  it('refuses paths that Windows would change or cut', () => {
    const at = (dir: string) => dataFolder({ OFFICOMMAND_DATA_DIR: join(root, dir) });
    const env = { SystemRoot: 'C:\\Windows', Temp: 'C:\\t' };
    expect(() => startupCommand(at('a%TEMP%b'), 'node.exe', env)).toThrow(/% signs/);
    expect(() => startupCommand(at('50% a%temp%'), 'node.exe', env)).toThrow(/% signs/);
    expect(() => startupCommand(at('50% & 20% off'), 'node.exe', env)).not.toThrow();
    expect(() => startupCommand(at('x'.repeat(200)), 'node.exe', env)).toThrow(/too long/);
  });
});

describe('the launcher', () => {
  const launch = async (program: string, files = ['cli/main.mjs'], args: string[] = []) => {
    const { data, dist } = options;
    const { default: launcher } = await import('./autostart-launcher.mjs?raw');
    writeFileSync(data.launcher, launcher);
    writeFileSync(join(dist, 'cli/main.mjs'), program);
    const env = { OFFICOMMAND_X: 'ğ' };
    writeFileSync(data.autostart, JSON.stringify({ files: files.map((file) => join(dist, file)), env }));
    const { status: code, stdout, stderr } = spawnSync(process.execPath, [data.launcher, ...args], { encoding: 'utf8' });
    return { code, output: stdout + stderr, log: readFileSync(data.log, 'utf8') };
  };

  it('starts the built program without a browser and writes what it says into the log', async () => {
    const program = `process.stdout.write([...process.argv.slice(2), process.env.OFFICOMMAND_X].join(' ') + '\\n')`;
    const { code, output, log } = await launch(program);
    expect([code, output]).toEqual([0, '']);
    expect(log).toMatch(/^\d{4}-\S+Z {2}start --no-open --no-code ğ\n$/);
  });

  it('runs another program for an update, with other arguments and what it finds around it', async () => {
    const program = `process.stdout.write([...process.argv.slice(2), String(process.env.OFFICOMMAND_X)].join(' '))`;
    const main = join(options.dist, 'cli/main.mjs');
    const { code, log } = await launch(program, ['not/this/one.mjs'], [main, 'switch', '1.2.3']);
    expect([code, log]).toEqual([0, expect.stringMatching(/ {2}switch 1\.2\.3 undefined\n$/)]);
  });

  it('says when the build is missing', async () => {
    const { code, log } = await launch('', ['cli/main.mjs', 'web/none.html']);
    expect(code).toBe(0);
    expect(log).toMatch(/built program is missing: .*none\.html\nIn the project folder run: npm run autostart -- on\n$/);
  });

  it('notes a crash without the text of the error, which could quote data', async () => {
    const { code, log } = await launch(`setTimeout(() => JSON.parse('hunter2'), 10)`);
    expect(code).toBe(1);
    expect(log).toMatch(/Stopped by an error in the program: SyntaxError/);
    expect(log).toContain('main.mjs:1:');
    expect(log).not.toContain('hunter2');
  });

  it('keeps the log small', async () => {
    writeFileSync(options.data.log, 'x'.repeat(65_000));
    const program = `for (let i = 0; i < 100; i++) process.stdout.write('y'.repeat(10_000))`;
    expect((await launch(program)).log.length).toBeLessThan(75_000);
  });
});
