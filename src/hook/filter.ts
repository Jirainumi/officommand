import type { HookEvent } from '../core/event';
import { ERROR_KINDS, EVENT_NAMES, type EventName } from '../core/event-names';
import { blocksOnUser, endsWithQuestion, leavesQuestion } from './asks';
import { backgroundWork } from './background';
import { commandKind } from './command';

type Input = Record<string, unknown>;

export interface FilterOptions {
  at: number;
  /** `CLAUDE_PROJECT_DIR`: where the session was started. `cwd` may have moved into a subfolder. */
  projectDir?: string | undefined;
  /** The user's choice to send file names. */
  fileNames: boolean;
}

const ID = /^[\w@.:-]{1,128}$/;
const SHELLS = new Set(['Bash', 'PowerShell', 'Monitor']);
const LAUNCHERS = new Set(['Agent', 'Task']);
const FILE_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const TOOL_EVENTS = new Set<EventName>([
  'PreToolUse',
  'PermissionRequest',
  'PermissionDenied',
  'PostToolUse',
  'PostToolUseFailure',
]);

/**
 * Builds the event from scratch out of the few fields that may leave this process. Nothing is copied over as a
 * whole, so a field Claude Code adds tomorrow stays here too. `null` means there is nothing to report.
 */
export function toHookEvent(input: unknown, options: FilterOptions): HookEvent | null {
  if (!isObject(input)) return null;
  const event = eventName(input);
  const session = id(input.session_id);
  if (!event || !session) return null;

  const agent = id(input.agent_id);
  // Without a usable id this would look like the main agent starting or stopping.
  if (!agent && (input.agent_id != null || event.startsWith('Subagent'))) return null;

  const result: HookEvent = { event, at: options.at, session };
  if (agent) {
    result.agent = agent;
    set(result, 'agentType', text(input.agent_type, 80));
  }
  set(result, 'project', projectName(options.projectDir ?? input.cwd));
  set(result, 'title', text(input.session_title, 200));
  if (TOOL_EVENTS.has(event)) addTool(result, input, options);
  if (event === 'Stop' && !agent) {
    const message = input.last_assistant_message;
    if (typeof message === 'string' && endsWithQuestion(message)) result.asks = true;
    set(result, 'background', backgroundWork(input.background_tasks));
  }
  if (event === 'StopFailure') {
    result.error = ERROR_KINDS.find((kind) => kind === input.error) ?? 'unknown';
  }
  return result;
}

function eventName(input: Input): EventName | undefined {
  const name = input.hook_event_name;
  if (name === 'SessionStart' && input.source === 'compact') return undefined;
  const full = name === 'Notification' ? `Notification:${String(input.notification_type)}` : name;
  return EVENT_NAMES.find((known) => known === full);
}

function addTool(result: HookEvent, input: Input, { fileNames }: FilterOptions): void {
  const tool = text(input.tool_name, 120);
  if (!tool) return;
  result.tool = tool;
  const args = isObject(input.tool_input) ? input.tool_input : {};

  // What a subagent asks is for its main agent.
  if (!result.agent) {
    // To the user it is the same as a question of Claude Code itself.
    if (blocksOnUser(tool, args)) result.tool = 'AskUserQuestion';
    else if (result.event === 'PostToolUse' && leavesQuestion(tool, args)) result.asks = true;
  }
  if (SHELLS.has(tool) && typeof args.command === 'string') {
    result.command = commandKind(args.command);
  }
  if (LAUNCHERS.has(tool)) {
    const spawn: NonNullable<HookEvent['spawn']> = {};
    const response = isObject(input.tool_response) ? input.tool_response : {};
    set(spawn, 'id', id(response.agentId));
    set(spawn, 'type', text(args.subagent_type, 80));
    set(spawn, 'task', text(args.description, 200));
    if (response.status === 'completed') spawn.finished = true;
    result.spawn = spawn;
  }
  if (fileNames && FILE_TOOLS.has(tool)) {
    set(result, 'file', text(lastPart(args.file_path ?? args.notebook_path), 120));
  }
}

const isObject = (value: unknown): value is Input =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function set<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined) {
  if (value !== undefined) target[key] = value;
}

const id = (value: unknown) => (typeof value === 'string' && ID.test(value) ? value : undefined);

/** One line without control characters, cut without splitting a character in two. */
function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value.slice(0, max * 4).replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
  return line.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim() || undefined;
}

/** Windows paths can turn up on any system, for example under WSL. */
const parts = (path: unknown) =>
  typeof path === 'string' ? path.split(/[\\/]+/).filter((part) => part && !/^\w:$/.test(part)) : [];

const lastPart = (path: unknown) => parts(path).at(-1);

/** Claude Code keeps worktrees in `<project>/.claude/worktrees/<name>`; they belong to that project. */
function projectName(path: unknown): string | undefined {
  const all = parts(path);
  const worktrees = all.findIndex((part, i) => part === '.claude' && all[i + 1] === 'worktrees');
  return text(worktrees > 0 ? all[worktrees - 1] : all.at(-1), 120);
}
