import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hookEventSchema } from '../core/event';
import { HOOK_MARKER } from '../core/runtime';
import { MUTE } from './mute';
import { proofFor } from './secrets';

const SECRET = 'hunter2-SECRET';
const input = {
  session_id: '550e8400-e29b-41d4-a716-446655440000',
  cwd: `C:\\${SECRET}\\çalışma alanı`,
  hook_event_name: 'PreToolUse',
  tool_name: 'PowerShell',
  tool_input: { command: `npm test -- ${SECRET}`, description: SECRET },
};

let root: string;
let hook: string;
let server: Server;
let port: number;
/** What came after the proof, and all that came at all. */
let received: { url?: string; authorization?: string; everything: string; body: string }[] = [];
let heard: string;
let answering = true;
let prove: (challenge: string, res: ServerResponse) => string;

/** The hook as users get it: built, then copied alone into a folder with an awkward name. */
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand-hook-'));
  await build({ configFile: 'vite.hook.config.ts', logLevel: 'error', build: { outDir: join(root, 'built') } });
  const folder = join(root, "Ayşe Çelik's (veri) & co");
  mkdirSync(folder);
  hook = join(folder, 'hook.mjs');
  copyFileSync(join(root, 'built', 'hook.mjs'), hook);
  rmSync(join(root, 'built'), { recursive: true });

  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const { url, headers } = req;
      const everything = JSON.stringify([url, headers, body]);
      heard += everything;
      if (url === '/api/proof') return void res.end(prove(JSON.parse(body).challenge, res));
      received.push({ url, authorization: headers.authorization, everything, body });
      if (answering) res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  writeFileSync(join(folder, 'token'), 'the-token\n');
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
const configure = (config: object | string) =>
  writeFileSync(
    join(hook, '..', 'config.json'),
    typeof config === 'string' ? config : JSON.stringify(config),
  );
beforeEach(() => {
  received = [];
  heard = '';
  answering = true;
  prove = (challenge) => JSON.stringify({ proof: proofFor('the-token', port, challenge) });
  configure({ port, fileNames: false, chat: false });
});

/** As Claude Code does it in exec form: program and arguments, no shell. */
function run(stdin: string | Buffer, env: Record<string, string> = {}, command = [process.execPath, hook, HOOK_MARKER]) {
  return new Promise<{ code: number | null; output: string; ms: number }>((resolve) => {
    // The tests may themselves run inside Claude Code. Undefined values are left out.
    const clean = { ...process.env, OFFICOMMAND_PORT: undefined, CLAUDE_PROJECT_DIR: undefined, [MUTE]: undefined };
    const begin = performance.now();
    const child = spawn(command[0]!, command.slice(1), { env: { ...clean, ...env } });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.stdin.on('error', () => {});
    child.on('close', (code) => resolve({ code, output, ms: performance.now() - begin }));
    child.stdin.end(stdin);
  });
}
const silent = { code: 0, output: '' };

describe('the installed hook', () => {
  it('is a single file that needs nothing but Node.js', () => {
    const imports = readFileSync(hook, 'utf8').match(/(?:from|import)\s*["'][^"']+["']/g);
    expect(imports?.every((line) => line.includes('node:'))).toBe(true);
  });

  it('sends the allowed fields with the token, and nothing else', async () => {
    expect(await run(JSON.stringify(input))).toMatchObject(silent);
    expect(received).toHaveLength(1);
    const [{ url, authorization, everything, body }] = received as [(typeof received)[0]];
    expect({ url, authorization }).toEqual({ url: '/api/events', authorization: 'Bearer the-token' });
    expect(everything).not.toContain(SECRET);
    const event = hookEventSchema.parse(JSON.parse(body));
    expect(event).toEqual({
      event: 'PreToolUse',
      at: event.at,
      session: input.session_id,
      project: 'çalışma alanı',
      tool: 'PowerShell',
      command: 'test',
    });
    expect(Math.abs(Date.now() - event.at)).toBeLessThan(10_000);
  });

  it('says that a turn ended with a question, without the question', async () => {
    const stop = { ...input, hook_event_name: 'Stop', last_assistant_message: `Bitti. ${SECRET} silinsin mi?` };
    expect(await run(JSON.stringify(stop))).toMatchObject(silent);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ event: 'Stop', asks: true });
    expect(received[0]!.everything).not.toMatch(/SECRET|silinsin/);
  });

  it('names files only after the user has turned it on', async () => {
    const edit = JSON.stringify({ ...input, tool_name: 'Edit', tool_input: { file_path: `/${SECRET}/sepet.ts` } });
    await run(edit);
    configure({ port, fileNames: true });
    await run(edit);
    expect(received.map(({ body }) => JSON.parse(body).file)).toEqual([undefined, 'sepet.ts']);
    expect(JSON.stringify(received)).not.toContain(SECRET);
  });

  it('understands settings saved with a byte order mark', async () => {
    configure(`\uFEFF{"port": ${port}}`);
    expect(await run(JSON.stringify(input))).toMatchObject(silent);
    expect(received).toHaveLength(1);
  });

  it('does nothing inside the copy of a session that answers questions', async () => {
    expect(await run(JSON.stringify(input), { [MUTE]: '1' })).toMatchObject(silent);
    expect(received).toEqual([]);
  });
});

describe('somebody else on the port', () => {
  it.each<[string, typeof prove]>([
    ['who does not know our question', (_, res) => (res.writeHead(404), 'Not found')],
    ['who says yes to everything', () => '{"proof":true}'],
    ['who knows another token', (challenge) => JSON.stringify({ proof: proofFor('their-token', port, challenge) })],
    ['who asked the real office on another port', (challenge) => JSON.stringify({ proof: proofFor('the-token', port + 1, challenge) })],
    ['who repeats an earlier answer', () => JSON.stringify({ proof: proofFor('the-token', port, 'c'.repeat(43)) })],
    ['who takes over right after the real answer', (challenge, res) => {
      res.setHeader('connection', 'close');
      return JSON.stringify({ proof: proofFor('the-token', port, challenge) });
    }],
    ['who never stops talking', () => 'x'.repeat(1_000_000)],
  ])('%s hears neither the token nor the event', async (_, answer) => {
    prove = answer;
    const { ms, ...rest } = await run(JSON.stringify(input));
    expect(rest).toEqual(silent);
    expect(ms).toBeLessThan(2_500);
    expect(heard).toContain('/api/proof');
    expect(heard).not.toMatch(/the-token|authorization|PreToolUse|550e8400|alanı/);
    expect(received).toEqual([]);
  });

  it('is not asked anything when our token is empty, because everybody could answer', async () => {
    const token = join(hook, '..', 'token');
    writeFileSync(token, '\n');
    prove = (challenge) => JSON.stringify({ proof: proofFor('', port, challenge) });
    expect(await run(JSON.stringify(input))).toMatchObject(silent);
    writeFileSync(token, 'the-token\n');
    expect(heard).toBe('');
  });
});

describe('whatever goes wrong, it is quiet, quick and successful', () => {
  it.each<[string, string | Buffer]>([
    ['nothing at all', ''],
    ['broken JSON', `{"session_id": "${SECRET}`],
    ['another kind of JSON', '[1, 2, 3]'],
    ['no text', Buffer.from([0xff, 0xfe, 0x00, 0x80])],
    ['an event of the future', JSON.stringify({ ...input, hook_event_name: 'SomethingNew' })],
  ])('%s', async (_, stdin) => {
    expect(await run(stdin)).toMatchObject(silent);
    expect(received).toEqual([]);
  });

  it('a huge event', async () => {
    const tool_response = { stdout: SECRET.repeat(1_000_000) };
    const event = { ...input, hook_event_name: 'PostToolUse', tool_response };
    expect(await run(JSON.stringify(event))).toMatchObject(silent);
    expect(received).toHaveLength(1);
    expect(received[0]!.everything).not.toContain(SECRET);
    expect(received[0]!.body.length).toBeLessThan(500);
  });

  it('no service', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    configure({ port: (closed.address() as AddressInfo).port });
    await new Promise((resolve) => closed.close(resolve));
    const { ms, ...rest } = await run(JSON.stringify(input));
    expect(rest).toEqual(silent);
    expect(ms).toBeLessThan(1_500);
  });

  it('a service that does not answer', async () => {
    answering = false;
    const { ms, ...rest } = await run(JSON.stringify(input));
    expect(rest).toEqual(silent);
    expect(ms).toBeLessThan(2_500);
    expect(received).toHaveLength(1);
  });

  it('a program on the port that takes connections and says nothing', async () => {
    const mute = createServer(() => {});
    await new Promise<void>((resolve) => mute.listen(0, '127.0.0.1', resolve));
    configure({ port: (mute.address() as AddressInfo).port });
    const { ms, ...rest } = await run(JSON.stringify(input));
    mute.closeAllConnections();
    mute.close();
    expect(rest).toEqual(silent);
    expect(ms).toBeLessThan(1_500);
  });

  it('input that never ends', async () => {
    const child = spawn(process.execPath, [hook, HOOK_MARKER]);
    const code = await new Promise((resolve) => child.on('close', resolve));
    expect(code).toBe(0);
  });

  it.each(['{broken', '{"port": "abc"}', '{"port": 99999999}'])('damaged settings: %s', async (config) => {
    configure(config);
    expect(await run(JSON.stringify(input))).toMatchObject(silent);
  });

  it('a data folder that is gone', async () => {
    const alone = join(root, 'alone.mjs');
    copyFileSync(hook, alone);
    const command = [process.execPath, alone, HOOK_MARKER];
    expect(await run(JSON.stringify(input), {}, command)).toMatchObject(silent);
  });
});

describe('started by a shell instead', () => {
  const single = (quote: string) => (text: string) => `'${text.replaceAll("'", quote)}'`;
  const line = (quote: (text: string) => string) => `${quote(process.execPath)} ${quote(hook)} ${HOOK_MARKER}`;
  const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  const bash = process.platform === 'win32' ? gitBash : '/bin/sh';
  const hasPowerShell = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'exit 0']).status === 0;

  it.skipIf(!existsSync(bash))('works in Git Bash or sh', async () => {
    const command = [bash, '-c', line(single(`'\\''`))];
    expect(await run(JSON.stringify(input), {}, command)).toMatchObject(silent);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ project: 'çalışma alanı', command: 'test' });
  });

  it.skipIf(!hasPowerShell)('works in PowerShell', async () => {
    const command = ['powershell.exe', '-NoProfile', '-Command', `& ${line(single("''"))}`];
    expect(await run(JSON.stringify(input), {}, command)).toMatchObject(silent);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ project: 'çalışma alanı', command: 'test' });
  }, 15_000);
});
