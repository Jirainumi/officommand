import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import type { Language } from '../core/language';
import type { FailureCode } from '../core/protocol';
import { z } from '../core/schema';
import { SESSION_STATUSES, type SessionStatus } from '../core/session';
import { MUTE } from '../hook/mute';

export interface Question {
  sessionId: string;
  /** Set when the question is about a subagent: its task, or its type when the task is unknown. */
  subagent: string | null;
  question: string;
  language: Language;
}

export interface ClaudeOptions {
  /** Folder to run in. It holds the settings file named below. */
  folder: string;
  timeoutMs: number;
  env: NodeJS.ProcessEnv;
}

const MAX_ANSWER_LENGTH = 12_000;

/** Written into the data folder and passed by its bare name, so that no quotes have to survive a command line. */
export const CHAT_SETTINGS_FILE = 'chat-settings.json';
/** No hooks, neither ours nor anybody else's: the copy leaves no trace in the office and runs no programs. */
export const CHAT_SETTINGS = { disableAllHooks: true };

/**
 * A copy of the session that is never saved and has no tools at all: it can talk about the conversation, but not
 * read, write or run anything. Everything here is fixed text apart from the session id, which is a UUID. The
 * question goes through standard input.
 */
export const chatArguments = (sessionId: string) => [
  '-p',
  'Follow the instructions on standard input.',
  '--resume',
  sessionId,
  '--fork-session',
  '--no-session-persistence',
  '--tools',
  '',
  '--disallowedTools',
  'mcp__*',
  '--strict-mcp-config',
  '--disable-slash-commands',
  '--permission-mode',
  'dontAsk',
  '--settings',
  CHAT_SETTINGS_FILE,
  '--max-turns',
  '1',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
];

function instructions({ subagent, question, language }: Question): string {
  return [
    'You are a temporary, read-only copy of this conversation. The user is watching the original at work and',
    'asks you about it. Nothing you say reaches the original, and you have no tools.',
    'Do not continue the work. Answer from what has happened in the conversation so far: what is being done,',
    'why, and what comes next. If you do not know something, say so.',
    `Answer in ${language === 'tr' ? 'Turkish' : 'English'}, in at most five short sentences, without headings or code blocks.`,
    ...(subagent ? [`The question is about the subagent working on: ${subagent}`] : []),
    '',
    'Question:',
    question,
  ].join('\n');
}

/** Resolves with `null` when the answer is complete, otherwise with the reason why it is not. */
export async function askClaude(
  question: Question,
  options: ClaudeOptions,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<FailureCode | null> {
  const program = findClaude(options.env);
  if (!program) return 'claudeMissing';
  if (signal.aborted) return 'failed';

  let outcome: FailureCode | null = 'failed';
  let length = 0;
  let rest = '';
  const { timedOut } = await run(program, chatArguments(question.sessionId), instructions(question), options, signal, (chunk, stop) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop()!;
    for (const message of lines.map(parse)) {
      const text = textOf(message);
      if (text && length < MAX_ANSWER_LENGTH) {
        length += text.length;
        onText(text);
        if (length >= MAX_ANSWER_LENGTH) {
          outcome = null;
          stop();
        }
      }
      if (message?.type !== 'result') continue;
      if (length === 0 && !message.is_error && message.result) {
        length = message.result.length;
        onText(message.result);
      }
      outcome = message.is_error || length === 0 ? 'failed' : null;
    }
  });
  return timedOut ? 'timedOut' : signal.aborted ? 'failed' : outcome;
}

/** Everything in the list that we look at. The rest, such as names and folders, is dropped here. */
const sessionListSchema = z.array(
  z.object({
    sessionId: z.string().optional(),
    status: z.enum(SESSION_STATUSES).optional().catch(undefined),
  }),
);
/** Far more than any real list. */
const MAX_LIST_LENGTH = 1_000_000;
/** An address on this computer where nobody listens. */
const NOWHERE = 'http://127.0.0.1:9';
/**
 * For this call only, which reads nothing but local files. The first two are what Claude Code documents, but it still
 * connects to Anthropic then (seen with 2.1.358). A proxy that leads nowhere keeps it from that. Both spellings,
 * because the user may have set either.
 */
const NO_TRAFFIC = {
  DISABLE_AUTOUPDATER: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  ...{ https_proxy: NOWHERE, HTTPS_PROXY: NOWHERE, http_proxy: NOWHERE, HTTP_PROXY: NOWHERE },
  ...{ no_proxy: '', NO_PROXY: '' },
};
/** A session can be open twice. The later one in this order counts, so that nobody who waits is overlooked. */
const BY_CAUTION = ['idle', 'busy', undefined, 'waiting'] as const;

/** The status of every running session by its id, `undefined` if it has none. `null` if there was no usable answer. */
export async function sessionStatuses(
  options: ClaudeOptions,
  signal: AbortSignal,
): Promise<Map<string, SessionStatus | undefined> | null> {
  const program = findClaude(options.env);
  if (!program || signal.aborted) return null;
  try {
    let output = '';
    const env = { ...options.env, ...NO_TRAFFIC };
    const { code } = await run(program, ['agents', '--json'], '', { ...options, env }, signal, (chunk, stop) => {
      output += chunk;
      if (output.length > MAX_LIST_LENGTH) stop();
    });
    // Stopped for its length, it can still have ended by itself first, and then with 0.
    if (code !== 0 || output.length > MAX_LIST_LENGTH || signal.aborted) return null;
    const statuses = new Map<string, SessionStatus | undefined>();
    for (const { sessionId, status } of sessionListSchema.parse(JSON.parse(output))) {
      if (sessionId === undefined) continue;
      const known = statuses.has(sessionId) ? BY_CAUTION.indexOf(statuses.get(sessionId)) : -1;
      if (BY_CAUTION.indexOf(status) > known) statuses.set(sessionId, status);
    }
    return statuses;
  } catch {
    return null;
  }
}

/** Runs Claude Code until it ends, takes too long or is not wanted any more. `stop` ends it early. */
function run(
  program: string,
  args: string[],
  input: string,
  { folder, timeoutMs, env }: ClaudeOptions,
  signal: AbortSignal,
  onOutput: (chunk: string, stop: () => void) => void,
): Promise<{ code: number | null; timedOut: boolean }> {
  const child = start(program, args, folder, childEnvironment(env));
  return new Promise((resolve) => {
    let timedOut = false;
    const stop = () => killTree(child);
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeoutMs);
    signal.addEventListener('abort', stop);

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => onOutput(chunk, stop));
    // Kept quiet: it can contain parts of the conversation.
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.stdin.end(input);

    const finish = (code: number | null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      resolve({ code, timedOut });
    };
    child.on('error', () => finish(null));
    child.on('close', finish);
  });
}

interface Message {
  type?: string;
  is_error?: boolean;
  result?: string;
  event?: { delta?: { type?: string; text?: string } };
}

function parse(line: string): Message | null {
  try {
    return JSON.parse(line) as Message;
  } catch {
    return null;
  }
}

function textOf(message: Message | null): string {
  const delta = message?.type === 'stream_event' ? message.event?.delta : undefined;
  return delta?.type === 'text_delta' && typeof delta.text === 'string' ? delta.text : '';
}

/**
 * Looks only in absolute folders, so a `claude` lying in the current folder is never started. The last one is where
 * the official installer puts it, often without adding it to PATH.
 */
export function findClaude(env: NodeJS.ProcessEnv): string | null {
  const windows = process.platform === 'win32';
  const names = windows ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const home = (windows ? env.USERPROFILE : env.HOME) ?? '';
  for (const folder of [...(env.PATH ?? env.Path ?? '').split(delimiter), join(home, '.local', 'bin')]) {
    if (!isAbsolute(folder)) continue;
    for (const name of names) if (existsSync(join(folder, name))) return join(folder, name);
  }
  return null;
}

function childEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const child: NodeJS.ProcessEnv = { ...env, [MUTE]: '1' };
  // Left over when the service was started from a terminal inside Claude Code; they would mark this as its child.
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID']) delete child[name];
  return child;
}

function start(
  program: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): ChildProcessWithoutNullStreams {
  const options = { cwd, env, windowsHide: true };
  if (!program.endsWith('.cmd')) {
    // A process group of its own, so that everything it starts can be stopped with it.
    return spawn(program, args, { ...options, detached: process.platform !== 'win32' });
  }
  // npm installs a batch file, which only cmd.exe can run. The arguments contain nothing cmd.exe would interpret.
  const line = [program, ...args].map((word) => `"${word}"`).join(' ');
  return spawn(env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
    ...options,
    windowsVerbatimArguments: true,
  });
}

function killTree(child: ChildProcessWithoutNullStreams): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}
