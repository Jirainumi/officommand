import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveMessage } from '../core/protocol';
import { liveSource } from './live';
import type { Link } from './source';

class FakeSocket {
  static all: FakeSocket[] = [];
  static get last() {
    return FakeSocket.all.at(-1)!;
  }
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  readonly url: string;
  constructor(url: URL) {
    this.url = url.href;
    FakeSocket.all.push(this);
  }
  close() {
    this.onclose?.();
  }
  say(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }
}

const empty: LiveMessage = {
  agents: [],
  moves: [],
  service: { version: '1.2.3', chat: false },
};

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { href: 'http://127.0.0.1:47615/app/?x=1' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the live connection', () => {
  const connect = () => {
    const links: Link[] = [];
    const messages: LiveMessage[] = [];
    const close = liveSource.open({
      link: (link) => links.push(link),
      office: (message) => messages.push(message),
    });
    return { links, messages, close };
  };

  it('talks to the service that served the page', () => {
    connect();
    expect(FakeSocket.last.url).toBe('ws://127.0.0.1:47615/live');
  });

  it('counts as open once the service has said something valid', () => {
    const { links, messages } = connect();
    expect(links).toEqual([]);
    FakeSocket.last.say(empty);
    expect(links).toEqual(['open']);
    expect(messages).toEqual([empty]);
  });

  it.each(['not json', { ...empty, agents: [{ id: 'x' }] }, { hello: 'world' }])(
    'drops the connection instead of showing invalid data: %j',
    (nonsense) => {
      const { links, messages } = connect();
      FakeSocket.last.say(nonsense);
      expect(messages).toEqual([]);
      expect(links).toEqual(['lost']);
    },
  );

  it('keeps trying, more and more slowly, and recovers by itself', () => {
    const { links } = connect();
    for (const wait of [500, 1_000, 2_000, 4_000, 8_000, 10_000, 10_000]) {
      const before = FakeSocket.all.length;
      FakeSocket.last.close();
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all.length).toBe(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all.length).toBe(before + 1);
    }
    FakeSocket.last.say(empty);
    expect(links.at(-1)).toBe('open');
    const before = FakeSocket.all.length;
    FakeSocket.last.close();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(before + 1);
  });

  it('stays closed after it was stopped', () => {
    const { links, messages, close } = connect();
    const socket = FakeSocket.last;
    close();
    socket.say(empty);
    vi.advanceTimersByTime(60_000);
    expect({ links, messages, sockets: FakeSocket.all.length }).toEqual({
      links: [],
      messages: [],
      sockets: 1,
    });
  });
});

describe('asking an agent', () => {
  const request = { agentId: 's1', question: 'What now?', language: 'en' } as const;
  const ask = async (response: Response | Error) => {
    vi.stubGlobal('fetch', () =>
      response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
    );
    let text = '';
    const signal = new AbortController().signal;
    const outcome = await liveSource
      .ask(request, (part) => (text += part), signal)
      .then(() => 'complete')
      .catch((error: { code?: string }) => error.code);
    return { text, outcome };
  };
  const stream = (...chunks: string[]) => {
    const bytes = new TextEncoder().encode(chunks.join(''));
    // Cut into small pieces, so that lines and letters are split between chunks.
    return new Response(
      new ReadableStream({
        start(controller) {
          for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
          controller.close();
        },
      }),
    );
  };

  it('puts the streamed answer together', async () => {
    const answer = stream(
      '{"type":"text","text":"Şu an "}\n',
      '{"type":"text","text":"test yazıyorum."}\n',
      '{"type":"end"}\n',
    );
    expect(await ask(answer)).toEqual({ text: 'Şu an test yazıyorum.', outcome: 'complete' });
  });

  it('reports how it went wrong', async () => {
    const late = stream('{"type":"text","text":"Hm"}\n{"type":"failure","code":"timedOut"}\n');
    expect(await ask(late)).toEqual({ text: 'Hm', outcome: 'timedOut' });
    expect((await ask(stream('{"type":"text","text":"Hm"}\n'))).outcome).toBe('failed');
    expect((await ask(stream('garbage\n'))).outcome).toBe('failed');
    expect((await ask(Response.json({ code: 'busy' }, { status: 429 }))).outcome).toBe('busy');
    expect((await ask(new Response('<html>', { status: 502 }))).outcome).toBe('failed');
    expect((await ask(new TypeError('no network'))).outcome).toBe('unreachable');
  });
});
