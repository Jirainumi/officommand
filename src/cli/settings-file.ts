import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { applyEdits, modify, type JSONPath } from 'jsonc-parser';
import { EVENT_NAMES } from '../core/event-names';
import { HOOK_MARKER } from '../core/runtime';
import { backupName, Problem } from './data';

type Json = Record<string, unknown>;

/** Exec form: Claude Code starts the program itself, so no shell can stumble over the paths. */
export interface HookCommand {
  command: string;
  args: string[];
}

/** `Notification:idle_prompt` and the like share one official event. */
export const HOOK_EVENTS = [...new Set(EVENT_NAMES.map((name) => name.split(':')[0]!))];

const MATCHERS: Record<string, string> = {
  SessionStart: 'startup|resume|clear|fork',
  Notification: 'permission_prompt|idle_prompt',
};
/** Claude Code may be gone before a background hook has run; Interrupt cannot run in the background. */
const IN_FOREGROUND = new Set(['SessionEnd', 'Interrupt']);

function group(event: string, { command, args }: HookCommand): Json {
  const background = IN_FOREGROUND.has(event) ? {} : { async: true };
  const matcher = MATCHERS[event] ? { matcher: MATCHERS[event] } : {};
  return { ...matcher, hooks: [{ type: 'command', command, args, ...background }] };
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Recognised by the marker as a whole word, never by a similar-looking one of another program. */
function isOurs(hook: unknown): boolean {
  if (!isObject(hook)) return false;
  const words = Array.isArray(hook.args) ? hook.args : String(hook.command ?? '').split(/["'\s]+/);
  return words.includes(HOOK_MARKER);
}

/** Parses strictly and checks the parts we walk through, so that nothing is changed in a file we misread. */
function parse(text: string): { settings: Json; hooks: Record<string, Json[]> } {
  let settings: unknown;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    throw new Problem(`it is not valid JSON (${(error as Error).message})`);
  }
  if (!isObject(settings)) throw new Problem('it does not contain a JSON object');
  const hooks = settings.hooks ?? {};
  const wellFormed =
    isObject(hooks) &&
    Object.values(hooks).every(
      (groups) =>
        Array.isArray(groups) && groups.every((g) => isObject(g) && Array.isArray(g.hooks)),
    );
  if (!wellFormed) throw new Problem('its "hooks" section does not have the documented form');
  return { settings, hooks: hooks as Record<string, Json[]> };
}

/** Our entries by event, as they stand in the file. */
export function findOurs(text: string): Map<string, Json[]> {
  const found = new Map<string, Json[]>();
  for (const [event, groups] of Object.entries(parse(text).hooks)) {
    const ours = groups.filter((g) => (g.hooks as unknown[]).some(isOurs));
    if (ours.length > 0) found.set(event, ours);
  }
  return found;
}

/** Where to cut so that our entries disappear, together with containers that would be left empty. */
function cuts(text: string): JSONPath[] {
  const { hooks } = parse(text);
  const paths: JSONPath[] = [];
  let eventsLeft = Object.keys(hooks).length;
  for (const [event, groups] of Object.entries(hooks)) {
    const inEvent: JSONPath[] = [];
    let groupsLeft = groups.length;
    groups.forEach((g, i) => {
      const list = g.hooks as unknown[];
      const ours = list.flatMap((hook, j) => (isOurs(hook) ? [j] : []));
      if (ours.length === 0) return;
      if (ours.length < list.length) {
        inEvent.push(...ours.map((j) => ['hooks', event, i, 'hooks', j]));
      } else {
        inEvent.push(['hooks', event, i]);
        groupsLeft--;
      }
    });
    if (inEvent.length > 0 && groupsLeft === 0) {
      paths.push(['hooks', event]);
      eventsLeft--;
    } else {
      paths.push(...inEvent);
    }
  }
  if (paths.length > 0 && eventsLeft === 0) return [['hooks']];
  // From the back, so that a cut does not move the ones still to come.
  return paths.reverse();
}

function edit(text: string, path: JSONPath, value: unknown): string {
  const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
  return applyEdits(
    text,
    modify(text, path, value, {
      isArrayInsertion: typeof path.at(-1) === 'number' && value !== undefined,
      formattingOptions: {
        insertSpaces: !indent.startsWith('\t'),
        tabSize: indent.startsWith('\t') ? 1 : indent.length,
        eol: text.includes('\r\n') ? '\r\n' : '\n',
      },
    }),
  );
}

export function withoutOurs(text: string): string {
  return cuts(text).reduce((result, path) => edit(result, path, undefined), text);
}

/** Puts our entries behind everything else. Leaves the text alone when they are already as they should be. */
export function withOurs(text: string, command: HookCommand): string {
  const present = [...findOurs(text)].map(([event, groups]) => [event, ...groups]);
  const wanted = HOOK_EVENTS.map((event) => [event, group(event, command)]);
  const sorted = (entries: unknown[][]) => JSON.stringify(entries.map((e) => JSON.stringify(e)).sort());
  if (sorted(present) === sorted(wanted)) return text;

  let result = withoutOurs(text);
  for (const event of HOOK_EVENTS) {
    const count = parse(result).hooks[event]?.length;
    result =
      count === undefined
        ? edit(result, ['hooks', event], [group(event, command)])
        : edit(result, ['hooks', event, count], group(event, command));
  }
  return result;
}

/**
 * The last line of defence: compares what both texts say apart from our own entries. On purpose it does not use
 * `withoutOurs`, whose mistakes it is supposed to find.
 */
function assertOnlyOursChanged(before: string, after: string): void {
  const others = (text: string) => {
    const { settings, hooks } = parse(text);
    const kept = Object.entries(hooks).flatMap(([event, groups]) => {
      const left = groups
        .map((g) => ({ ...g, hooks: (g.hooks as unknown[]).filter((hook) => !isOurs(hook)) }))
        .filter((g, i) => g.hooks.length > 0 || (groups[i]!.hooks as unknown[]).length === 0);
      return left.length > 0 ? [[event, left] as const] : [];
    });
    return JSON.stringify([{ ...settings, hooks: null }, kept.sort(([a], [b]) => (a < b ? -1 : 1))]);
  };
  if (others(before) !== others(after)) {
    throw new Problem('the change would have touched something that is not ours');
  }
}

export interface Change {
  path: string;
  changed: boolean;
  /** The file does not exist yet. */
  created: boolean;
  backup: string | null;
}

interface ChangeOptions {
  dryRun: boolean;
  backups: string;
  /** Remove the file when nothing but `{}` is left, because it was us who made it. */
  removeIfEmpty?: boolean;
}

/**
 * Changes a Claude Code settings file: strict check, backup, atomic replacement. Any doubt ends in a `Problem`
 * and an untouched file.
 */
export function changeSettings(
  path: string,
  change: (text: string) => string,
  { dryRun, backups, removeIfEmpty = false }: ChangeOptions,
): Change {
  const created = !existsSync(path);
  // Settings are sometimes a link into a folder with dotfiles. Replace the file, not the link.
  const target = created ? path : realpathSync(path);
  const original = created ? '' : readFileSync(target, 'utf8');
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : '';
  const before = original.slice(bom.length).trim() === '' ? '{}\n' : original.slice(bom.length);

  let after: string;
  try {
    after = change(before);
    assertOnlyOursChanged(before, after);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    throw new Problem(`${path} was left untouched: ${error.message}.`);
  }

  const result: Change = { path, changed: after !== before, created, backup: null };
  if (result.changed && !created && isReadOnly(target)) {
    throw new Problem(`${path} was left untouched: it or its folder is read-only. Make it writable, then run this command again.`);
  }
  if (!result.changed || dryRun) return result;

  if (!created) {
    result.backup = join(backups, backupName(path));
    mkdirSync(backups, { recursive: true, mode: 0o700 });
    copyFileSync(target, result.backup);
    chmodSync(result.backup, 0o600);
  }
  if (removeIfEmpty && after.replace(/\s/g, '') === '{}') {
    rmSync(target);
    return result;
  }
  mkdirSync(dirname(target), { recursive: true });
  replaceFile(target, bom + after, created ? null : original);
  return result;
}

/** Whoever made it read-only meant it. Replacing the file would work all the same on some systems, so this is asked. */
function isReadOnly(path: string): boolean {
  if ((statSync(path).mode & 0o222) === 0) return true;
  try {
    for (const place of [path, dirname(path)]) accessSync(place, constants.W_OK);
    return false;
  } catch {
    return true;
  }
}

function replaceFile(target: string, text: string, expected: string | null): void {
  const draft = `${target}.${process.pid}.officommand-tmp`;
  try {
    writeFileSync(draft, text, { flush: true, mode: expected === null ? 0o600 : statSync(target).mode });
    // Claude Code writes this file too. Do not overwrite what it saved in the meantime.
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current !== expected) {
      throw new Problem(`${target} was changed by another program just now. Please try again.`);
    }
    renameWithPatience(draft, target);
  } finally {
    rmSync(draft, { force: true });
  }
}

/** On Windows a virus scanner or an editor can hold a file for a moment. */
function renameWithPatience(from: string, to: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      return renameSync(from, to);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) throw error;
      if (attempt === 10) throw new Problem(`${to} was left untouched: another program holds it (${code}). Please try again.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}
