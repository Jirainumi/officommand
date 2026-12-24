import { describe, expect, it } from 'vitest';
import { hookEventSchema } from '../core/event';
import { backgroundWork } from './background';
import { toHookEvent } from './filter';

const SECRET = 'hunter2-SECRET';
const shell = (command: unknown, more: object = {}) => ({ id: 'x', type: 'shell', status: 'running', command, ...more });

describe('work that ends by itself', () => {
  it.each([
    ['test', 'npm test'],
    ['test', 'cd server && npx vitest run src/server 2>&1 | tail -40'],
    ['test', 'npm run server:test'],
    ['test', 'npx jest --watchAll=false'],
    ['test', 'npm test -- --watch=false'],
    ['test', 'rg -l foo src; npm test'],
    ['test', 'npm start & npx wait-on http://localhost:3000 && npm run e2e'],
    ['test', 'Start-Sleep 5; npm test'],
    ['build', 'npm run build:dev'],
    ['build', 'npm run server:build'],
    ['build', 'npm --prefix server run build'],
    ['build', 'npm run build -w packages/a'],
    ['check', 'npx eslint src/dev'],
    ['check', 'npx prettier -w src'],
    ['install', 'pip install uvicorn'],
    ['git', 'git push origin dev'],
    ['git', 'gh run watch 123'],
    ['git', 'gh pr checks --watch'],
  ])('%s: %s', (kind, command) => {
    expect(backgroundWork([shell(command)])).toBe(kind);
    expect(backgroundWork([shell(command, { type: 'monitor' })])).toBe(kind);
  });
});

describe('commands of which we cannot tell', () => {
  it.each([
    ['other', 'psql -U dev -d server -f start.sql'],
    ['other', 'bash run.sh'],
    ['other', 'cd server && bash run.sh'],
    ['other', 'until curl -sf https://example.com/health; do sleep 10; done'],
    ['other', 'Start-Sleep -Seconds 60'],
    ['other', 'node scripts/build-server.mjs'],
    ['other', 'dotnet run'],
    ['other', ''],
    ['search', 'grep -w server -r .'],
    ['read', 'tail -n 50 out.log'],
  ])('%s: %s', (kind, command) => {
    expect(backgroundWork([shell(command)])).toBe(kind);
  });

  it('also when the command is missing or no text', () => {
    expect(backgroundWork([shell(undefined)])).toBe('other');
    expect(backgroundWork([shell({ text: 'npm test' })])).toBe('other');
  });
});

describe('what does not end by itself is no work', () => {
  it.each([
    'npm start',
    'npm run start:prod',
    'npm run dev',
    'npm run dev:local -- --port 5000',
    'npm --prefix app run dev',
    'cd app && CI=1 yarn dev 2>&1 | tee out.log',
    'pnpm exec vite',
    'npx vite preview --port 4000',
    'vite --host',
    'npm run test:watch',
    'npx vitest --watch',
    'vitest watch',
    'jest --watchAll',
    'tsc -p . -w',
    'npx tsc --noEmit --watch',
    'webpack serve',
    'next dev',
    'make serve',
    'cargo watch -x test',
    'dotnet watch run',
    'go run ./cmd/server',
    'npx react-native start',
    'npx expo start',
    'node server.js',
    'node --watch app.js',
    'python -m http.server 8000',
    'python manage.py runserver',
    'npx http-server dist',
    'powershell -ExecutionPolicy Bypass -File .\\scripts\\run-dev.ps1',
    '& "C:\\My Tools\\run-dev.ps1"',
    '"C:\\Android\\emulator\\emulator.exe" -avd Pixel',
    'npm run build && npm run preview',
    'tail -f out.log | grep --line-buffered ERROR',
    'Get-Content out.log -Wait | Select-String ERROR',
  ])('%s', (command) => {
    expect(backgroundWork([shell(command)])).toBeUndefined();
  });

  it.each(['subagent', 'teammate', 'cloud session', 'monitor', 'something new', undefined, ['shell']])('type %j', (type) => {
    expect(backgroundWork([{ id: 'x', type, status: 'running', description: 'npm test' }])).toBeUndefined();
  });
});

describe('the list', () => {
  it('counts workflows and MCP tasks', () => {
    expect(backgroundWork([{ type: 'workflow', status: 'running', name: SECRET }])).toBe('workflow');
    expect(backgroundWork([{ type: 'MCP task', status: 'running', server: SECRET, tool: SECRET }])).toBe('mcp');
  });

  it('leaves out what is over, but not a word it does not know', () => {
    for (const status of ['completed', 'done', 'failed', 'killed', 'Stopped', 'cancelled', 'timed_out', 'exited', 'ended']) {
      expect([status, backgroundWork([shell('npm test', { status })])]).toEqual([status, undefined]);
    }
    for (const status of ['running', 'pending', 'suspended', undefined, 5]) {
      expect([status, backgroundWork([shell('npm test', { status })])]).toEqual([status, 'test']);
    }
  });

  it('is reduced to the strongest entry', () => {
    const other = shell('bash run.sh');
    const server = shell('npm run dev');
    expect(backgroundWork([server, other, shell('npm run build'), other])).toBe('build');
    expect(backgroundWork([other, { type: 'workflow', status: 'running' }])).toBe('workflow');
    expect(backgroundWork([server, other])).toBe('other');
    expect(backgroundWork([server])).toBeUndefined();
  });

  it.each([undefined, null, 'npm test', { 0: shell('npm test') }, [], [null, 3, 'npm test', [], undefined, {}]])(
    'may be missing, empty or broken: %j',
    (tasks) => {
      expect(backgroundWork(tasks)).toBeUndefined();
    },
  );

  it('may be huge', () => {
    const begin = performance.now();
    backgroundWork(Array(300_000).fill(shell('bash "'.repeat(5_000))));
    backgroundWork([shell('a'.repeat(20_000_000))]);
    expect(performance.now() - begin).toBeLessThan(1_000);
  });
});

describe('what leaves the hook', () => {
  const tasks = [
    shell(`API_KEY=${SECRET} npm test -- ${SECRET}`, { id: SECRET, description: SECRET, [SECRET]: SECRET }),
    { id: SECRET, type: 'workflow', status: 'running', name: SECRET, description: SECRET },
    { id: SECRET, type: SECRET, status: SECRET, server: SECRET, tool: SECRET, agent_type: SECRET },
  ];
  const convert = (hook_event_name: string, background_tasks: unknown, more: object = {}) =>
    toHookEvent(
      { session_id: 's1', hook_event_name, background_tasks, session_crons: [{ id: SECRET, prompt: SECRET }], ...more },
      { at: 1_800_000_000_000, fileNames: true },
    );

  it('is one fixed word, or nothing at all', () => {
    const event = convert('Stop', tasks);
    expect(event).toEqual({ event: 'Stop', at: 1_800_000_000_000, session: 's1', background: 'test' });
    expect(hookEventSchema.safeParse(event).error).toBeUndefined();
    expect(hookEventSchema.safeParse({ ...event, background: SECRET }).success).toBe(false);
    for (const none of [[], undefined, SECRET, [{ type: SECRET }]]) {
      expect(convert('Stop', none)).toEqual({ event: 'Stop', at: 1_800_000_000_000, session: 's1' });
    }
  });

  it('comes only with the end of a turn of the main agent', () => {
    expect(convert('SubagentStop', tasks, { agent_id: 'a1' })).not.toHaveProperty('background');
    expect(convert('Stop', tasks, { agent_id: 'a1' })).not.toHaveProperty('background');
    expect(convert('StopFailure', tasks)).not.toHaveProperty('background');
  });
});
