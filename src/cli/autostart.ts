import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { z } from '../core/schema';
import { PROGRAM_FILES } from '../service/bundle';
import launcher from './autostart-launcher.mjs?raw';
import { Problem, type DataFolder } from './data';
import { nodeCommand } from './hooks';
import { foreignOffice, STARTED_BEFORE_UPDATE, waitFor, whoIsThere } from './running';
import { startupEntry, type StartupEntry } from './startup-entry';

export interface AutostartOptions {
  data: DataFolder;
  /** Folder with the built program in the project, also when a downloaded version runs. */
  dist: string;
  port: number;
  say: (line: string) => void;
  platform?: NodeJS.Platform;
  entry?: StartupEntry;
  node?: string;
  /** How long to wait for the office to answer. */
  patience?: number;
}

const OTHER_TERMINAL =
  'This terminal probably runs inside another app, such as\n' +
  'the Claude desktop app, which keeps such changes to itself. Open PowerShell from the Start menu and run the same\n' +
  'command there.';
const ONLY_WINDOWS = 'Starting together with the computer is only available on Windows for now.';
const settingsSchema = z.object({ files: z.array(z.string()).min(1), env: z.record(z.string(), z.string()) });

/** Documented limit for commands that Windows runs at sign-in. */
const MAX_COMMAND_LENGTH = 260;
const COMMAND = /^"[^"]+" --headless "([^"]+)" "([^"]+)"$/;

/** The console host without a window: Node.js is a console program and would otherwise open one. */
export function startupCommand(data: DataFolder, node: string, env = process.env): string {
  const host = join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'conhost.exe');
  const command = `"${host}" --headless "${node}" "${data.launcher}"`;
  const names = new Set(Object.keys(env).map((name) => name.toUpperCase()));
  if ([...command.matchAll(/%(?=([^%]+)%)/g)].some(([, name]) => names.has(name!.toUpperCase()))) {
    throw new Problem(`Windows would replace the part between the % signs in this command:\n${command}`);
  }
  if (command.length > MAX_COMMAND_LENGTH) {
    throw new Problem(
      `The paths are too long for Windows (${command.length} of ${MAX_COMMAND_LENGTH} characters):\n${command}\n` +
        'OFFICOMMAND_DATA_DIR can move the data folder to a shorter one.',
    );
  }
  return command;
}

/** Registers the start, then starts the office that very way. Whatever fails, nothing stays registered. */
export async function autostartOn(options: AutostartOptions): Promise<void> {
  const { data, dist, port, say, platform = process.platform, entry = startupEntry() } = options;
  if (platform !== 'win32') throw new Problem(ONLY_WINDOWS);
  const command = startupCommand(data, options.node ?? nodeCommand());
  const occupant = await whoIsThere(data, port);
  if (occupant === 'other') {
    throw new Problem(`Port ${port} is used by another program. Choose another "port" in ${data.config} first.`);
  }
  if (occupant === 'foreign') {
    throw new Problem(
      `${foreignOffice(data, port)} Choose another "port" in ${data.config} first.\n${STARTED_BEFORE_UPDATE}`,
    );
  }

  const env: Record<string, string> = { OFFICOMMAND_DATA_DIR: data.dir };
  if (process.env.OFFICOMMAND_PORT) env.OFFICOMMAND_PORT = process.env.OFFICOMMAND_PORT;
  const files = PROGRAM_FILES.map((file) => join(dist, file));
  writeFileSync(data.launcher, launcher, { mode: 0o600 });
  writeFileSync(data.autostart, JSON.stringify({ files, env }, null, 2), { mode: 0o600 });

  try {
    entry.write(command);
    if (entry.read().command !== command) throw new Problem(`Windows does not see the new entry. ${OTHER_TERMINAL}`);
    if (occupant === 'nobody') await startHidden(command, entry, options);
  } catch (error) {
    clear(data, entry);
    throw error;
  }
  say('Autostart is on: the office starts in the background when you sign in to Windows.');
  if (occupant === 'us') {
    say('It is running already, so starting in the background was not tried now. To try it: npm run stop, then');
    say('npm run autostart -- on');
  } else {
    say(`It is running now, without a window: http://127.0.0.1:${port}/app/`);
  }
  say('The first time in a browser, open it with: npm start');
  say('To stop it: npm run stop');
}

async function startHidden(
  command: string,
  entry: StartupEntry,
  { data, port, patience = 15_000 }: AutostartOptions,
): Promise<void> {
  const logged = existsSync(data.log) ? statSync(data.log).size : 0;
  entry.run(command);
  if (await waitFor(data, port, (occupant) => occupant === 'us', patience)) return;
  const log = existsSync(data.log) ? readFileSync(data.log).subarray(logged).toString('utf8').trim() : '';
  throw new Problem(`The office did not start in the background, so autostart stays off.\n${log || 'It left no message.'}`);
}

export function autostartOff({ data, say, platform = process.platform, entry = startupEntry() }: AutostartOptions): void {
  if (platform !== 'win32') return say(ONLY_WINDOWS);
  if (!entry.read().command) return say('Autostart is off already.');
  entry.remove();
  if (entry.read().command) throw new Problem(`Windows still has the entry. ${OTHER_TERMINAL}`);
  clear(data, entry);
  say('Autostart is off. An office that is running now goes on; to stop it: npm run stop');
}

function clear(data: DataFolder, entry: StartupEntry): void {
  entry.remove();
  for (const path of [data.launcher, data.autostart]) rmSync(path, { force: true });
}

/** Whether Windows starts the office of this very data folder. */
export function startsThis({ data, platform = process.platform, entry = startupEntry() }: AutostartOptions): boolean {
  return platform === 'win32' && entry.read().command?.includes(`"${data.launcher}"`) === true;
}

export function autostartStatus(options: AutostartOptions): void {
  const { data, dist, say, platform = process.platform, entry = startupEntry() } = options;
  if (platform !== 'win32') return say(ONLY_WINDOWS);
  const { command, switchedOff } = entry.read();
  if (!command) return say('Autostart is off. To switch it on: npm run autostart -- on');
  const fault = findFault(command, dist);
  if (fault) say(`Autostart is on but does not work as it should. ${fault}\nTo repair it: npm run autostart -- on`);
  else if (switchedOff) say('Autostart is switched off in Windows, under "Startup apps". Switch it on there again.');
  else say('Autostart is on.');
  say(`Log: ${data.log}`);
}

function findFault(command: string, dist: string): string | null {
  const [, node, script] = COMMAND.exec(command) ?? [];
  if (!node || !script) return 'The entry has an unexpected form.';
  if (!existsSync(node)) return `Node.js is no longer here: ${node}`;
  let files: string[];
  try {
    files = settingsSchema.parse(JSON.parse(readFileSync(join(dirname(script), 'autostart.json'), 'utf8'))).files;
  } catch {
    return `Its settings are missing or damaged: ${dirname(script)}`;
  }
  const missing = [script, ...files].find((file) => !existsSync(file));
  if (missing) return `The program is no longer here, perhaps because the project folder was moved: ${missing}`;
  if (relative(dirname(dirname(files[0]!)), dist) !== '') return `It starts another copy of the program: ${files[0]}`;
  return null;
}
