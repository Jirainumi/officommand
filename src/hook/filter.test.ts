import { describe, expect, it } from 'vitest';
import { hookEventSchema } from '../core/event';
import { commandKind } from './command';
import { toHookEvent } from './filter';

const SECRET = 'hunter2-SECRET';
const options = { at: 1_800_000_000_000, fileNames: false };
const base = {
  session_id: '550e8400-e29b-41d4-a716-446655440000',
  transcript_path: `C:\\Users\\${SECRET}\\.claude\\projects\\x.jsonl`,
  cwd: `C:\\Users\\${SECRET}\\work\\web-shop`,
  permission_mode: 'default',
};
const convert = (input: object, more: Partial<typeof options & { projectDir: string }> = {}) =>
  toHookEvent({ ...base, ...input }, { ...options, ...more });

/** Every official event with everything private it can carry, plus fields that do not exist (yet). */
const unknownFields = {
  prompt: SECRET,
  message: SECRET,
  title: SECRET,
  last_assistant_message: SECRET,
  error_details: SECRET,
  reason: SECRET,
  agent_transcript_path: `/home/${SECRET}/a.jsonl`,
  scratchpad_dir: `/tmp/${SECRET}`,
  compact_summary: SECRET,
  custom_instructions: SECRET,
  background_tasks: [{ id: 'x', description: SECRET, command: SECRET }],
  session_crons: [{ prompt: SECRET }],
  tool_calls: [{ tool_name: 'Read', tool_input: { file_path: SECRET }, tool_response: SECRET }],
  permission_suggestions: [{ rules: [{ ruleContent: SECRET }] }],
  attachments: [{ file_path: SECRET }],
  mcp_server: { name: SECRET },
  requested_schema: { properties: { [SECRET]: {} } },
  url: `https://example.com/${SECRET}`,
  added_tomorrow: { deeply: [{ nested: SECRET }] },
  [SECRET]: 'as a key',
};
const toolFields = {
  tool_use_id: SECRET,
  tool_input: {
    command: `curl -H "Authorization: ${SECRET}" https://example.com`,
    prompt: SECRET,
    content: SECRET,
    old_string: SECRET,
    new_string: SECRET,
    file_path: `/home/me/${SECRET}/${SECRET}.env`,
    notebook_path: `/home/me/${SECRET}.ipynb`,
    url: SECRET,
    query: SECRET,
    pattern: SECRET,
    questions: [{ question: SECRET }],
    plan: SECRET,
    nested: { tool_input: { description: SECRET } },
  },
  tool_response: { content: SECRET, stdout: SECRET, prompt: SECRET, outputFile: SECRET },
  error: `Exit code 1\n${SECRET}`,
};

describe('nothing private leaves the hook', () => {
  const events = [
    'SessionStart UserPromptSubmit PreCompact PostCompact PreToolUse SubagentStart Elicitation',
    'PermissionRequest ElicitationResult PermissionDenied PostToolUse PostToolUseFailure PostToolBatch',
    'SubagentStop Stop StopFailure Interrupt SessionEnd',
  ]
    .join(' ')
    .split(' ');
  const tools = 'Bash PowerShell Monitor Agent Task Read Write Edit NotebookEdit WebFetch Grep mcp__x__y'.split(' ');

  it.each(events)('%s', (hook_event_name) => {
    for (const tool_name of tools) {
      const event = convert({
        ...unknownFields,
        ...toolFields,
        hook_event_name,
        tool_name,
        agent_id: 'a1',
        agent_type: 'Explore',
      });
      expect(hookEventSchema.safeParse(event).error).toBeUndefined();
      expect(JSON.stringify(event)).not.toContain(SECRET);
      expect(event?.project).toBe('web-shop');
    }
  });

  it('notifications', () => {
    const notify = (notification_type: string) =>
      convert({ ...unknownFields, hook_event_name: 'Notification', notification_type });
    expect(notify('permission_prompt')?.event).toBe('Notification:permission_prompt');
    expect(notify('idle_prompt')?.event).toBe('Notification:idle_prompt');
    expect(notify('auth_success')).toBeNull();
    expect(JSON.stringify(notify('idle_prompt'))).not.toContain(SECRET);
  });

  it('private values in the place of allowed ones, with the wrong type', () => {
    const event = convert({
      hook_event_name: 'PreToolUse',
      tool_name: 'Agent',
      session_title: { text: SECRET },
      agent_type: [SECRET],
      cwd: { path: SECRET },
      tool_input: { description: [SECRET], subagent_type: { a: SECRET } },
      tool_response: { agentId: `${SECRET} with spaces` },
    });
    expect(event).toEqual({
      event: 'PreToolUse',
      at: options.at,
      session: base.session_id,
      tool: 'Agent',
      spawn: {},
    });
  });
});

describe('what is reported', () => {
  it('reduces shell commands to one word, in Bash and PowerShell', () => {
    for (const tool_name of ['Bash', 'PowerShell']) {
      const event = convert({
        hook_event_name: 'PreToolUse',
        tool_name,
        tool_input: { command: `cd "C:\\${SECRET}"; npm test -- --token ${SECRET}` },
      });
      expect(event).toMatchObject({ tool: tool_name, command: 'test' });
      expect(JSON.stringify(event)).not.toContain(SECRET);
    }
  });

  it('describes a subagent that is being launched and one that has returned', () => {
    const tool_input = { description: 'Find the prices', subagent_type: 'Explore', prompt: SECRET };
    const launch = { tool_name: 'Agent', tool_input };
    expect(convert({ ...launch, hook_event_name: 'PreToolUse' })?.spawn).toEqual({
      type: 'Explore',
      task: 'Find the prices',
    });
    const tool_response = { status: 'async_launched', agentId: 'a4d2c8f1', prompt: SECRET };
    expect(convert({ ...launch, tool_response, hook_event_name: 'PostToolUse' })?.spawn).toEqual({
      id: 'a4d2c8f1',
      type: 'Explore',
      task: 'Find the prices',
    });
  });

  it('says of a subagent that has delivered its result only that it has', () => {
    const spawn = (tool_response: unknown) =>
      convert({ hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: {}, tool_response })?.spawn;
    const completed = { status: 'completed', agentId: 'a1', content: [{ type: 'text', text: SECRET }], usage: SECRET };
    expect(spawn(completed)).toEqual({ id: 'a1', finished: true });
    for (const status of ['async_launched', undefined, SECRET, ['completed'], true]) {
      expect(spawn({ ...completed, status })).toEqual({ id: 'a1' });
    }
    expect(spawn('completed')).toEqual({});
    const event = { event: 'PostToolUse', at: options.at, session: 's1' };
    expect(hookEventSchema.safeParse({ ...event, spawn: { id: 'a1', finished: true } }).success).toBe(true);
    for (const wrong of [{ finished: 'completed' }, { finished: false }, { status: 'completed' }]) {
      expect(hookEventSchema.safeParse({ ...event, spawn: { id: 'a1', ...wrong } }).success).toBe(false);
    }
  });

  it('sends the name of a file only when the user turned it on, and never its folder', () => {
    const edit = {
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      tool_input: { file_path: `C:\\${SECRET}\\src\\sepet.ts`, old_string: SECRET },
    };
    expect(convert(edit)).not.toHaveProperty('file');
    expect(convert(edit, { fileNames: true })?.file).toBe('sepet.ts');
    expect(JSON.stringify(convert(edit, { fileNames: true }))).not.toContain(SECRET);
    const shell = { ...edit, tool_name: 'Bash' };
    expect(convert(shell, { fileNames: true })).not.toHaveProperty('file');
  });

  it.each([
    ['C:\\işler\\Yeni Proje', 'Yeni Proje'],
    ['/home/me/shop/', 'shop'],
    ['/home/me/shop/.claude/worktrees/brave-fox', 'shop'],
    ['C:\\', undefined],
    ['/', undefined],
  ])('names the project of %s: %s', (projectDir, name) => {
    expect(convert({ hook_event_name: 'Stop' }, { projectDir })?.project).toBe(name);
  });

  it('knows the official error kinds and calls everything else unknown', () => {
    const fail = (error: unknown) => convert({ hook_event_name: 'StopFailure', error })?.error;
    expect(fail('rate_limit')).toBe('rate_limit');
    expect(fail(SECRET)).toBe('unknown');
    expect(fail(undefined)).toBe('unknown');
  });

  it('keeps texts short, on one line and valid', () => {
    const session_title = `  A\u0000\ttitle\nwith ${'😀'.repeat(300)}`;
    const event = convert({ hook_event_name: 'Stop', session_title });
    expect(event?.title).toMatch(/^A title with 😀/u);
    expect(() => encodeURIComponent(event?.title ?? '')).not.toThrow();
    expect(hookEventSchema.safeParse(event).success).toBe(true);
  });
});

describe('what is ignored', () => {
  it.each([
    ['nothing', undefined],
    ['a list', []],
    ['a text', 'Stop'],
    ['no event name', { ...base }],
    ['an event we do not know', { ...base, hook_event_name: 'FileChanged' }],
    ['compaction restarting a session', { ...base, hook_event_name: 'SessionStart', source: 'compact' }],
    ['no session', { hook_event_name: 'Stop' }],
    ['an unusable session id', { hook_event_name: 'Stop', session_id: '../../x' }],
    ['a subagent without an id', { ...base, hook_event_name: 'SubagentStop' }],
    ['a subagent with an unusable id', { ...base, hook_event_name: 'Stop', agent_id: 'a/b' }],
  ])('%s', (_, input) => {
    expect(toHookEvent(input, options)).toBeNull();
  });
});

describe('command kinds', () => {
  it.each([
    ['test', 'npm test'],
    ['test', 'npm run test:unit -- --watch=false'],
    ['test', 'npx vitest run src/core'],
    ['test', 'cd app && CI=1 pnpm exec jest'],
    ['test', 'python -m pytest -q'],
    ['test', 'cargo test --all'],
    ['test', '& "C:\\tools\\ctest.exe" -V'],
    ['test', 'Set-Location app; dotnet test'],
    ['test', 'timeout 60 go test ./...'],
    ['build', 'npm run build'],
    ['build', 'vite build'],
    ['build', 'tsc -p .'],
    ['build', './gradlew assemble'],
    ['build', 'make'],
    ['check', 'npx tsc --noEmit'],
    ['check', 'eslint .'],
    ['check', 'npm run lint'],
    ['install', 'npm install left-pad'],
    ['install', 'yarn'],
    ['install', 'pip install -r requirements.txt'],
    ['install', 'python -m pip install x'],
    ['install', 'sudo apt-get install -y jq'],
    ['install', 'winget install Git.Git'],
    ['git', 'git commit -m "npm test"'],
    ['git', 'gh pr view'],
    ['search', 'rg "npm install" src'],
    ['search', 'Get-ChildItem -Recurse'],
    ['read', 'Get-Content .\\a.txt | Select-String x'],
    ['other', 'echo "npm test"'],
    ['other', 'npm run dev'],
    ['other', 'vite'],
    ['other', 'node server.js'],
    ['other', 'pip list'],
    ['other', ''],
    ['other', '"'],
  ])('%s: %s', (kind, command) => {
    expect(commandKind(command)).toBe(kind);
  });

  it('copes with very long commands', () => {
    expect(commandKind(`npm test ${'"'.repeat(5_000_000)}`)).toBe('test');
  });
});
