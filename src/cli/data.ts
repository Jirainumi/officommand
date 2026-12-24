import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DATA_FOLDER, DEFAULT_PORT } from '../core/runtime';
import { z } from '../core/schema';
import { CHAT_SETTINGS_FILE } from '../service/claude';
import { OFFICE_DRAFT, OFFICE_FILE } from '../service/memory';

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
    officeDraft: join(dir, OFFICE_DRAFT),
    launcher: join(dir, 'autostart.mjs'),
    autostart: join(dir, 'autostart.json'),
    log: join(dir, 'autostart.log'),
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
  mkdirSync(data.backups, { recursive: true, mode: 0o700 });
  const config = loadConfig(data, env);
  if (!existsSync(data.config)) writePrivate(data.config, `${JSON.stringify(config, null, 2)}\n`);
  if (!existsSync(data.token)) writePrivate(data.token, `${randomBytes(32).toString('base64url')}\n`);
  copyFileSync(builtHook, data.hook);
  return config;
}

export const readToken = (data: DataFolder) => readFileSync(data.token, 'utf8').trim();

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

/** Deletes our own files by name. The folder itself goes only when nothing else is in it. */
export function deleteData(data: DataFolder): void {
  const { dir, backups, ...files } = data;
  for (const path of Object.values(files)) rmSync(path, { force: true });
  rmSync(backups, { recursive: true, force: true });
  try {
    rmdirSync(dir);
  } catch {
    // Something that is not ours is in there, or it is already gone.
  }
}

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

const writePrivate = (path: string, text: string) => writeFileSync(path, text, { mode: 0o600 });
