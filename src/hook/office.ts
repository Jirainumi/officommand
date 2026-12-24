import { randomBytes } from 'node:crypto';
import { Agent, request } from 'node:http';
import { ROUTES } from '../core/runtime';
import { proofFor } from './secrets';

export interface Reply {
  status: number;
  body: string;
}

const MAX_REPLY_LENGTH = 1_000;

/** Any program can sit on the port. This one is ours only if it knows the token. */
export async function isOurOffice(port: number, token: string, timeoutMs: number): Promise<boolean> {
  const agent = new Agent();
  try {
    return await proves(agent, port, token, timeoutMs);
  } finally {
    agent.destroy();
  }
}

/**
 * Sends the token and a message to our own office and to nobody else. `null` when whoever has the port did not prove
 * that it knows the token, or did not answer.
 */
export async function tellOffice(
  port: number,
  token: string,
  path: string,
  message: object,
  timeoutMs: number,
): Promise<Reply | null> {
  // One connection for both, so that nobody can take over the port between the proof and the message.
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  try {
    if (!(await proves(agent, port, token, timeoutMs))) return null;
    const headers = { authorization: `Bearer ${token}` };
    return await post(agent, port, path, message, timeoutMs, { headers, sameConnection: true });
  } finally {
    agent.destroy();
  }
}

async function proves(agent: Agent, port: number, token: string, timeoutMs: number): Promise<boolean> {
  // With an empty token everybody could.
  if (!token) return false;
  const challenge = randomBytes(32).toString('base64url');
  const reply = await post(agent, port, ROUTES.proof, { challenge }, timeoutMs);
  return reply?.status === 200 && reply.body === JSON.stringify({ proof: proofFor(token, port, challenge) });
}

function post(
  agent: Agent,
  port: number,
  path: string,
  message: object,
  timeoutMs: number,
  { headers = {}, sameConnection = false }: { headers?: Record<string, string>; sameConnection?: boolean } = {},
): Promise<Reply | null> {
  const content = JSON.stringify(message);
  return new Promise((resolve) => {
    let reply: Reply | null = null;
    const req = request({
      agent,
      host: '127.0.0.1',
      port,
      path,
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(content), ...headers },
    });
    req.on('response', (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (chunk: string) => {
        body += chunk;
        if (body.length > MAX_REPLY_LENGTH) req.destroy();
      });
      res.on('end', () => (reply = { status: res.statusCode!, body }));
      res.on('error', () => {});
    });
    req.on('error', () => {});
    // Not earlier: only now the connection is free for the next message.
    req.on('close', () => resolve(reply));
    // Nothing has been sent yet at this point.
    if (sameConnection && !req.reusedSocket) req.destroy();
    else req.end(content);
  });
}
