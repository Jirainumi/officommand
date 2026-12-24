import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { HOOK_MARKER } from '../core/runtime';
import { forgetInstall, readInstalls, rememberInstall, type DataFolder } from './data';
import {
  changeSettings,
  findOurs,
  HOOK_EVENTS,
  withOurs,
  withoutOurs,
  type Change,
  type HookCommand,
} from './settings-file';

/** All projects of this user, or one project folder. */
export type Scope = { kind: 'all' } | { kind: 'project'; folder: string };

export function settingsPath(scope: Scope, env = process.env): string {
  if (scope.kind === 'all') {
    return join(resolve(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')), 'settings.json');
  }
  // The local file, not the shared one: the entries contain paths that only exist on this computer.
  return join(resolve(scope.folder), '.claude', 'settings.local.json');
}

/**
 * Prefers the address under which Node is found in PATH, because it survives updates where the real one contains
 * a version number. fnm's per-terminal folders are the exception: they vanish with the terminal.
 */
export function nodeCommand(env = process.env): string {
  const real = realpathSync(process.execPath);
  const name = process.platform === 'win32' ? 'node.exe' : 'node';
  for (const folder of (env.PATH ?? env.Path ?? '').split(delimiter)) {
    if (!isAbsolute(folder) || folder.includes('fnm_multishells')) continue;
    const candidate = join(folder, name);
    if (existsSync(candidate) && realpathSync(candidate) === real) return candidate;
  }
  return real;
}

const hookCommand = (data: DataFolder): HookCommand => ({
  command: nodeCommand(),
  args: [data.hook, HOOK_MARKER],
});

export function installHooks(data: DataFolder, path: string, dryRun: boolean): Change {
  const change = changeSettings(path, (text) => withOurs(text, hookCommand(data)), {
    dryRun,
    backups: data.backups,
  });
  if (!dryRun) rememberInstall(data, { path, created: change.created });
  return change;
}

export function uninstallHooks(data: DataFolder, path: string, dryRun: boolean): Change {
  const install = readInstalls(data).find((known) => known.path === path);
  if (!existsSync(path)) {
    if (!dryRun) forgetInstall(data, path);
    return { path, changed: false, created: false, backup: null };
  }
  const change = changeSettings(path, withoutOurs, {
    dryRun,
    backups: data.backups,
    removeIfEmpty: install?.created ?? false,
  });
  if (!dryRun) forgetInstall(data, path);
  return change;
}

export type HookState = 'installed' | 'outdated' | 'absent' | 'broken';

export function hookState(data: DataFolder, path: string): HookState {
  if (!existsSync(path)) return 'absent';
  try {
    const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').trim() || '{}';
    const events = findOurs(text);
    if (events.size === 0) return 'absent';
    const upToDate = events.size === HOOK_EVENTS.length && withOurs(text, hookCommand(data)) === text;
    return upToDate && existsSync(data.hook) ? 'installed' : 'outdated';
  } catch {
    return 'broken';
  }
}
