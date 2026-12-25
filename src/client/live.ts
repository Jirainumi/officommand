import {
  anyVersionSchema,
  chatEventSchema,
  failureSchema,
  liveMessageSchema,
  type ChatEvent,
} from '../core/protocol';
import { LIVE_PROTOCOL, NO_KEY, ROUTES } from '../core/runtime';
import type { z } from '../core/schema';
import { enter, isKnown, KEY_STORAGE, loadKey, takeCode } from './key';
import { loadPageOf } from './page';
import { Refusal, type Source } from './source';

const FIRST_RETRY_MS = 500;
const SLOWEST_RETRY_MS = 10_000;

export const liveSource: Source = {
  open(sink) {
    let stopped = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connecting = false;
    let socket: WebSocket | undefined;

    const retry = (link: 'lost' | 'locked') => {
      sink.link(link);
      timer = setTimeout(connect, Math.min(FIRST_RETRY_MS * 2 ** retries++, SLOWEST_RETRY_MS));
    };
    const connect = async () => {
      if (stopped || connecting || socket) return;
      clearTimeout(timer);
      connecting = true;
      const key = loadKey();
      // While our service is off, another program can sit on its port. It is not told the key.
      const known = key === null ? false : await isKnown(key);
      connecting = false;
      if (stopped) return;
      if (known === null) return retry('lost');
      const url = new URL(ROUTES.live, location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url, known ? [LIVE_PROTOCOL, key!] : [LIVE_PROTOCOL]);
      socket.onmessage = ({ data }) => {
        if (stopped) return;
        const message = parseJson(liveMessageSchema, data);
        if (!message) {
          // A service that this page does not understand, whatever the user is doing, or no office at all.
          const other = parseJson(anyVersionSchema, data);
          if (other) loadPageOf(other.service.version);
          return socket?.close();
        }
        retries = 0;
        sink.link('open');
        sink.office(message);
      };
      socket.onclose = ({ code }) => {
        socket = undefined;
        if (stopped) return;
        if (code !== NO_KEY) return retry('lost');
        // Another tab may have got a new one just now.
        if (loadKey() !== key) return void connect();
        // The office of somebody else can be there for a while, and ours come back. Without a key, asking is useless.
        if (key) retry('locked');
        else sink.link('locked');
      };
    };

    const letIn = () => {
      const code = takeCode();
      if (code) void enter(code).then(connect);
      return code !== null;
    };
    // Another tab has got a key.
    const keyChanged = ({ key }: StorageEvent) => {
      if (key === KEY_STORAGE) void connect();
    };
    addEventListener('storage', keyChanged);
    // An address with a code was opened in this very tab, which does not load the page again.
    addEventListener('hashchange', letIn);

    if (!letIn()) void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      removeEventListener('storage', keyChanged);
      removeEventListener('hashchange', letIn);
      socket?.close();
    };
  },

  async ask(request, onText, signal) {
    const response = await post(ROUTES.chat, request, signal);
    for await (const line of lines(response)) {
      const event = parseJson<ChatEvent>(chatEventSchema, line);
      if (event?.type === 'text') onText(event.text);
      else if (event?.type === 'end') return;
      else throw new Refusal(event?.code ?? 'failed');
    }
    throw new Refusal('failed');
  },

  async openConversation(sessionId) {
    await post(ROUTES.openConversation, { sessionId });
  },

  async allowUpdates(allowed) {
    await post(ROUTES.allowUpdates, { allowed });
  },

  async update(version) {
    await post(ROUTES.update, { version });
  },
};

async function post(route: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${loadKey() ?? ''}` },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new Refusal('unreachable');
  }
  if (response.ok) return response;
  throw new Refusal(parseJson(failureSchema, await response.text())?.code ?? 'failed');
}

async function* lines(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const parts = (rest + (value ?? '')).split('\n');
      rest = done ? '' : parts.pop()!;
      yield* parts.filter((part) => part.trim());
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function parseJson<T>(schema: z.ZodType<T>, data: unknown): T | null {
  try {
    return schema.parse(JSON.parse(String(data)));
  } catch {
    return null;
  }
}
