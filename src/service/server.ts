import { writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { OfficeEngine } from '../core/engine';
import { hookEventSchema } from '../core/event';
import {
  allowUpdatesSchema,
  chatRequestSchema,
  conversationUrl,
  enterSchema,
  openConversationSchema,
  updateSchema,
  type ChatEvent,
  type FailureCode,
  type LiveMessage,
} from '../core/protocol';
import { CONTENT_SECURITY_POLICY, LIVE_PROTOCOL, NO_KEY, ROUTES } from '../core/runtime';
import { z } from '../core/schema';
import { VERSION } from '../core/version';
import { browserKey, pageProofFor, proofFor } from '../hook/secrets';
import { isOwnHost, isOwnOrigin, isSame, oneTimeCodes } from './access';
import { askClaude, CHAT_SETTINGS, CHAT_SETTINGS_FILE, sessionStatuses } from './claude';
import { staticFiles } from './files';
import { rateLimit } from './limits';
import { officeMemory } from './memory';
import { officeUpdates, type UpdateOptions } from './updates';

/** Lets the start command tell this service from any other program on the port. */
export const HEALTH_ROUTE = '/api/health';
/** Asks the service to save and stop. Protected like the events. */
export const STOP_ROUTE = '/api/stop';
/** Hands out a one-time code for a browser. Protected like the events. */
export const CODE_ROUTE = '/api/code';
export const CODE_SECONDS = 60;
export const HEALTH = { service: 'officommand', version: VERSION };

export interface ServiceOptions {
  port: number;
  /** What the hook has to present to send events. The key of the browsers is derived from it. */
  token: string;
  webRoot: string;
  dataFolder: string;
  chat: boolean;
  /** Whether file names may be remembered across a restart. */
  fileNames: boolean;
  openAddress: (address: string) => void;
  /** Tells the user about a problem that does not stop the service. */
  warn: (line: string) => void;
  /** Somebody who has the token wants the service to end. With a version, that one takes over. */
  onStop: (next: string | null) => void;
  updates: UpdateOptions;
  env?: NodeJS.ProcessEnv;
  chatTimeoutMs?: number;
  lookEveryMs?: number;
  lookTimeoutMs?: number;
}

const SECOND = 1_000;
const MAX_BODY_BYTES = 8 * 1024;
const MAX_VIEWERS = 20;
const MAX_CODES = 5;
const MAX_CONNECTIONS = 200;
/** A viewer that cannot keep up skips updates; the next one is complete anyway. */
const MAX_BACKLOG_BYTES = 1024 * 1024;
const GATHER_MS = 100;
/** Looks become rarer the longer a wait lasts: a twentieth of the time so far, up to this. */
const LONGEST_LOOK_GAP = 15 * SECOND;
/** A fixed form, so that nobody can have something else signed. */
const proofSchema = z.strictObject({ challenge: z.string().regex(/^[\w-]{43}$/) });
/** After a look that failed. The reason, such as an old Claude Code, does not go away at once. */
const LOOK_REST = 5 * 60 * SECOND;

const SECURITY_HEADERS = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

class Refused extends Error {
  readonly status: number;
  readonly code: FailureCode;
  constructor(status: number, code: FailureCode) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export async function startService(options: ServiceOptions) {
  const { token, webRoot, dataFolder, chat, openAddress } = options;
  const { chatTimeoutMs = 90 * SECOND, lookEveryMs = 2 * SECOND, lookTimeoutMs = 5 * SECOND } = options;
  const env = options.env ?? process.env;
  const engine = new OfficeEngine();
  const memory = officeMemory(engine, dataFolder, options);
  const serveFile = staticFiles(webRoot);
  const viewers = new Map<WebSocket, { remote: boolean }>();
  const allowEvent = rateLimit(1_000, 5 * SECOND);
  const allowOpening = rateLimit(5, 30 * SECOND);
  const allowQuestion = rateLimit(10, 5 * 60 * SECOND);
  const allowEntering = rateLimit(20, 60 * SECOND);
  const allowAnswer = rateLimit(5, 60 * SECOND);
  const allowUpdate = rateLimit(5, 10 * 60 * SECOND);
  const codes = oneTimeCodes(MAX_CODES, CODE_SECONDS * SECOND);
  const key = browserKey(token);
  const answers = new Set<AbortController>();
  if (chat) writeFileSync(join(dataFolder, CHAT_SETTINGS_FILE), JSON.stringify(CHAT_SETTINGS));

  let closing: Promise<void> | undefined;

  let port = options.port;

  // ---- sending the office to the viewers

  let shown = '';
  const message = (snapshot: string, remote: boolean) => {
    const about: LiveMessage['service'] = {
      version: VERSION,
      chat: chat && !remote,
      updates: remote ? null : updates.info(),
    };
    return `${snapshot.slice(0, -1)},"service":${JSON.stringify(about)}}`;
  };
  const send = (socket: WebSocket, remote: boolean) => {
    if (socket.bufferedAmount < MAX_BACKLOG_BYTES) socket.send(message(shown, remote));
  };
  const sendToAll = () => {
    for (const [socket, { remote }] of viewers) send(socket, remote);
  };
  const publish = () => {
    const snapshot = JSON.stringify(engine.snapshot(Date.now()));
    if (snapshot === shown) return;
    shown = snapshot;
    sendToAll();
  };
  let gathering: NodeJS.Timeout | undefined;
  const publishSoon = () => {
    gathering ??= setTimeout(() => {
      gathering = undefined;
      publish();
    }, GATHER_MS);
  };

  const updates = officeUpdates(dataFolder, options.updates, { env, onChange: sendToAll, warn: options.warn });

  // ---- looking whether the user has answered, which no event reports

  let looking: AbortController | undefined;
  let nextLookAt = 0;
  let lookedAt = 0;
  const look = async () => {
    const began = Date.now();
    if (looking || began < nextLookAt) return;
    const asked = engine.lastRequest(began);
    if (asked === null || began - lookedAt < Math.min((began - asked) / 20, LONGEST_LOOK_GAP)) return;

    lookedAt = began;
    looking = new AbortController();
    const statuses = await sessionStatuses({ folder: dataFolder, timeoutMs: lookTimeoutMs, env }, looking.signal);
    looking = undefined;
    if (!statuses) nextLookAt = Date.now() + LOOK_REST;
    else if (engine.observe(statuses, began, Date.now())) {
      memory.noteChange();
      publishSoon();
    }
  };

  // ---- requests

  const presents = (req: IncomingMessage, secret: string) => isSame(req.headers.authorization ?? '', `Bearer ${secret}`);
  /** Only for our own pages, on this computer and with the key. */
  const forPages: Record<string, typeof answer | undefined> = {
    [ROUTES.openConversation]: openConversation,
    [ROUTES.chat]: answer,
    [ROUTES.allowUpdates]: allowUpdates,
    [ROUTES.update]: update,
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isOwnHost(req.headers.host, port)) throw new Refused(421, 'forbidden');
    const url = address(req);
    if (!url) throw new Refused(400, 'invalid');
    const { pathname } = url;

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (pathname === HEALTH_ROUTE) return reply(res, 200, HEALTH);
      if (!serveFile(url, req, res)) reply(res, 404, 'Not found');
      return;
    }
    if (req.method !== 'POST') return reply(res, 405, 'Not allowed');

    if (pathname === ROUTES.proof) {
      // Asked before the token or the key is sent, so it cannot ask for them.
      const isPage = req.headers.origin !== undefined;
      if (isPage && !isOwnOrigin(req.headers.origin, port)) throw new Refused(403, 'forbidden');
      const { challenge } = await body(req, proofSchema);
      return reply(res, 200, { proof: isPage ? pageProofFor(key, challenge) : proofFor(token, port, challenge) });
    }
    if (pathname === ROUTES.events || pathname === STOP_ROUTE || pathname === CODE_ROUTE) {
      // Neither the hook nor our commands are web pages. Whatever sends an origin is one.
      if (req.headers.origin !== undefined || !presents(req, token)) throw new Refused(403, 'forbidden');
      if (pathname === CODE_ROUTE) {
        await body(req, z.strictObject({}));
        return reply(res, 200, { code: codes.issue(Date.now()) });
      }
      if (pathname === STOP_ROUTE) {
        await body(req, z.strictObject({}));
        res.writeHead(204, { connection: 'close' }).end(() => options.onStop(updates.next()));
        return;
      }
      if (closing) throw new Refused(503, 'unreachable');
      if (!allowEvent(Date.now())) throw new Refused(429, 'tooMany');
      engine.receive(await body(req, hookEventSchema), Date.now());
      memory.noteChange();
      publishSoon();
      return void res.writeHead(204).end();
    }
    if (pathname === ROUTES.enter) {
      if (!isOwnOrigin(req.headers.origin, port)) throw new Refused(403, 'forbidden');
      if (!allowEntering(Date.now())) throw new Refused(429, 'tooMany');
      const { code } = await body(req, enterSchema);
      if (!codes.use(code, Date.now())) throw new Refused(403, 'forbidden');
      return reply(res, 200, { key });
    }
    const serve = forPages[pathname];
    if (!serve) return reply(res, 404, 'Not found');
    if (!isOwnOrigin(req.headers.origin, port) || isRemote(req) || !presents(req, key)) throw new Refused(403, 'forbidden');
    return serve(req, res);
  }

  async function allowUpdates(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { allowed } = await body(req, allowUpdatesSchema);
    if (!allowAnswer(Date.now())) throw new Refused(429, 'tooMany');
    updates.allow(allowed);
    res.writeHead(204).end();
  }

  async function update(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { version } = await body(req, updateSchema);
    if (!allowUpdate(Date.now())) throw new Refused(429, 'tooMany');
    const refusal = await updates.install(version);
    if (refusal) throw new Refused(409, refusal);
    res.writeHead(202).end();
  }

  const findAgent = (id: string) => engine.snapshot(Date.now()).agents.find((agent) => agent.id === id);

  async function openConversation(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { sessionId } = await body(req, openConversationSchema);
    const conversation = conversationUrl(sessionId);
    if (!conversation || !findAgent(sessionId)) throw new Refused(404, 'notInOffice');
    if (!allowOpening(Date.now())) throw new Refused(429, 'tooMany');
    openAddress(conversation);
    res.writeHead(204).end();
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!chat) throw new Refused(403, 'disabled');
    const { agentId, question, language } = await body(req, chatRequestSchema);
    const agent = findAgent(agentId);
    if (!agent || !conversationUrl(agent.sessionId)) throw new Refused(404, 'notInOffice');
    if (answers.size > 0) throw new Refused(429, 'busy');
    if (!allowQuestion(Date.now())) throw new Refused(429, 'tooMany');

    const abort = new AbortController();
    answers.add(abort);
    res.on('close', () => abort.abort());
    const write = (event: ChatEvent) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    };
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
    res.flushHeaders();
    const about = agent.parentId === null ? null : (agent.task ?? agent.type ?? 'a subtask');
    const failure = await askClaude(
      { sessionId: agent.sessionId, subagent: about, question, language },
      { folder: dataFolder, timeoutMs: chatTimeoutMs, env },
      (text) => write({ type: 'text', text }),
      abort.signal,
    ).finally(() => answers.delete(abort));
    write(failure ? { type: 'failure', code: failure } : { type: 'end' });
    res.end();
  }

  const server = createServer({ headersTimeout: 5 * SECOND, requestTimeout: 10 * SECOND }, (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    handle(req, res).catch((error: unknown) => {
      const { status, code } = error instanceof Refused ? error : new Refused(500, 'failed');
      if (res.headersSent) return res.destroy();
      // The rest of a refused body is not worth reading.
      res.setHeader('connection', 'close');
      reply(res, status, { code });
    });
  });
  server.maxConnections = MAX_CONNECTIONS;

  // ---- the live connection

  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
    // Never repeats the key.
    handleProtocols: (names) => names.has(LIVE_PROTOCOL) && LIVE_PROTOCOL,
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const welcome =
      !closing &&
      address(req)?.pathname === ROUTES.live &&
      isOwnHost(req.headers.host, port) &&
      isOwnOrigin(req.headers.origin, port) &&
      viewers.size < MAX_VIEWERS;
    if (!welcome) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    const [, given = ''] = (req.headers['sec-websocket-protocol'] ?? '').split(',');
    sockets.handleUpgrade(req, socket, head, (viewer) => {
      viewer.on('error', () => viewer.terminate());
      // Said on the open connection, because a page is not told why one could not be opened.
      if (!isSame(given.trim(), key)) return viewer.close(NO_KEY);
      const remote = isRemote(req);
      viewers.set(viewer, { remote });
      viewer.on('close', () => viewers.delete(viewer));
      // Browsers have nothing to say here.
      viewer.on('message', () => viewer.close(1008));
      send(viewer, remote);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host: '127.0.0.1', exclusive: true }, resolve);
  });
  port = (server.address() as AddressInfo).port;
  // Not earlier: when the port is taken, the file belongs to the service that has it. Nobody can have connected
  // yet, because all this happens before Node.js looks at the network again.
  memory.restore();
  void updates.start();
  publish();
  // States also change by the mere passing of time. Not started earlier either: when the port is taken, nothing
  // may keep the process alive.
  const clock = setInterval(() => {
    publish();
    memory.tick();
    updates.tick();
  }, SECOND);
  const looks = setInterval(() => void look(), lookEveryMs);

  return {
    port,
    address: `http://127.0.0.1:${port}`,
    newCode: () => codes.issue(Date.now()),
    close: () => (closing ??= shutDown()),
  };

  async function shutDown(): Promise<void> {
    clearInterval(clock);
    clearInterval(looks);
    looking?.abort();
    clearTimeout(gathering);
    for (const abort of answers) abort.abort();
    for (const viewer of viewers.keys()) viewer.close(1001);
    // While the port is still ours: whoever gets it next may read the file at once.
    await Promise.all([memory.finish(), updates.finish()]);
    const closed = new Promise((resolve) => server.close(resolve));
    setTimeout(() => {
      for (const viewer of sockets.clients) viewer.terminate();
      server.closeAllConnections();
    }, 500).unref();
    server.closeIdleConnections();
    await closed;
  }
}
export type Service = Awaited<ReturnType<typeof startService>>;

/** `null` for request lines that are no address, or that try to name another host. */
function address(req: IncomingMessage): URL | null {
  const base = 'http://localhost';
  const path = req.url ?? '/';
  const url = URL.canParse(path, base) ? new URL(path, base) : null;
  return url?.origin === base ? url : null;
}

/** Reached through a proxy or tunnel. We only ever hear from this computer, so these headers are the sign. */
const isRemote = ({ headers }: IncomingMessage) =>
  ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'via'].some((name) => name in headers);

function reply(res: ServerResponse, status: number, content: string | object): void {
  const text = typeof content === 'string';
  res
    .writeHead(status, { 'content-type': text ? 'text/plain; charset=utf-8' : 'application/json', 'cache-control': 'no-store' })
    .end(text ? content : JSON.stringify(content));
}

async function body<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  // Web pages of others cannot send this type without asking first, and we never agree.
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refused(415, 'invalid');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Refused(413, 'invalid');
    chunks.push(chunk);
  }
  try {
    return schema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    throw new Refused(400, 'invalid');
  }
}
