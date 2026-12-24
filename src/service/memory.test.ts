import { expect, it } from 'vitest';
import { OfficeEngine } from '../core/engine';
import type { HookEvent } from '../core/event';
import { serializeOffice } from '../core/saved';
import { toHookEvent } from '../hook/filter';

const T0 = 1_800_000_000_000;
const SEC = 1_000;

it('the saved office contains nothing of what the hook keeps to itself, and no names of tools', () => {
  const secret = 'hunter2-SECRET';
  const engine = new OfficeEngine();
  const events = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUseFailure', 'PermissionRequest', 'SubagentStart', 'StopFailure'];
  events.forEach((hook_event_name, i) => {
    const event = toHookEvent(
      {
        hook_event_name,
        session_id: 's1',
        ...(hook_event_name === 'SubagentStart' && { agent_id: 'a1', agent_type: 'Explore' }),
        cwd: `/home/${secret}/shop`,
        transcript_path: secret,
        prompt: secret,
        tool_name: 'mcp__acme_payroll__salaries',
        tool_input: { command: secret, file_path: `/${secret}/a.ts`, content: secret, nested: { secret } },
        tool_response: { stdout: secret },
        error: secret,
        error_details: secret,
        last_assistant_message: secret,
      },
      { at: T0 + i * SEC, fileNames: true },
    )!;
    // Even if the service itself were to let something through.
    engine.receive({ ...event, prompt: secret } as HookEvent, event.at);
  });
  const office = engine.save(T0 + 10 * SEC);
  Object.assign(office.sessions[0]!, { prompt: secret });
  Object.assign(office.sessions[0]!.agents[0]!, { command: secret });
  const json = serializeOffice(office);
  expect(json).toContain('"project":"shop"');
  expect(json).not.toMatch(/SECRET|payroll|mcp__/);
});
