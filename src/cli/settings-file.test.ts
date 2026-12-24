import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOOK_MARKER } from '../core/runtime';
import { dataFolder, prepareData, readInstalls } from './data';
import { hookState, installHooks, settingsPath, uninstallHooks } from './hooks';
import { changeSettings, findOurs, HOOK_EVENTS, withOurs, withoutOurs } from './settings-file';

const command = { command: 'C:\\Program Files\\nodejs\\node.exe', args: ['C:\\x y\\hook.mjs', HOOK_MARKER] };

/** The hook of another program in the same file. */
const foreign = {
  type: 'command',
  command: 'node "C:\\other place\\hook.js" --other-tool',
  async: true,
};
const lint = { type: 'command', command: 'npm run lint', timeout: 30 };
const rich = {
  $schema: 'https://json.schemastore.org/claude-code-settings.json',
  env: { API_KEY: 'keep me', EMOJI: 'ğüşiöç 😀' },
  permissions: { allow: ['Bash(npm test)'], deny: [] },
  hooks: {
    PreToolUse: [{ matcher: 'Edit|Write', hooks: [lint, foreign] }, { hooks: [foreign] }],
    Stop: [{ hooks: [foreign] }],
    FileChanged: [{ matcher: '.env', hooks: [lint] }],
  },
  model: 'opus',
};
const variants: [string, string][] = [
  ['two spaces', `${JSON.stringify(rich, null, 2)}\n`],
  ['four spaces, no final newline', JSON.stringify(rich, null, 4)],
  ['tabs', `${JSON.stringify(rich, null, '\t')}\n`],
  ['Windows line ends', `${JSON.stringify(rich, null, 2)}\n`.replaceAll('\n', '\r\n')],
  ['no hooks at all', `${JSON.stringify({ model: 'opus' }, null, 2)}\n`],
  ['only another program', `${JSON.stringify({ hooks: { Stop: [{ hooks: [foreign] }] } }, null, 2)}\n`],
  ['numbers and escapes JavaScript would rewrite', '{\n  "big": 12345678901234567890,\n  "one": 1.0,\n  "e": "\\u00e7"\n}\n'],
];

describe('adding and removing our entries', () => {
  it.each(variants)('gives back the very same bytes: %s', (_, text) => {
    const installed = withOurs(text, command);
    expect([...findOurs(installed).keys()].sort()).toEqual([...HOOK_EVENTS].sort());
    expect(withoutOurs(installed)).toBe(text);
  });

  it('gives back the same meaning, in tidier lines, when hooks were written on one line', () => {
    const text = JSON.stringify(rich);
    expect(JSON.parse(withoutOurs(withOurs(text, command)))).toEqual(rich);
  });

  it.each(variants)('changes nothing when done twice: %s', (_, text) => {
    const installed = withOurs(text, command);
    expect(withOurs(installed, command)).toBe(installed);
    expect(withoutOurs(text)).toBe(text);
  });

  it('keeps every entry of another program and of the user', () => {
    const text = JSON.stringify(rich, null, 2);
    const count = (s: string, what: string) => s.split(what).length - 1;
    const installed = withOurs(text, command);
    for (const state of [installed, withoutOurs(installed)]) {
      expect(count(state, '--other-tool')).toBe(3);
      expect(count(state, 'npm run lint')).toBe(2);
    }
    const hooks = JSON.parse(installed).hooks as (typeof rich)['hooks'];
    expect(hooks.PreToolUse.slice(0, 2)).toEqual(rich.hooks.PreToolUse);
  });

  it('writes what the documentation asks for', () => {
    const { hooks } = JSON.parse(withOurs('{}', command));
    expect(hooks.PreToolUse).toEqual([{ hooks: [{ type: 'command', ...command, async: true }] }]);
    expect(hooks.SessionEnd).toEqual([{ hooks: [{ type: 'command', ...command }] }]);
    expect(hooks.Interrupt[0].hooks[0]).not.toHaveProperty('async');
    expect(hooks.SessionStart[0].matcher).toBe('startup|resume|clear|fork');
    expect(hooks.Notification[0].matcher).toBe('permission_prompt|idle_prompt');
    expect(Object.keys(hooks).some((event) => event.includes(':'))).toBe(false);
    // A signal inside the service, not an event of Claude Code.
    expect(hooks).not.toHaveProperty('Answered');
  });

  it('replaces entries that point to an old place', () => {
    const moved = { ...command, args: ['D:\\new\\hook.mjs', HOOK_MARKER] };
    const result = withOurs(withOurs(variants[0]![1], command), moved);
    expect(result).not.toContain('x y');
    expect(withoutOurs(result)).toBe(variants[0]![1]);
  });

  it('finds our entry in a group somebody merged with their own', () => {
    const ours = { type: 'command', ...command };
    const text = JSON.stringify({ hooks: { Stop: [{ hooks: [lint, ours, foreign] }] } }, null, 2);
    expect(JSON.parse(withoutOurs(text))).toEqual({ hooks: { Stop: [{ hooks: [lint, foreign] }] } });
  });

  it('also recognises an entry written as one command line', () => {
    const line = { type: 'command', command: `node "/x/hook.mjs" ${HOOK_MARKER}` };
    const similar = { type: 'command', command: `node x ${HOOK_MARKER}-other` };
    const text = JSON.stringify({ hooks: { Stop: [{ hooks: [line, similar] }] } });
    expect(JSON.parse(withoutOurs(text))).toEqual({ hooks: { Stop: [{ hooks: [similar] }] } });
  });
});

describe('the settings file on disk', () => {
  let root: string;
  let path: string;
  let data: ReturnType<typeof dataFolder>;
  const settings = `${JSON.stringify(rich, null, 2)}\n`;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'officommand ayarlar ğş-'));
    const env = { CLAUDE_CONFIG_DIR: join(root, 'claude'), OFFICOMMAND_DATA_DIR: join(root, 'veri klasörü') };
    path = settingsPath({ kind: 'all' }, env);
    data = dataFolder(env);
    mkdirSync(join(root, 'claude'));
    writeFileSync(join(root, 'built-hook.mjs'), '');
    prepareData(data, join(root, 'built-hook.mjs'), env);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('is backed up, changed and brought back byte for byte', () => {
    writeFileSync(path, settings);
    expect(hookState(data, path)).toBe('absent');
    const change = installHooks(data, path, false);
    expect(readFileSync(change.backup!, 'utf8')).toBe(settings);
    expect(hookState(data, path)).toBe('installed');
    expect(readFileSync(path, 'utf8')).toContain('--other-tool');

    uninstallHooks(data, path, false);
    expect(readFileSync(path, 'utf8')).toBe(settings);
    expect(readInstalls(data)).toEqual([]);
    expect(readdirSync(join(root, 'claude'))).toEqual(['settings.json']);
  });

  it('is only read in a dry run', () => {
    writeFileSync(path, settings);
    expect(installHooks(data, path, true)).toMatchObject({ changed: true, backup: null });
    expect(readFileSync(path, 'utf8')).toBe(settings);
    expect(readInstalls(data)).toEqual([]);
    expect(readdirSync(data.backups)).toEqual([]);
  });

  it('is not backed up again when there is nothing to change', () => {
    writeFileSync(path, settings);
    installHooks(data, path, false);
    expect(installHooks(data, path, false)).toMatchObject({ changed: false, backup: null });
    expect(readdirSync(data.backups)).toHaveLength(1);
  });

  it('disappears again when we were the ones who created it', () => {
    installHooks(data, path, false);
    installHooks(data, path, false);
    expect(hookState(data, path)).toBe('installed');
    uninstallHooks(data, path, false);
    expect(existsSync(path)).toBe(false);
  });

  it('stays when the user has written something into it since', () => {
    installHooks(data, path, false);
    writeFileSync(path, readFileSync(path, 'utf8').replace('{', '{\n  "model": "opus",'));
    uninstallHooks(data, path, false);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ model: 'opus' });
  });

  it.each([
    ['broken JSON', '{ "hooks": {'],
    ['comments', '{\n  // mine\n  "model": "opus"\n}'],
    ['a list', '[]'],
    ['hooks of another shape', '{ "hooks": [] }'],
    ['an event of another shape', '{ "hooks": { "Stop": { "hooks": [] } } }'],
    ['a group of another shape', '{ "hooks": { "Stop": ["x"] } }'],
  ])('is not touched when it has %s', (_, text) => {
    writeFileSync(path, text);
    expect(() => installHooks(data, path, false)).toThrow(/was left untouched/);
    expect(() => uninstallHooks(data, path, false)).toThrow(/was left untouched/);
    expect(readFileSync(path, 'utf8')).toBe(text);
    expect(readdirSync(data.backups)).toEqual([]);
    expect(hookState(data, path)).toBe('broken');
  });

  it('is not touched when it is read-only, and a dry run says so as well', () => {
    writeFileSync(path, settings);
    chmodSync(path, 0o444);
    for (const dryRun of [true, false]) {
      expect(() => installHooks(data, path, dryRun)).toThrow(/was left untouched: it or its folder is read-only/);
    }
    expect(readFileSync(path, 'utf8')).toBe(settings);
    expect(readdirSync(data.backups)).toEqual([]);
    expect(readInstalls(data)).toEqual([]);
    // Nothing to change, nothing to complain about.
    expect(uninstallHooks(data, path, false)).toMatchObject({ changed: false });
    chmodSync(path, 0o644);
  });

  it('is not overwritten when another program saves it at the same time', () => {
    writeFileSync(path, settings);
    const interrupted = () =>
      changeSettings(
        path,
        (text) => {
          writeFileSync(path, '{ "saved": "meanwhile" }');
          return withOurs(text, command);
        },
        { dryRun: false, backups: data.backups },
      );
    expect(interrupted).toThrow(/changed by another program/);
    expect(readFileSync(path, 'utf8')).toBe('{ "saved": "meanwhile" }');
    expect(readdirSync(join(root, 'claude'))).toEqual(['settings.json']);
  });

  it('refuses a change that would touch anything else', () => {
    writeFileSync(path, settings);
    const careless = (text: string) => text.replace('"opus"', '"haiku"');
    const options = { dryRun: false, backups: data.backups };
    expect(() => changeSettings(path, careless, options)).toThrow(/not ours/);
    const greedy = () => '{}';
    expect(() => changeSettings(path, greedy, options)).toThrow(/not ours/);
    expect(readFileSync(path, 'utf8')).toBe(settings);
  });

  it('keeps a byte order mark', () => {
    writeFileSync(path, `\uFEFF${settings}`);
    installHooks(data, path, false);
    expect(readFileSync(path, 'utf8').startsWith('\uFEFF{')).toBe(true);
    uninstallHooks(data, path, false);
    expect(readFileSync(path, 'utf8')).toBe(`\uFEFF${settings}`);
  });

  it('stays a link when it is one', ({ skip }) => {
    const real = join(root, 'dotfiles.json');
    writeFileSync(real, settings);
    try {
      symlinkSync(real, path);
    } catch {
      skip('this account may not create links');
    }
    installHooks(data, path, false);
    expect(findOurs(readFileSync(real, 'utf8')).size).toBe(HOOK_EVENTS.length);
  });

  it('of a single project is the local one, which is not shared', () => {
    const project = join(root, 'my project');
    expect(settingsPath({ kind: 'project', folder: project })).toBe(
      join(project, '.claude', 'settings.local.json'),
    );
  });
});
