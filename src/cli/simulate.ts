import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { ROUTES, SIMULATED } from '../core/runtime';
import { toHookEvent } from '../hook/filter';
import { Problem } from './data';

type Beat = [seconds: number, session: 'a' | 'b', input: Record<string, unknown>];

const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });
const agent = { tool_name: 'Agent', tool_input: { description: 'Look for unused styles', subagent_type: 'Explore' } };
const sub = { agent_id: 'sub1', agent_type: 'Explore' };

/** What Claude Code would send for two short sessions. It goes through the filter of the real hook. */
const STORY: Beat[] = [
  [0, 'a', { hook_event_name: 'SessionStart', source: 'startup' }],
  [1, 'b', { hook_event_name: 'SessionStart', source: 'startup' }],
  [2, 'a', { hook_event_name: 'UserPromptSubmit' }],
  [4, 'a', { hook_event_name: 'PreToolUse', tool_name: 'Read' }],
  [5, 'b', { hook_event_name: 'UserPromptSubmit' }],
  [6, 'b', { hook_event_name: 'PreToolUse', tool_name: 'Edit' }],
  [7, 'a', { hook_event_name: 'PreToolUse', ...agent }],
  [7.2, 'a', { hook_event_name: 'SubagentStart', ...sub }],
  [8, 'a', { hook_event_name: 'PreToolUse', tool_name: 'Grep', ...sub }],
  [10, 'b', { hook_event_name: 'PreToolUse', ...bash('npm install') }],
  [10.2, 'b', { hook_event_name: 'PermissionRequest', ...bash('npm install') }],
  [14, 'a', { hook_event_name: 'SubagentStop', ...sub }],
  [14.2, 'a', { hook_event_name: 'PostToolUse', ...agent, tool_response: { agentId: 'sub1' } }],
  [14.4, 'a', { hook_event_name: 'PostToolBatch' }],
  [15, 'a', { hook_event_name: 'PreToolUse', ...bash('npm test') }],
  [18, 'b', { hook_event_name: 'PostToolUse', ...bash('npm install') }],
  [18.2, 'b', { hook_event_name: 'PostToolBatch' }],
  [20, 'a', { hook_event_name: 'Stop', last_assistant_message: 'All tidy. Shall I delete the unused styles as well?' }],
  [22, 'b', { hook_event_name: 'StopFailure', error: 'server_error' }],
  [28, 'a', { hook_event_name: 'SessionEnd', reason: 'other' }],
  [30, 'b', { hook_event_name: 'SessionEnd', reason: 'other' }],
];

const TITLES = { a: 'Simulation: tidy up the styles', b: 'Simulation: update the packages' };

/** `speed` 1 takes half a minute. */
export async function simulate(port: number, token: string, speed: number): Promise<number> {
  // Not a UUID on purpose: the service never tries to open a conversation for such an id.
  const run = randomBytes(3).toString('hex');
  const begin = Date.now();
  for (const [seconds, session, input] of STORY) {
    await wait(Math.max(0, begin + (seconds * 1_000) / speed - Date.now()));
    const event = toHookEvent(
      { ...input, session_id: `${SIMULATED}${run}-${session}`, session_title: TITLES[session] },
      { at: Date.now(), projectDir: 'simulation', fileNames: false },
    );
    await send(port, token, event);
  }
  return STORY.length;
}

async function send(port: number, token: string, event: object | null): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${port}${ROUTES.events}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(event),
    });
  } catch {
    throw new Problem(`Nothing answers on port ${port}. Start Officommand first: npm start`);
  }
  if (response.status === 403) {
    throw new Problem('The service did not accept our token. Was it started with another data folder?');
  }
  if (!response.ok) throw new Problem(`Port ${port} answered with ${response.status}. Is it Officommand?`);
}
