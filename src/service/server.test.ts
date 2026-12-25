import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { HookEvent } from '../core/event';
import { liveMessageSchema, type ChatEvent, type LiveMessage } from '../core/protocol';
import { CONTENT_SECURITY_POLICY, LIVE_PROTOCOL, NO_KEY } from '../core/runtime';
import { MUTE } from '../hook/mute';
import { browserKey, pageProofFor, proofFor } from '../hook/secrets';
import { fakeGitHub, NEXT, packBundle } from './fake-release';
import { rateLimit } from './limits';
import { startService, type Service, type ServiceOptions } from './server';

const TOKEN = 'test-token';
const KEY = browserKey(TOKEN);
const SESSION = '550e8400-e29b-41d4-a716-446655440000';

let root: string;
let service: Service;
let opened: string[];
let warnings: string[];
let stops: number;
const running: Service[] = [];

/** A folder name that breaks careless quoting: spaces, Turkish letters, an ampersand and brackets. */
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand servis ğş (x) & y-'));
  opened = [];
  warnings = [];
  stops = 0;
  const web = join(root, 'web');
  mkdirSync(join(web, 'app'), { recursive: true });
  mkdirSync(join(web, 'assets'));
  writeFileSync(join(web, 'index.html'), '<h1>landing</h1>');
  writeFileSync(join(web, 'app', 'index.html'), '<h1>app</h1>');
  writeFileSync(join(web, 'assets', 'a-1b2c.js'), 'let a;');
  writeFileSync(join(root, 'token'), 'private');
  service = await start();
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((s) => s.close()));
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function start(more: Partial<ServiceOptions> = {}): Promise<Service> {
  const started = await startService({
    port: 0,
    token: TOKEN,
    webRoot: join(root, 'web'),
    dataFolder: root,
    chat: false,
    fileNames: false,
    openAddress: (address) => opened.push(address),
    warn: (line) => warnings.push(line),
    onStop: () => stops++,
    updates: {
      isChanged: async () => false,
      replaceWith: () => {},
      fetch: () => Promise.reject(new Error('Only the tests of updates ask GitHub.')),
    },
    // Nowhere in here is a Claude Code, so that no test ever starts the real one.
    env: { PATH: join(root, 'web') },
    ...more,
  });
  running.push(started);
  return started;
}

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}
function call(
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string | Buffer,
  to = service,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: to.port, method, path, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (chunk) => (text += chunk));
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

const json = { 'content-type': 'application/json' };
const hook = { ...json, authorization: `Bearer ${TOKEN}` };
const event = (more: Partial<HookEvent> = {}): HookEvent => ({
  event: 'UserPromptSubmit',
  at: Date.now(),
  session: SESSION,
  ...more,
});
const report = (more: Partial<HookEvent> = {}, to = service) =>
  call('POST', '/api/events', hook, JSON.stringify(event(more)), to);
const stranger = (to = service) => ({ ...json, origin: `http://127.0.0.1:${to.port}` });
const page = (to = service) => ({ ...stranger(to), authorization: `Bearer ${KEY}` });

function installFake(folder: string): void {
  const fake = join(import.meta.dirname, 'fake-claude.mjs');
  mkdirSync(folder, { recursive: true });
  if (process.platform === 'win32') {
    writeFileSync(join(folder, 'claude.cmd'), `@"${process.execPath}" "${fake}" %*\r\n`);
  } else {
    writeFileSync(join(folder, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`);
    chmodSync(join(folder, 'claude'), 0o755);
  }
}
const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

function watch(headers: Record<string, string> = {}, to = service, names = [LIVE_PROTOCOL, KEY]) {
  const socket = new WebSocket(`ws://127.0.0.1:${to.port}/live`, names, {
    headers: { origin: to.address, ...headers },
  });
  const messages: LiveMessage[] = [];
  socket.on('message', (data) => messages.push(liveMessageSchema.parse(JSON.parse(String(data)))));
  const ended = new Promise<number | string>((resolve) => {
    socket.on('close', resolve);
    socket.on('error', (error) => resolve(error.message));
  });
  const until = async (test: (message: LiveMessage) => boolean) => {
    await expect.poll(() => messages.some(test), { timeout: 4_000 }).toBe(true);
    return messages.find(test)!;
  };
  return { socket, messages, ended, until };
}

describe('pages', () => {
  it('are served with the security headers', async () => {
    for (const [path, content] of [
      ['/', 'landing'],
      ['/app/?demo', 'app'],
      ['/assets/a-1b2c.js', 'let a'],
    ] as const) {
      const { status, headers, body } = await call('GET', path);
      expect({ status, found: body.includes(content) }).toEqual({ status: 200, found: true });
      expect(headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('are found without the final slash, keeping the question mark part', async () => {
    const { status, headers } = await call('GET', '/app?demo');
    expect([status, headers.location]).toEqual([308, '/app/?demo']);
  });

  it.each([
    '/../token',
    '/%2e%2e/token',
    '/..%2ftoken',
    '/..%5ctoken',
    '/..\\token',
    '/assets/../../token',
    '//token',
    '/app/%00',
    '/C:/Windows/win.ini',
    '/__proto__',
  ])('cannot be used to reach other files: %s', async (path) => {
    const { status, body } = await call('GET', path);
    expect([400, 404]).toContain(status);
    expect(body).not.toContain('private');
  });

  it('survive a request line that is not an address', async () => {
    expect((await call('GET', '//')).status).toBe(400);
    const socket = connect(service.port, '127.0.0.1');
    socket.write(`GET // HTTP/1.1\r\nHost: 127.0.0.1:${service.port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
    await new Promise((resolve) => socket.on('data', resolve));
    socket.destroy();
    expect((await call('GET', '/')).status).toBe(200);
  });
});

describe('who may talk to the service', () => {
  it('only this computer', async () => {
    const outside = Object.values(networkInterfaces())
      .flat()
      .find((address) => address?.family === 'IPv4' && !address.internal);
    if (!outside) return;
    const reached = await new Promise((resolve) => {
      const socket = connect({ host: outside.address, port: service.port, timeout: 1_000 });
      socket.on('connect', () => resolve(true));
      socket.on('error', () => resolve(false));
      socket.on('timeout', () => resolve(false));
    });
    expect(reached).toBe(false);
  });

  it.each(['evil.example', 'evil.example:80', '127.0.0.1', '127.0.0.1:1', 'localhost.evil.example'])(
    'nobody who believes we are %s',
    async (host) => {
      expect((await call('GET', '/', { host })).status).toBe(421);
      expect((await call('POST', '/api/events', { ...hook, host }, '{}')).status).toBe(421);
      expect(await watch({ host }).ended).toContain('403');
    },
  );

  it('no page of another site', async () => {
    for (const origin of ['https://evil.example', 'null', `https://127.0.0.1:${service.port}`, 'http://localhost']) {
      expect(await watch({ origin }).ended).toContain('403');
      for (const path of ['/api/open-conversation', '/api/chat', '/api/enter', '/api/update']) {
        expect((await call('POST', path, { ...page(), origin }, '{}')).status).toBe(403);
      }
    }
    const noOrigin = { ...json, authorization: page().authorization };
    expect((await call('POST', '/api/open-conversation', noOrigin, '{}')).status).toBe(403);
    expect((await call('POST', '/api/enter', noOrigin, '{}')).status).toBe(403);
  });

  it('no sender of events without the token, and no web page even with it', async () => {
    const body = JSON.stringify(event());
    const attempts = [
      json,
      { ...json, authorization: 'Bearer wrong' },
      { ...json, authorization: `Bearer ${TOKEN}x` },
      { ...json, authorization: TOKEN },
      { ...hook, origin: service.address },
    ];
    for (const headers of attempts) {
      expect((await call('POST', '/api/events', headers, body)).status).toBe(403);
    }
    expect((await report()).status).toBe(204);
  });

  it('proves that it knows the token, without telling it', async () => {
    const challenge = 'c'.repeat(43);
    const ask = (body: object, headers: Record<string, string> = json) =>
      call('POST', '/api/proof', headers, JSON.stringify(body));
    const { status, body } = await ask({ challenge });
    expect([status, body]).toEqual([200, JSON.stringify({ proof: proofFor(TOKEN, service.port, challenge) })]);
    // Of no use to a program on another port that passes the challenge on.
    expect(body).not.toContain(proofFor(TOKEN, service.port + 1, challenge));
    for (const other of ['', 'short', 'c'.repeat(44), 'officommand browser key']) {
      expect((await ask({ challenge: other })).status).toBe(400);
    }
    expect((await ask({ challenge }, { ...json, origin: 'https://evil.example' })).status).toBe(403);
    // A page knows only the key.
    const { body: forPage } = await ask({ challenge }, stranger());
    expect(forPage).toBe(JSON.stringify({ proof: pageProofFor(KEY, challenge) }));
  });
});

describe('the key of the browsers', () => {
  const enter = (code: string, headers = stranger()) => call('POST', '/api/enter', headers, JSON.stringify({ code }));

  it('is given for a one-time code, once', async () => {
    const code = service.newCode();
    const first = await enter(code);
    expect([first.status, first.body]).toEqual([200, JSON.stringify({ key: KEY })]);
    expect(first.headers['cache-control']).toBe('no-store');
    const second = await enter(code);
    expect([second.status, second.body]).toEqual([403, '{"code":"forbidden"}']);
    expect((await enter('x'.repeat(22))).status).toBe(403);
    expect((await enter('')).status).toBe(400);
  });

  it('is not the token, and the token does not work in its place', async () => {
    expect(KEY).not.toContain(TOKEN);
    expect((await call('POST', '/api/events', { ...json, authorization: `Bearer ${KEY}` }, '{}')).status).toBe(403);
    expect((await call('POST', '/api/stop', { ...json, authorization: `Bearer ${KEY}` }, '{}')).status).toBe(403);
    expect(await watch({}, service, [LIVE_PROTOCOL, TOKEN]).ended).toBe(NO_KEY);
  });

  it('cannot be found by trying', async () => {
    const results = [];
    for (let i = 0; i < 21; i++) results.push((await enter('x'.repeat(22))).status);
    expect(results).toEqual([...Array(20).fill(403), 429]);
    expect((await enter(service.newCode())).status).toBe(429);
  });

  it('is needed to see the office, to ask and to open a conversation', async () => {
    await report({ title: 'Rework the basket' });
    for (const names of [[], [LIVE_PROTOCOL], [LIVE_PROTOCOL, `${KEY}x`]]) {
      const viewer = watch({}, service, names);
      expect(await viewer.ended).toBe(NO_KEY);
      expect(viewer.messages).toEqual([]);
    }
    const body = JSON.stringify({ sessionId: SESSION });
    for (const headers of [stranger(), { ...stranger(), authorization: `Bearer ${KEY}x` }, { ...hook, ...stranger() }]) {
      expect((await call('POST', '/api/open-conversation', headers, body)).status).toBe(403);
      expect((await call('POST', '/api/chat', headers, '{}')).status).toBe(403);
    }
    expect(opened).toEqual([]);
  });

  it('is not repeated by the service', async () => {
    const viewer = watch();
    await viewer.until(() => true);
    expect(viewer.socket.protocol).toBe(LIVE_PROTOCOL);
  });

  it('is only handed out to who has the token', async () => {
    for (const headers of [json, { ...json, authorization: `Bearer ${KEY}` }, { ...hook, origin: service.address }]) {
      expect((await call('POST', '/api/code', headers, '{}')).status).toBe(403);
    }
    const { status, body } = await call('POST', '/api/code', hook, '{}');
    expect(status).toBe(200);
    expect((await enter(JSON.parse(body).code)).status).toBe(200);
  });
});

describe('updates', () => {
  const allow = (allowed: unknown, headers: Record<string, string> = page(), to = service) =>
    call('POST', '/api/allow-updates', headers, JSON.stringify({ allowed }), to);
  const update = (version: unknown, headers: Record<string, string> = page(), to = service) =>
    call('POST', '/api/update', headers, JSON.stringify({ version }), to);

  it('are only for our own pages on this computer, with the key of the browser', async () => {
    const { authorization, ...noKey } = page();
    const { origin, ...noOrigin } = page();
    const attempts: [Record<string, string>, number][] = [
      [noKey, 403],
      [{ ...noKey, authorization: `${authorization}x` }, 403],
      // The token of the hook is not enough, with or without an origin.
      [{ ...noKey, authorization: hook.authorization }, 403],
      [hook, 403],
      [noOrigin, 403],
      [{ ...page(), origin: 'https://evil.example' }, 403],
      [{ ...page(), 'x-forwarded-for': '10.0.0.1' }, 403],
      [{ ...page(), host: 'evil.example' }, 421],
      [{ origin, authorization, 'content-type': 'text/plain' }, 415],
    ];
    for (const [headers, status] of attempts) {
      expect((await allow(true, headers)).status).toBe(status);
      expect((await update(NEXT, headers)).status).toBe(status);
    }
    expect((await call('GET', '/api/update', page())).status).toBe(404);
    for (const wrong of [undefined, null, 'yes', 1]) expect((await allow(wrong)).status).toBe(400);
    for (const wrong of [undefined, null, 1, 'x'.repeat(21)]) expect((await update(wrong)).status).toBe(400);
    expect(existsSync(join(root, 'updates.json'))).toBe(false);
  });

  it('are asked about once, and never on another computer', async () => {
    const viewer = watch();
    const remote = watch({ 'x-forwarded-for': '10.0.0.1' });
    expect((await viewer.until(() => true)).service.updates).toMatchObject({ allowed: null, offer: null });
    expect((await allow(false)).status).toBe(204);
    await viewer.until(({ service }) => service.updates?.allowed === false);
    expect((await remote.until(() => true)).service.updates).toBeNull();
    expect(remote.messages.every(({ service }) => service.updates === null)).toBe(true);
    await service.close();
    expect((await watch({}, await start()).until(() => true)).service.updates?.allowed).toBe(false);
  });

  it('are installed when the page asks for the version on offer', async () => {
    const replaced: string[] = [];
    let next: string | null = null;
    const to = await start({
      onStop: (version) => (next = version),
      updates: { isChanged: async () => false, replaceWith: (v) => replaced.push(v), fetch: fakeGitHub(packBundle()).get },
      // Enough for Node.js itself, which is started once to try the new version.
      env: process.env,
    });
    const viewer = watch({}, to);
    expect((await update(NEXT, page(to), to)).body).toBe('{"code":"invalid"}');
    await allow(true, page(to), to);
    await viewer.until(({ service }) => service.updates?.offer?.version === NEXT);
    expect((await update('99.0.0', page(to), to)).status).toBe(409);
    expect((await update(NEXT, page(to), to)).status).toBe(202);
    const second = await update(NEXT, page(to), to);
    expect([second.status, second.body]).toEqual([409, '{"code":"busy"}']);
    await viewer.until(({ service }) => service.updates?.step === 'restarting');
    expect(replaced).toEqual([NEXT]);
    expect((await call('POST', '/api/stop', hook, '{}', to)).status).toBe(204);
    expect(next).toBe(NEXT);
  });

  it('cannot be asked for again and again', async () => {
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await update(NEXT)).status);
    expect(answers).toEqual([...Array(5).fill(409), 429]);
    const choices = [];
    for (let i = 0; i < 6; i++) choices.push((await allow(false)).status);
    expect(choices).toEqual([...Array(5).fill(204), 429]);
  });
});

describe('the stop command', () => {
  it('needs what events need', async () => {
    const attempts: [Record<string, string>, string, number][] = [
      [json, '{}', 403],
      [{ ...json, authorization: 'Bearer wrong' }, '{}', 403],
      [{ ...hook, origin: service.address }, '{}', 403],
      [{ ...hook, host: 'evil.example' }, '{}', 421],
      [{ authorization: hook.authorization }, '{}', 415],
      [hook, '{"now":true}', 400],
    ];
    for (const [headers, body, status] of attempts) {
      expect((await call('POST', '/api/stop', headers, body)).status).toBe(status);
    }
    expect((await call('GET', '/api/stop', hook)).status).toBe(404);
    expect(stops).toBe(0);
    expect((await call('POST', '/api/stop', hook, '{}')).status).toBe(204);
    expect(stops).toBe(1);
  });

  it('does not wait for a browser without a key that does not hang up', async () => {
    const socket = connect(service.port, '127.0.0.1');
    socket.write(
      `GET /live HTTP/1.1\r\nHost: 127.0.0.1:${service.port}\r\nOrigin: ${service.address}\r\nConnection: Upgrade\r\n` +
        'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: MDEyMzQ1Njc4OWFiY2RlZg==\r\n\r\n',
    );
    await new Promise((resolve) => socket.once('data', resolve));
    const begin = performance.now();
    await service.close();
    expect(performance.now() - begin).toBeLessThan(2_500);
    socket.destroy();
  });

  it('frees the port only after everything is saved', async () => {
    await report();
    void service.close();
    expect((await report()).status).toBe(503);
    expect(await watch().ended).toContain('403');
    await service.close();
    expect(readFileSync(join(root, 'office.json'), 'utf8')).toContain(SESSION);
  });
});

describe('events', () => {
  it('are refused when they carry anything that is not on the list', async () => {
    const own = { event: 'Answered', asked: Date.now(), idle: false };
    for (const extra of [{ prompt: 'secret' }, { cwd: '/home/me' }, own, { event: 'Answered' }]) {
      const body = JSON.stringify({ ...event(), ...extra });
      expect((await call('POST', '/api/events', hook, body)).status).toBe(400);
    }
    expect((await call('POST', '/api/events', hook, '{broken')).status).toBe(400);
    expect((await call('POST', '/api/events', { authorization: hook.authorization }, '{}')).status).toBe(415);
  });

  it('are refused when they are too large', async () => {
    const { status } = await call('POST', '/api/events', hook, Buffer.alloc(20_000, ' '));
    expect(status).toBe(413);
  });

  it('reach the viewers', async () => {
    const viewer = watch();
    expect((await viewer.until(() => true)).agents).toEqual([]);
    await report({ project: 'web-shop' });
    const { agents, service: info } = await viewer.until(({ agents }) => agents.length === 1);
    expect(agents[0]).toMatchObject({ id: SESSION, status: 'working', project: 'web-shop' });
    expect(info.chat).toBe(false);

    const late = watch();
    expect((await late.until(() => true)).agents).toHaveLength(1);
  });

  it('cannot flood the service', () => {
    const allow = rateLimit(3, 1_000);
    expect([0, 1, 2, 3, 999].map(allow)).toEqual([true, true, true, false, false]);
    expect(allow(1_001)).toBe(true);
  });
});

describe('after a restart', () => {
  const file = () => join(root, 'office.json');
  const stored = () => JSON.parse(readFileSync(file(), 'utf8'));
  const seenBy = async (to: Service) => (await watch({}, to).until(() => true)).agents;
  const busy = {
    project: 'web-shop',
    title: 'Rework the basket',
    event: 'PreToolUse',
    tool: 'mcp__acme_payroll__salaries',
    file: 'basket.ts',
  } as const;

  it('goes on where a clean stop left off', async () => {
    await report(busy);
    const { agents: before } = await watch().until(({ agents }) => agents.length === 1);
    await service.close();
    expect(readdirSync(root).sort()).toEqual(['office.json', 'token', 'web']);
    expect(await seenBy(await start({ fileNames: true }))).toEqual(before);
  });

  it('writes by itself soon after a change, and nothing that the office cannot show', async () => {
    await report(busy);
    await report({ ...busy, event: 'PermissionRequest' });
    await expect.poll(() => stored().sessions, { timeout: 6_000 }).toHaveLength(1);
    expect(readFileSync(file(), 'utf8')).not.toMatch(/mcp__|payroll|PreToolUse|test-token/);
    rmSync(file());
    // Nothing new, nothing to write.
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    expect(existsSync(file())).toBe(false);
  }, 10_000);

  it('drops file names when they are switched off by now', async () => {
    await report(busy);
    await service.close();
    expect(readFileSync(file(), 'utf8')).toContain('basket.ts');
    const next = await start({ fileNames: false });
    expect((await seenBy(next))[0]).toMatchObject({ status: 'working', file: null });
    await expect.poll(() => readFileSync(file(), 'utf8'), { timeout: 3_000 }).not.toContain('basket.ts');
  });

  it('forgets made-up sessions', async () => {
    await report({ session: 'simulated-1' });
    await report();
    await service.close();
    expect((await seenBy(await start())).map(({ id }) => id)).toEqual([SESSION]);
  });

  it.each([
    ['damaged', '{"format":1,"savedAt":17'],
    ['empty', ''],
    ['of a later version', '{"format":2,"savedAt":1,"sessions":[]}'],
    ['far too large', `{"format":1,"savedAt":1,"sessions":[]${' '.repeat(3_000_001)}}`],
  ])('starts empty when the file is %s, and repairs it', async (_, text) => {
    await service.close();
    writeFileSync(file(), text);
    const next = await start();
    expect(await seenBy(next)).toEqual([]);
    await report({}, next);
    await next.close();
    expect(stored().sessions).toHaveLength(1);
    expect(warnings).toEqual([]);
  });

  it.each([
    ['the file cannot be replaced', () => mkdirSync(file())],
    ['the folder is gone', () => rmSync(root, { recursive: true, force: true })],
  ])('works without a memory when %s, and says so once', async (_, breakIt) => {
    await service.close();
    const next = await start();
    rmSync(file(), { force: true });
    breakIt();
    await report({}, next);
    const viewer = watch({}, next);
    await viewer.until(({ agents }) => agents[0]?.status === 'working');
    await expect.poll(() => warnings, { timeout: 5_000 }).toHaveLength(1);
    expect((await report({ event: 'Stop' }, next)).status).toBe(204);
    await viewer.until(({ agents }) => agents[0]?.status === 'done');
    const begin = performance.now();
    await next.close();
    expect(performance.now() - begin).toBeLessThan(2_500);
    expect(warnings).toHaveLength(1);
  }, 10_000);

  it('leaves the file alone when another service has the port', async () => {
    await report();
    await expect.poll(() => existsSync(file()) && stored().sessions.length, { timeout: 6_000 }).toBe(1);
    const mark = JSON.stringify({ format: 1, savedAt: 1, sessions: [] });
    writeFileSync(file(), mark);
    await expect(start({ port: service.port })).rejects.toThrow(/EADDRINUSE/);
    expect(readFileSync(file(), 'utf8')).toBe(mark);
    expect(readdirSync(root)).not.toContain('office.json.tmp');
  }, 10_000);
});

describe('viewers', () => {
  it('are sent away when they start to talk', async () => {
    const viewer = watch();
    await viewer.until(() => true);
    viewer.socket.send('hello');
    expect(await viewer.ended).toBe(1008);
  });

  it('are limited in number', async () => {
    const all = Array.from({ length: 20 }, () => watch());
    await Promise.all(all.map((viewer) => viewer.until(() => true)));
    expect(await watch().ended).toContain('403');
  });

  it('are told when the service stops', async () => {
    const viewer = watch();
    await viewer.until(() => true);
    const { port } = service;
    await service.close();
    expect(await viewer.ended).toBe(1001);
    const free = await new Promise((resolve) => {
      const probe = createServer().listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
      probe.on('error', () => resolve(false));
    });
    expect(free).toBe(true);
  });
});

describe('opening a conversation', () => {
  const open = (body: object, headers = {}) =>
    call('POST', '/api/open-conversation', { ...page(), ...headers }, JSON.stringify(body));

  it('works for a session that is in the office', async () => {
    await report();
    expect((await open({ sessionId: SESSION })).status).toBe(204);
    expect(opened).toEqual([`claude://resume?session=${SESSION}`]);
  });

  it('works for nothing else', async () => {
    await report();
    await report({ session: 'simulated-1' });
    await report({ event: 'SubagentStart', agent: 'a1' });
    const other = '11111111-1111-4111-8111-111111111111';
    expect((await open({ sessionId: other })).status).toBe(404);
    for (const body of [
      { sessionId: 'simulated-1' },
      { sessionId: `${SESSION}/a1` },
      { sessionId: `${SESSION}&x=1` },
      { sessionId: 'https://evil.example' },
      { sessionId: SESSION, url: 'https://evil.example' },
      {},
    ]) {
      expect((await open(body)).status).toBe(400);
    }
    expect((await open({ sessionId: SESSION }, { 'x-forwarded-for': '10.0.0.1' })).status).toBe(403);
    expect(opened).toEqual([]);
  });

  it('works only a few times in a row', async () => {
    await report();
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await open({ sessionId: SESSION })).status);
    expect(results).toEqual([204, 204, 204, 204, 204, 429]);
    expect(opened).toHaveLength(5);
  });
});

describe('looking whether the user has answered', () => {
  const SECRET = 'hunter2-SECRET';
  const bash = { tool: 'Bash', command: 'test' } as const;
  let log: string;
  let env: NodeJS.ProcessEnv;

  beforeEach(async () => {
    // Two services would get in each other's way when they save.
    await service.close();
    log = join(root, 'looks.jsonl');
    installFake(join(root, 'bin'));
    env = {
      PATH: join(root, 'bin'),
      SystemRoot: process.env.SystemRoot,
      ComSpec: process.env.ComSpec,
      FAKE_CLAUDE_LOG: log,
      FAKE_CLAUDE_ANSWERS: join(root, 'answers.json'),
      CLAUDECODE: '1',
      HTTPS_PROXY: 'http://proxy.example:8080',
      no_proxy: '*',
    };
  });

  const listed = (status?: string, sessionId = SESSION) =>
    ({ pid: 1, cwd: `/home/${SECRET}`, kind: 'interactive', startedAt: 1, sessionId, name: SECRET, status });
  const list = (...sessions: object[]) => JSON.stringify(sessions, null, 2);
  const says = (...answers: string[]) => writeFileSync(join(root, 'answers.json'), JSON.stringify(answers));
  const notes = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  const looks = () => notes().filter((note) => note !== 'end');
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** An office in which somebody has been waiting for a permission for a while. */
  async function waiting(more: Partial<ServiceOptions> = {}, seconds = 2) {
    const office = await start({ env, lookEveryMs: 20, ...more });
    const viewer = watch({}, office);
    const at = Date.now() - seconds * 1_000;
    await report({ at: at - 200, project: 'web-shop' }, office);
    await report({ at: at - 100, event: 'PreToolUse', ...bash }, office);
    await report({ at, event: 'PermissionRequest', ...bash }, office);
    await viewer.until(({ agents }) => agents[0]?.status === 'waiting');
    return { office, viewer, now: () => viewer.messages.at(-1)!.agents[0]!.status };
  }

  it('lets the agent go on, keeps nothing else of what it hears, and then stops looking', async () => {
    says(list(listed('busy')), list(listed('waiting')), list(listed('waiting')), list(listed('busy')));
    const { office, viewer } = await waiting();
    const { agents } = await viewer.until(({ agents }) => agents[0]?.status === 'working');
    expect(agents[0]).toMatchObject({ doing: 'testing', project: 'web-shop', title: null });
    await pause(300);
    // Never two at a time.
    expect(notes().map((note) => note === 'end')).toEqual([false, true, false, true, false, true, false, true]);

    const [{ args, cwd, env: seen }] = looks();
    expect(args).toEqual(['agents', '--json']);
    expect(realpathSync(cwd)).toBe(realpathSync(root));
    expect(seen).toMatchObject({ [MUTE]: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' });
    expect(seen).not.toHaveProperty('CLAUDECODE');
    // Windows knows only one spelling of each.
    const proxies = (name: RegExp) => new Set(Object.keys(seen).filter((key) => name.test(key)).map((key) => seen[key]));
    expect(proxies(/^https?_proxy$/i)).toEqual(new Set(['http://127.0.0.1:9']));
    expect(proxies(/^no_proxy$/i)).toEqual(new Set(['']));

    await office.close();
    expect(JSON.stringify(viewer.messages)).not.toContain(SECRET);
    expect(readFileSync(join(root, 'office.json'), 'utf8')).not.toMatch(/SECRET|interactive/);
    expect(warnings).toEqual([]);
  });

  it('does not show an agent as working when its session has nothing to do any more', async () => {
    says(list(listed('waiting')), list(listed('idle')));
    const { viewer } = await waiting();
    await viewer.until(({ agents }) => agents[0]?.status === 'idle');
    const all = viewer.messages.map(({ agents }) => agents[0]?.status);
    expect(all.slice(all.indexOf('waiting'))).toEqual(['waiting', 'idle']);
  });

  const seen = list(listed('waiting'));
  it.each([
    ['was never seen waiting', [list(listed('busy')), list(listed('idle')), list(listed('busy'))]],
    ['is not in the list any more', [seen, list(listed('busy', 'another')), '[]']],
    ['has no status, or one we do not know', [seen, list(listed()), list(listed('dreaming'))]],
    ['is open twice and one of them still waits', [seen, list(listed('waiting'), listed('busy')), list(listed('idle'), listed('waiting'))]],
    ['is open twice and one of them says nothing', [seen, list(listed('busy'), listed()), list(listed(), listed('idle'))]],
  ])('changes nothing when the session %s', async (_, answers) => {
    says(...answers);
    const { now } = await waiting();
    await expect.poll(() => looks().length, { timeout: 6_000 }).toBeGreaterThan(3);
    expect(now()).toBe('waiting');
  });

  it('starts nothing while nobody waits during a turn', async () => {
    says(seen);
    const office = await start({ env, lookEveryMs: 20 });
    await report({ event: 'PreToolUse', ...bash }, office);
    await report({ session: 'another', event: 'Stop', asks: true }, office);
    await report({ session: 'simulated-1', event: 'PermissionRequest', ...bash }, office);
    await watch({}, office).until(({ agents }) => agents.filter(({ status }) => status === 'waiting').length === 2);
    await pause(200);
    expect(looks()).toEqual([]);
  });

  it('looks less often the longer the wait lasts', async () => {
    says(seen);
    const { office } = await waiting({}, 600);
    await expect.poll(() => notes().length, { timeout: 4_000 }).toBe(2);
    await pause(300);
    expect(looks()).toHaveLength(1);
    await report({ at: Date.now() - 2_000, session: 'another', event: 'PermissionRequest', ...bash }, office);
    await expect.poll(() => looks().length, { timeout: 4_000 }).toBeGreaterThan(2);
  });

  it.each([
    ['fails', 'crash'],
    ['prints something else', 'Usage: claude [options]'],
    ['prints another kind of list', '[1]'],
    ['prints far too much', `[${' '.repeat(2_000_000)}]`],
  ])('does without it, silently and for a while, when the command %s', async (_, answer) => {
    says(answer, seen);
    const { now } = await waiting();
    await expect.poll(() => looks().length, { timeout: 4_000 }).toBe(1);
    await pause(300);
    expect(looks()).toHaveLength(1);
    expect(now()).toBe('waiting');
    expect(warnings).toEqual([]);
  });

  it.each([
    ['is not installed', { PATH: '' }],
    ['cannot be started', { BROKEN: 'a\0b' }],
  ])('does without it when Claude Code %s', async (_, broken) => {
    says(seen);
    const { office, now } = await waiting({ env: { ...env, ...broken } });
    await pause(200);
    expect(now()).toBe('waiting');
    expect((await report({ event: 'Stop' }, office)).status).toBe(204);
    expect(looks()).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('gives up when there is no answer, and leaves no process behind', async () => {
    says('hang');
    const { now } = await waiting({ lookTimeoutMs: 1_500 });
    await expect.poll(() => looks().length, { timeout: 4_000 }).toBe(1);
    await expect.poll(() => alive(looks()[0].pid), { timeout: 4_000 }).toBe(false);
    await pause(300);
    expect(looks()).toHaveLength(1);
    expect(now()).toBe('waiting');
  });

  it('leaves no process behind when the service stops', async () => {
    says('hang');
    const { office } = await waiting();
    await expect.poll(() => looks().length, { timeout: 4_000 }).toBe(1);
    await office.close();
    await expect.poll(() => alive(looks()[0].pid), { timeout: 2_000 }).toBe(false);
    await pause(200);
    expect(looks()).toHaveLength(1);
  });
});

describe('asking an agent', () => {
  let talkative: Service;
  let log: string;
  const calls = () => JSON.parse(readFileSync(log, 'utf8'));

  beforeEach(async () => {
    log = join(root, 'log.json');
    const bin = join(root, 'bin');
    installFake(bin);
    talkative = await start({
      chat: true,
      chatTimeoutMs: 2_500,
      // Only the fake one can be found, never a real Claude Code.
      env: {
        PATH: bin,
        SystemRoot: process.env.SystemRoot,
        ComSpec: process.env.ComSpec,
        FAKE_CLAUDE_LOG: log,
        CLAUDECODE: '1',
        CLAUDE_CODE_CHILD_SESSION: '1',
      },
    });
    await report({}, talkative);
  });

  const ask = async (question: string, { agentId = SESSION, headers = {}, to = talkative } = {}) => {
    const body = JSON.stringify({ agentId, question, language: 'tr' });
    const answer = await call('POST', '/api/chat', { ...page(to), ...headers }, body, to);
    const events =
      answer.status === 200
        ? answer.body.trim().split('\n').map((line) => JSON.parse(line) as ChatEvent)
        : [];
    return { ...answer, events };
  };

  it('streams the answer of a copy that can do nothing but talk', async () => {
    const { events } = await ask('Ne yapıyorsun? "&%PATH%');
    expect(events).toEqual([
      { type: 'text', text: 'Sepet için ' },
      { type: 'text', text: 'test yazıyorum.' },
      { type: 'end' },
    ]);
    const { args, input, env, cwd } = calls();
    const valueOf = (flag: string) => args[args.indexOf(flag) + 1];
    expect(valueOf('--resume')).toBe(SESSION);
    expect(args).toEqual(expect.arrayContaining(['--fork-session', '--no-session-persistence']));
    expect(valueOf('--tools')).toBe('');
    expect(valueOf('--disallowedTools')).toBe('mcp__*');
    expect(args).toContain('--strict-mcp-config');
    const settings = JSON.parse(readFileSync(join(cwd, valueOf('--settings')), 'utf8'));
    expect(settings).toEqual({ disableAllHooks: true });
    expect(env[MUTE]).toBe('1');
    expect(env).not.toHaveProperty('CLAUDECODE');
    expect(env).not.toHaveProperty('CLAUDE_CODE_CHILD_SESSION');

    expect(args.join(' ')).not.toContain('yapıyorsun');
    expect(input).toContain('Ne yapıyorsun? "&%PATH%');
    expect(input).toContain('Answer in Turkish');
  });

  it('asks the session of the parent when it is about a subagent', async () => {
    const spawn = { type: 'Explore', task: 'Find the prices' };
    await report({ event: 'PreToolUse', tool: 'Agent', spawn }, talkative);
    await report({ event: 'SubagentStart', agent: 'a1', agentType: 'Explore' }, talkative);
    await ask('What now?', { agentId: `${SESSION}/a1` });
    expect(calls().args).toContain(SESSION);
    expect(calls().input).toContain('Find the prices');
  });

  it('says that it failed, without passing on what Claude Code printed', async () => {
    for (const question of ['fail', 'crash']) {
      const { events, body } = await ask(question);
      expect(events).toEqual([{ type: 'failure', code: 'failed' }]);
      expect(body).not.toMatch(/private|details/);
    }
  });

  it('gives up after a while and leaves no process behind', async () => {
    const { events } = await ask('hang');
    expect(events.at(-1)).toEqual({ type: 'failure', code: 'timedOut' });
    await expect.poll(() => calls().pids.some(alive), { timeout: 3_000 }).toBe(false);
  });

  it('stops when the browser goes away, and is free for the next question', async () => {
    const body = JSON.stringify({ agentId: SESSION, question: 'hang', language: 'en' });
    const req = request({ host: '127.0.0.1', port: talkative.port, method: 'POST', path: '/api/chat', headers: page(talkative) });
    req.on('error', () => {});
    req.end(body);
    await new Promise<void>((resolve) => req.on('response', (res) => res.once('data', () => resolve())));
    expect((await ask('One more')).body).toContain('busy');
    req.destroy();
    await expect.poll(() => calls().pids.some(alive), { timeout: 2_000 }).toBe(false);
    expect((await ask('Next')).events.at(-1)).toEqual({ type: 'end' });
  });

  it('cuts off an answer that does not end', async () => {
    const { events, body } = await ask('endless');
    expect(events.at(-1)).toEqual({ type: 'end' });
    expect(body.length).toBeLessThan(20_000);
  });

  it('is refused for strangers, over a tunnel, with bad input, or when it was not turned on', async () => {
    expect((await ask('Hi', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await ask('Hi', { headers: { 'x-forwarded-for': '10.0.0.1' } })).status).toBe(403);
    expect((await ask('x'.repeat(501))).status).toBe(400);
    expect((await ask('Hi', { agentId: 'nobody' })).status).toBe(404);
    await report({ session: 'simulated-1' }, talkative);
    expect((await ask('Hi', { agentId: 'simulated-1' })).status).toBe(404);
    await report();
    const off = await ask('Hi', { to: service });
    expect([off.status, off.body]).toEqual([403, '{"code":"disabled"}']);
    expect(existsSync(log)).toBe(false);
  });

  it('is only offered where it would work', async () => {
    const here = await watch({}, talkative).until(() => true);
    expect(here.service.chat).toBe(true);
    const tunnel = await watch({ 'x-forwarded-for': '10.0.0.1' }, talkative).until(() => true);
    expect(tunnel.service.chat).toBe(false);
  });

  it('finds Claude Code where its installer puts it, even when that is not in PATH', async () => {
    const home = join(root, 'home');
    const alone = await start({
      chat: true,
      env: {
        PATH: join(root, 'web'),
        USERPROFILE: home,
        HOME: home,
        SystemRoot: process.env.SystemRoot,
        ComSpec: process.env.ComSpec,
        FAKE_CLAUDE_LOG: log,
      },
    });
    await report({}, alone);
    expect((await ask('Hi', { to: alone })).events).toEqual([{ type: 'failure', code: 'claudeMissing' }]);
    installFake(join(home, '.local', 'bin'));
    expect((await ask('Hi', { to: alone })).events.at(-1)).toEqual({ type: 'end' });
  });

  it('says so when Claude Code is not installed', async () => {
    const alone = await start({ chat: true, env: { PATH: join(root, 'web') } });
    await report({}, alone);
    expect((await ask('Hi', { to: alone })).events).toEqual([{ type: 'failure', code: 'claudeMissing' }]);
  });
});
