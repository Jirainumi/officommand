import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { DEFAULT_PORT } from '../core/runtime';
import { VERSION } from '../core/version';
import { recordedVersion } from '../service/versions';
import {
  dataFolder,
  deleteData,
  loadConfig,
  prepareData,
  Problem,
  readInstalls,
  refuseForeign,
} from './data';
import { autostartOff, autostartOn, autostartStatus, startsThis } from './autostart';
import { findNewer, isChangedCopy, isDownloaded, PROJECT_PROGRAM } from './hand-over';
import { hookState, installHooks, settingsPath, uninstallHooks, type HookState, type Scope } from './hooks';
import { simulate } from './simulate';
import { stopRunning, whoIsThere } from './running';
import { start } from './start';
import { beginSwitch, SWITCH, switchTo } from './switch';
import type { Change } from './settings-file';

const HELP = `Officommand ${VERSION}

  npm run setup                         prepare everything and choose where the hooks go
  npm start                             start the service and open the office
  npm run stop                          stop the service, also one without a window
  npm run autostart -- on               start it in the background when you sign in to Windows
  npm run autostart -- off              do not do that any more
  npm run autostart -- status           show whether that is on and works
  npm run hooks -- status               show where the hooks are installed
  npm run hooks -- install              install them for all projects
  npm run hooks -- uninstall            remove them everywhere
  npm run simulate                      send made-up events to the running service
  npm run remove                        remove the hooks and, if you agree, the data folder

Options
  --project <folder>    setup, hooks: only this project
  --dry-run             hooks install, hooks uninstall, remove: show what would change, change nothing
  --hooks <where>       setup: all, project or none, instead of asking
  --no-open             start: do not open the browser, print an address for it instead
  --no-code             start: with --no-open, do not print that address
  --speed <number>      simulate: 1 takes half a minute
  --version             show the version and do nothing else
  --delete-data         remove: delete the data folder without asking
  --keep-data           remove: keep it without asking`;

const say = (line = '') => void process.stdout.write(`${line}\n`);
const data = dataFolder();


async function main(): Promise<void> {
  // Bringing the old version back must not depend on the new one.
  const newer = process.argv[2] === SWITCH ? null : await findNewer(data, dist);
  if (newer) {
    try {
      return void (await import(/* @vite-ignore */ pathToFileURL(newer).href));
    } catch {
      // It cannot even be read. This one still works.
    }
  }

  const { values, positionals } = readArguments();
  const [command = 'help', action, ...rest] = positionals;
  // Tried by an update before the switch, so it must not touch anything.
  if (values.version) return say(VERSION);
  if (values.help || command === 'help') return say(HELP);
  if (rest.length > 0 || (action && !['hooks', 'autostart', SWITCH].includes(command))) {
    throw new Problem(`I do not understand "${positionals.join(' ')}".\n\n${HELP}`);
  }
  // Some versions of npm for PowerShell keep the option to themselves and leave only this trace of it.
  const dryRun = values['dry-run'] || process.env.npm_config_dry_run === 'true';
  const wanted = positionals.join(' ');
  if (dryRun && !['hooks install', 'hooks uninstall', 'remove'].includes(wanted)) {
    throw new Problem(
      `"${wanted}" has no dry run, so it was not carried out. --dry-run works with hooks install, hooks uninstall and\n` +
        'remove. If you did not ask for it, it is switched on in the settings of npm: npm config delete dry-run',
    );
  }
  const scope: Scope = values.project
    ? { kind: 'project', folder: projectFolder(values.project) }
    : { kind: 'all' };

  switch (command) {
    case 'setup':
      return setup(values.hooks, scope);
    case 'start': {
      prepareData(data, builtHook());
      let stopping = false;
      const stop = (next: string | null) => {
        if (stopping) process.exit(1);
        stopping = true;
        if (next) say(`Version ${next} takes over now and goes on without this window until you stop it with: npm run stop`);
        else say('Stopping.');
        void service?.close().then(() => process.exit(0));
      };
      const service = await start(data, join(dist, 'web'), {
        openBrowser: !values['no-open'],
        showCode: !values['no-code'],
        say,
        onStop: (next) => stopping || stop(next),
        updates: {
          isChanged: () => isChangedCopy(join(program, '..')),
          onTrial: isDownloaded(data, dist) && recordedVersion(data.dir) !== VERSION,
          replaceWith(version) {
            // What every start does first. If it fails now, neither version could start once this office is closed.
            prepareData(data, builtHook());
            beginSwitch({ data, dist, port: service!.port }, version);
          },
        },
      });
      if (service) for (const signal of STOP_SIGNALS) process.on(signal, () => stop(null));
      return;
    }
    case SWITCH:
      if (!action) break;
      // The port of the office that is running. The settings may say something else by now, or nothing at all.
      return switchTo(action, { data, dist, port: Number(process.env.OFFICOMMAND_PORT), say });
    case 'stop':
      return say(await stopRunning(data, portInUse()));
    case 'autostart':
      if (action === 'on') {
        prepareData(data, builtHook());
        return autostartOn(autostartOptions());
      }
      if (action === 'off') return autostartOff(autostartOptions());
      if (action === 'status' || !action) return autostartStatus(autostartOptions());
      break;
    case 'hooks':
      if (action === 'install') return install(scope, dryRun);
      if (action === 'uninstall') return uninstall(values.project ? [settingsPath(scope)] : allPaths(), dryRun);
      if (action === 'status' || !action) return status(values.project ? [settingsPath(scope)] : allPaths());
      break;
    case 'simulate': {
      const speed = Number(values.speed);
      if (!(speed > 0)) throw new Problem('--speed has to be a number above 0.');
      if (!existsSync(data.token)) throw new Problem('Nothing is set up yet. Run: npm run setup');
      say('Two made-up sessions are visiting the office.');
      const sent = await simulate(data, loadConfig(data).port, speed);
      return say(`Done, ${sent} events were sent.`);
    }
    case 'remove':
      return remove(dryRun, values['delete-data'], values['keep-data']);
  }
  throw new Problem(`I do not understand "${positionals.join(' ')}".\n\n${HELP}`);
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', default: false },
        project: { type: 'string' },
        hooks: { type: 'string' },
        speed: { type: 'string', default: '1' },
        'dry-run': { type: 'boolean', default: false },
        'no-open': { type: 'boolean', default: false },
        'no-code': { type: 'boolean', default: false },
        'delete-data': { type: 'boolean', default: false },
        'keep-data': { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    throw new Problem(`${(error as Error).message}\n\n${HELP}`);
  }
}

const dist = join(import.meta.dirname, '..');
const builtHook = () => join(dist, 'hook', 'hook.mjs');
/** The one in the project folder. Autostart points to it, because it always finds the version that is to run. */
const program = isDownloaded(data, dist) ? (process.env[PROJECT_PROGRAM] ?? dist) : dist;
// For the version that we hand over to, in this process or in another one.
process.env[PROJECT_PROGRAM] = program;
const autostartOptions = () => ({ data, dist: program, port: portInUse(), say });
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const;

function projectFolder(path: string): string {
  // npm changes into its own folder first and leaves the original one here.
  const folder = resolve(process.env.INIT_CWD ?? process.cwd(), path);
  if (!existsSync(folder)) throw new Problem(`There is no folder ${folder}.`);
  return folder;
}

/** `null` when nobody is there to answer. */
async function question(text: string): Promise<string | null> {
  if (!process.stdin.isTTY) return null;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question(text)).trim();
  } finally {
    prompt.close();
  }
}

async function setup(choice: string | undefined, scope: Scope): Promise<void> {
  const { port } = prepareData(data, builtHook());
  say(`Settings and token are in ${data.dir}. The service will use port ${port}.\n`);

  let where = choice ?? (scope.kind === 'project' ? 'project' : undefined);
  if (!where) {
    say('Hooks tell Officommand what Claude Code is doing. Where should they be installed?');
    say(`  1  for all projects    ${settingsPath({ kind: 'all' })}`);
    say('  2  for one project     .claude/settings.local.json in its folder');
    say('  3  not now');
    const answer = await question('Your choice [1/2/3]: ');
    if (answer === null) say('Nobody is here to answer, so no hooks were installed.');
    where = { '1': 'all', '2': 'project' }[answer ?? ''] ?? 'none';
  }
  if (where === 'project' && scope.kind === 'all') {
    const folder = await question('Folder of the project: ');
    if (!folder) throw new Problem('Name the project with --project <folder>.');
    scope = { kind: 'project', folder: projectFolder(folder) };
  }
  if (!['all', 'project', 'none'].includes(where)) throw new Problem('--hooks has to be all, project or none.');
  if (where === 'none') say('You can install the hooks later with: npm run hooks -- install');
  else install(where === 'all' ? { kind: 'all' } : scope, false);
  say('\nReady. Start the office with: npm start');
  if (process.platform === 'win32') say('To have it start with the computer: npm run autostart -- on');
}

function report({ path, changed, created, backup }: Change, dryRun: boolean, verb: string): void {
  if (!changed) return say(`Nothing to do: ${path}`);
  say(`${dryRun ? 'Would change' : verb}: ${path}${created ? ' (new file)' : ''}`);
  if (backup) say(`Backup: ${backup}`);
}

function install(scope: Scope, dryRun: boolean): void {
  if (!dryRun) prepareData(data, builtHook());
  const change = installHooks(data, settingsPath(scope), dryRun);
  report(change, dryRun, 'Hooks installed');
  if (dryRun) return;
  if (scope.kind === 'project' && change.created) {
    say('This file holds paths of this computer. If the project is in git, keep it out: add .claude/settings.local.json to .gitignore');
  }
  say('Claude Code usually notices this by itself. If an open session does not show up, restart it.');
}

/** The settings of all projects, and every project we have ever been installed for. */
const allPaths = () => [
  ...new Set([settingsPath({ kind: 'all' }), ...readInstalls(data).map(({ path }) => path)]),
];

const uninstall = (paths: string[], dryRun: boolean) =>
  doAll(paths.map((path) => () => report(uninstallHooks(data, path, dryRun), dryRun, 'Hooks removed')));

/** One problem does not keep the other steps from being done. */
function doAll(steps: (() => void)[]): void {
  const problems: string[] = [];
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      problems.push(error.message);
    }
  }
  if (problems.length > 0) throw new Problem(problems.join('\n'));
}

function status(paths: string[]): void {
  const words: Record<HookState, string> = {
    installed: 'installed',
    outdated: 'installed, but not up to date. Run: npm run hooks -- install',
    absent: 'not installed',
    broken: 'cannot be read as settings; it will not be touched',
  };
  for (const path of paths) say(`${words[hookState(data, path)]}: ${path}`);
}

/** Settings that cannot be read must not stand in the way of removing them. */
function portInUse(): number {
  try {
    return loadConfig(data).port;
  } catch {
    return DEFAULT_PORT;
  }
}

function removeAutostart(dryRun: boolean): void {
  if (!startsThis(autostartOptions())) return;
  if (dryRun) say('Would switch autostart off.');
  else autostartOff(autostartOptions());
}

async function remove(dryRun: boolean, deleteIt: boolean, keepIt: boolean): Promise<void> {
  doAll([() => removeAutostart(dryRun), () => uninstall(allPaths(), dryRun)]);
  if (!existsSync(data.dir)) return;
  if (dryRun) return say(`Would ask before deleting ${data.dir}`);
  const agreed =
    !keepIt &&
    (deleteIt ||
      /^y(es)?$/i.test(
        (await question(`Also delete ${data.dir} with your settings, the token, the backups, the saved office and downloaded versions? [y/N] `)) ?? '',
      ));
  if (!agreed) return say(`Kept: ${data.dir}`);
  if ((await whoIsThere(data, portInUse())) === 'us') {
    throw new Problem(
      `Officommand is still running and would write to ${data.dir} again.\n` +
        'Stop it with: npm run stop\nThen run this command once more. The folder was not deleted.',
    );
  }
  refuseForeign(data);
  deleteData(data);
  say(existsSync(data.dir) ? `Deleted our files in ${data.dir}. Other files are still there.` : `Deleted: ${data.dir}`);
  say('Now you can delete this project folder as well.');
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Problem ? error.message : (error as Error).stack}\n`);
  process.exitCode = 1;
});
