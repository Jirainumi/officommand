import {
  chatEventSchema,
  failureSchema,
  liveMessageSchema,
  type ChatEvent,
} from '../core/protocol';
import { ROUTES } from '../core/runtime';
import type { z } from '../core/schema';
import { Refusal, type Source } from './source';

const FIRST_RETRY_MS = 500;
const SLOWEST_RETRY_MS = 10_000;

export const liveSource: Source = {
  open(sink) {
    let stopped = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket;

    const connect = () => {
      const url = new URL(ROUTES.live, location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url);
      socket.onmessage = ({ data }) => {
        if (stopped) return;
        const message = parseJson(liveMessageSchema, data);
        // Something that does not speak our protocol, or a service newer than this page.
        if (!message) return socket.close();
        retries = 0;
        sink.link('open');
        sink.office(message);
      };
      socket.onclose = () => {
        if (stopped) return;
        sink.link('lost');
        timer = setTimeout(connect, Math.min(FIRST_RETRY_MS * 2 ** retries++, SLOWEST_RETRY_MS));
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.close();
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
};

async function post(route: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(route, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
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
