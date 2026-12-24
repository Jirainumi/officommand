import { BACKGROUND_KINDS, type BackgroundKind } from '../core/activity';
import { programName, RUNNERS, stepKind, wordsOf, WRAPPERS } from './command';

/** More than anybody runs at once. */
const MOST_TASKS = 100;
const OVER =
  /^(completed?|done|finished|success|succeeded|failed|error(ed)?|killed|stopped|cancell?ed|aborted|timed[ _-]?out|exited|ended|terminated)$/i;

/** Tools that have a subcommand for their server. */
const FRAMEWORKS = new Set('vite react-native expo astro nuxt ng gatsby remix wrangler rails hugo manage'.split(' '));
const SHELLS = new Set('powershell pwsh bash sh zsh cmd'.split(' '));
const SERVER_TASK = /^(dev|develop|start|serve|server|runserver|preview|watch)([:_-]|$)/;
const SERVER_PROGRAM =
  /^((run|start)[-_])?(dev|start|serve|server|preview|watch)([-_]server)?$|^(vite|nodemon|emulator|http\.server|(http|live|json|webpack-dev)-server)$/;

/**
 * Reduces the `background_tasks` of a `Stop` to the one word that says most about the work going on after the turn.
 * `undefined` when nothing in there is work that ends by itself. Subagents are left out: they send their own events.
 */
export function backgroundWork(tasks: unknown): BackgroundKind | undefined {
  if (!Array.isArray(tasks)) return undefined;
  return strongest(tasks.slice(0, MOST_TASKS).map(taskKind));
}

const strongest = (kinds: (BackgroundKind | undefined)[]) => BACKGROUND_KINDS.find((kind) => kinds.includes(kind));

function taskKind(task: unknown): BackgroundKind | undefined {
  if (typeof task !== 'object' || task === null) return undefined;
  const { type, status, command } = task as Record<string, unknown>;
  if (typeof status === 'string' && OVER.test(status)) return undefined;
  if (type === 'workflow') return 'workflow';
  if (type === 'MCP task') return 'mcp';
  if (type !== 'shell' && type !== 'monitor') return undefined;
  if (typeof command === 'string') return shellWork(command.slice(0, 2_000));
  return type === 'shell' ? 'other' : undefined;
}

function shellWork(line: string): BackgroundKind | undefined {
  // A single `&` separates commands too, but not in `2>&1` and `&>file`.
  const pipelines = line
    .split(/&&|[;\n]|(?<![>&])&(?![>&])/)
    .filter((part) => part.trim())
    .map((part) => part.split(/\|\|?/));
  // Whatever has another command behind it was not meant to run forever.
  if (pipelines.at(-1)?.some(runsForever)) return undefined;
  return strongest(pipelines.flat().map(stepKind)) ?? 'other';
}

function runsForever(step: string): boolean {
  const kind = stepKind(step);
  const words = wordsOf(step);
  if (kind === 'read') return words.some((word) => /^-(\d*f|-follow(=.*)?|wait)$/i.test(word));
  // `gh run watch` ends together with what it watches.
  if (kind === 'git' || kind === 'search' || kind === 'install') return false;
  if (words.some((word) => /^--watch(all)?(=true)?$/i.test(word))) return true;

  const { program, args } = parse(step);
  if (/^(tsc|webpack|rollup)$/.test(program) && words.includes('-w')) return true;
  const task = scriptName(args[0] ?? '');
  if (kind !== 'other') return /(^|[:_-])(watch|serve)$/.test(task);
  if (SHELLS.has(program)) {
    return SERVER_PROGRAM.test(scriptName(args.find((arg) => /\.(ps1|sh|bat|cmd)$/i.test(arg)) ?? ''));
  }
  if (SERVER_PROGRAM.test(program)) return true;
  return (RUNNERS.has(program) || FRAMEWORKS.has(program)) && (SERVER_TASK.test(task) || /[:_-]watch$/.test(task));
}

/** The program that does the work, and its arguments without options. */
function parse(step: string): { program: string; args: string[] } {
  // The folder or package behind these options would look like the name of a task.
  const plain = step.replace(/\s(--prefix|--cwd|--dir|--filter|--workspace|-C|-w)[ =][^\s-]\S*/g, '');
  const words = wordsOf(plain).filter((word) => !word.startsWith('-'));
  const start = words.findIndex((word) => !WRAPPERS.has(programName(word)) && !/^\d+$/.test(word));
  if (start < 0) return { program: '', args: [] };
  const program = scriptName(words[start]!);
  const args = words.slice(start + 1);
  if (!RUNNERS.has(program)) return { program, args };
  if (['exec', 'dlx', 'x'].includes(args[0] ?? '')) return { program: scriptName(args[1] ?? ''), args: args.slice(2) };
  return { program, args: args[0] === 'run' ? args.slice(1) : args };
}

const scriptName = (word: string) => programName(word).replace(/\.([cm]?[jt]s|py)$/, '');
