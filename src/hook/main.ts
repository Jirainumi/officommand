import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import process from 'node:process';
import { DEFAULT_PORT, ROUTES } from '../core/runtime';
import { toHookEvent } from './filter';
import { MUTE } from './mute';

/**
 * Runs for every Claude Code event, as a single file copied into the data folder. It must never disturb Claude
 * Code: whatever happens it prints nothing and exits with 0.
 */
const GIVE_UP_MS = 1_500;
const SEND_TIMEOUT_MS = 500;
const MAX_INPUT_BYTES = 64 * 1024 * 1024;

const quit = () => process.exit(0);
process.on('uncaughtException', quit);
process.on('unhandledRejection', quit);
process.removeAllListeners('warning');
setTimeout(quit, GIVE_UP_MS);

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

async function main() {
  if (process.env[MUTE]) return;

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += (chunk as Buffer).length;
    if (size > MAX_INPUT_BYTES) return;
    chunks.push(chunk as Buffer);
  }
  // Windows editors may have put a byte order mark in front.
  const config = JSON.parse(read('config.json').replace(/^\uFEFF/, '')) as { port?: number; fileNames?: boolean };
  const event = toHookEvent(JSON.parse(Buffer.concat(chunks).toString('utf8')), {
    at: Math.round(performance.timeOrigin),
    projectDir: process.env.CLAUDE_PROJECT_DIR,
    fileNames: config.fileNames === true,
  });
  if (event) await send(event, Number(process.env.OFFICOMMAND_PORT || config.port || DEFAULT_PORT));
}

function send(event: object, port: number): Promise<void> {
  const body = JSON.stringify(event);
  return new Promise((resolve) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path: ROUTES.events,
      method: 'POST',
      timeout: SEND_TIMEOUT_MS,
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        authorization: `Bearer ${read('token').trim()}`,
      },
    });
    req.on('response', () => resolve());
    req.on('error', () => resolve());
    req.on('timeout', () => resolve());
    req.end(body);
  });
}

main().then(quit, quit);
