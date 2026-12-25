import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DATA_FOLDER, DEFAULT_PORT } from '../core/runtime';
import { z } from '../core/schema';
import { MUTE } from '../hook/mute';
import { CHAT_SETTINGS_FILE } from '../service/claude';
import { draftOf } from '../service/disk';
import { OFFICE_FILE } from '../service/memory';
import { UPDATES_FILE } from '../service/updates';
import { deleteVersions, VERSION_FILE, VERSIONS_FOLDER } from '../service/versions';

/** A problem the user can solve. Shown as a plain sentence, without a stack trace. */
export class Problem extends Error {}

type Env = NodeJS.ProcessEnv;

export function dataFolder(env: Env = process.env) {
  const dir = resolve(env.OFFICOMMAND_DATA_DIR || join(homedir(), DATA_FOLDER));
  return {
    dir,
    config: join(dir, 'config.json'),
    token: join(dir, 'token'),
    hook: join(dir, 'hook.mjs'),
    installs: join(dir, 'installs.json'),
    chatSettings: join(dir, CHAT_SETTINGS_FILE),
    office: join(dir, OFFICE_FILE),
    officeDraft: join(dir, draftOf(OFFICE_FILE)),
    launcher: join(dir, 'autostart.mjs'),
    autostart: join(dir, 'autostart.json'),
    background: join(dir, 'background.mjs'),
    log: join(dir, 'autostart.log'),
    updates: join(dir, UPDATES_FILE),
    updatesDraft: join(dir, draftOf(UPDATES_FILE)),
    version: join(dir, VERSION_FILE),
    versionDraft: join(dir, draftOf(VERSION_FILE)),
    versions: join(dir, VERSIONS_FOLDER),
    backups: join(dir, 'backups'),
  };
}
export type DataFolder = ReturnType<typeof dataFolder>;

const portSchema = z.number().int().min(1).max(65_535);
const configSchema = z.strictObject({
  port: portSchema.default(DEFAULT_PORT),
  fileNames: z.boolean().default(false),
  chat: z.boolean().default(false),
});
export type Config = z.infer<typeof configSchema>;

export function loadConfig(data: DataFolder, env: Env = process.env): Config {
  let config: Config;
  try {
    config = configSchema.parse(existsSync(data.config) ? readJson(data.config) : {});
  } catch (error) {
    const why = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
    throw new Problem(`The settings in ${data.config} cannot be used:\n${why}`);
  }
  if (!env.OFFICOMMAND_PORT) return config;
  const port = portSchema.safeParse(Number(env.OFFICOMMAND_PORT));
  if (!port.success) throw new Problem(`OFFICOMMAND_PORT is not a port number: ${env.OFFICOMMAND_PORT}`);
  return { ...config, port: port.data };
}

/** Creates whatever is missing and refreshes the hook. Existing settings and the token stay as they are. */
export function prepareData(data: DataFolder, builtHook: string, env: Env = process.env): Config {
  refuseForeign(data);
  mkdirSync(data.backups, { recursive: true, mode: 0o700 });
  const config = loadConfig(data, env);
  // Before the others: it is what the folder is recognised by.
  copyFileSync(builtHook, data.hook);
  if (!existsSync(data.config)) writePrivate(data.config, `${JSON.stringify(config, null, 2)}\n`);
  if (!existsSync(data.token)) writePrivate(data.token, `${randomBytes(32).toString('base64url')}\n`);
  return config;
}

/**
 * Our hook always names this variable. In a folder without our hook, files with our names belong to somebody else.
 * Settings may be there: they are checked when they are read, and never replaced.
 */
export function refuseForeign(data: DataFolder): void {
  if (existsSync(data.hook) && readFileSync(data.hook, 'utf8').includes(MUTE)) return;
  const shared = [data.dir, data.backups, data.config];
  const foreign = Object.values(data).filter((path) => !shared.includes(path) && existsSync(path));
  if (foreign.length === 0) return;
  throw new Problem(
    `These files are in the way and do not look like ours. They were left alone:\n${foreign.join('\n')}\n` +
      'Move them, or delete them if they are left over from Officommand. OFFICOMMAND_DATA_DIR can name another folder.',
  );
}

export function readToken(data: DataFolder): string {
  const token = readFileSync(data.token, 'utf8').trim();
  if (!token) throw new Problem(`The token is empty. Delete this file and start again: ${data.token}`);
  return token;
}

/** Settings files we have put hooks into, so that a full uninstall finds all of them. */
export interface Install {
  path: string;
  /** The file did not exist before us. */
  created: boolean;
}
const installsSchema = z.array(z.object({ path: z.string(), created: z.boolean() }));

export function readInstalls(data: DataFolder): Install[] {
  try {
    return installsSchema.parse(readJson(data.installs));
  } catch {
    return [];
  }
}

export function rememberInstall(data: DataFolder, install: Install): void {
  const others = readInstalls(data).filter(({ path }) => path !== install.path);
  const before = readInstalls(data).find(({ path }) => path === install.path);
  writePrivate(data.installs, JSON.stringify([...others, before ?? install], null, 2));
}

export function forgetInstall(data: DataFolder, path: string): void {
  if (!existsSync(data.installs)) return;
  const others = readInstalls(data).filter((install) => install.path !== path);
  writePrivate(data.installs, JSON.stringify(others, null, 2));
}

export const backupName = (path: string) => `${new Date().toISOString().replace(/[:.]/g, '-')}-${basename(path)}`;
const BACKUP_NAME = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-settings(\.local)?\.json$/;

/** Deletes our own files by name. A folder itself goes only when nothing else is in it. */
export function deleteData(data: DataFolder): void {
  const { dir, backups, versions, hook, ...files } = data;
  const copies = existsSync(backups) ? readdirSync(backups).filter((name) => BACKUP_NAME.test(name)) : [];
  for (const path of [...Object.values(files), ...copies.map((name) => join(backups, name))]) rmSync(path, { force: true });
  deleteVersions(dir, null);
  // Last: without it, whatever could not be deleted would look like somebody else's.
  rmSync(hook, { force: true });
  for (const folder of [backups, versions, dir]) {
    try {
      rmdirSync(folder);
    } catch {
      // Something that is not ours is in there, or it is already gone.
    }
  }
}

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

const writePrivate = (path: string, text: string) => writeFileSync(path, text, { mode: 0o600 });
