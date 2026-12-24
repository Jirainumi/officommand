import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createHttpServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, preview } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';

let root: string;
let heard: unknown[];
const service = createHttpServer((req, res) => {
  heard.push([req.url, req.headers.host, req.headers.origin]);
  res.end('from the service');
});
new WebSocketServer({ server: service }).on('connection', (socket, req) => {
  heard.push([req.url, req.headers.host, req.headers.origin]);
  socket.close();
});

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'officommand-dev-'));
  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
});
afterAll(() => {
  service.closeAllConnections();
  service.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
beforeEach(() => void (heard = []));

/** As `npm run dev` and `npm run preview` start them, apart from the ports and the folders. */
const servers = {
  dev: () =>
    createServer({
      logLevel: 'silent',
      cacheDir: join(root, 'cache'),
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { port: 0, watch: null },
    }).then((server) => server.listen()),
  preview: () => preview({ logLevel: 'silent', build: { outDir: root }, preview: { port: 0 } }),
};

describe.each(['dev', 'preview'] as const)('the %s server', (kind) => {
  let port: number;
  let close: () => Promise<void>;
  let before: string | undefined;
  beforeAll(async () => {
    before = process.env.OFFICOMMAND_PORT;
    process.env.OFFICOMMAND_PORT = String((service.address() as AddressInfo).port);
    const server = await servers[kind]();
    port = (server.httpServer!.address() as AddressInfo).port;
    close = () => server.close();
  });
  afterAll(async () => {
    if (before === undefined) delete process.env.OFFICOMMAND_PORT;
    else process.env.OFFICOMMAND_PORT = before;
    await close();
  });

  const call = (method: string, path: string, headers: Record<string, string>) =>
    new Promise<number>((resolve, reject) => {
      const upgrade = { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'MDEyMzQ1Njc4OWFiY2RlZg==' };
      const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(path === '/live' && upgrade), ...headers } });
      req.on('response', (res) => resolve(res.resume().statusCode!));
      req.on('upgrade', (_, socket) => {
        socket.destroy();
        resolve(101);
      });
      req.on('error', reject);
      req.end();
    });

  it('passes on what its own pages ask, in the name of the service', async () => {
    const own = `127.0.0.1:${(service.address() as AddressInfo).port}`;
    const origin = `http://127.0.0.1:${port}`;
    expect(await call('POST', '/api/chat', { origin })).toBe(200);
    expect(await call('POST', '/api/chat', { origin: `http://localhost:${port}`, host: `localhost:${port}` })).toBe(200);
    expect(await call('GET', '/api/health', {})).toBe(200);
    expect(await call('GET', '/live', { origin })).toBe(101);
    expect(heard).toEqual(
      ['/api/chat', '/api/chat', '/api/health', '/live'].map((path) => [path, own, `http://${own}`]),
    );
  });

  it('refuses everybody else', async () => {
    const own = `http://127.0.0.1:${port}`;
    const foreign: Record<string, string>[] = [
      { origin: 'https://evil.example' },
      { origin: 'null' },
      { origin: 'http://127.0.0.1:1' },
      { origin: `http://evil.example:${port}`, host: `evil.example:${port}` },
      { origin: own, host: `evil.example:${port}` },
    ];
    for (const headers of foreign) {
      for (const [method, path] of [['GET', '/live'], ['POST', '/api/chat'], ['GET', '/api/health']] as const) {
        expect([403, 404]).toContain(await call(method, path, headers));
      }
    }
    expect([403, 404]).toContain(await call('GET', '/live', {}));
    expect([403, 404]).toContain(await call('POST', '/api/chat', {}));
    expect(heard).toEqual([]);
  });
});
