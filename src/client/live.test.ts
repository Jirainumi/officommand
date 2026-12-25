import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveMessage } from '../core/protocol';
import { LIVE_PROTOCOL, NO_KEY } from '../core/runtime';
import { VERSION } from '../core/version';
// eslint-disable-next-line no-restricted-imports -- only here: both ends have to sign the same way
import { pageProofFor } from '../hook/secrets';
import { KEY_STORAGE } from './key';
import { liveSource } from './live';
import type { Link } from './source';

class FakeSocket {
  static all: FakeSocket[] = [];
  static get last() {
    return FakeSocket.all.at(-1)!;
  }
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  readonly url: string;
  readonly names: string[];
  constructor(url: URL, names: string[]) {
    this.url = url.href;
    this.names = names;
    FakeSocket.all.push(this);
  }
  close(code = 1006) {
    this.onclose?.({ code });
  }
  say(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }
}

const empty: LiveMessage = {
  agents: [],
  moves: [],
  service: { version: '1.2.3', chat: false, updates: null },
};

const KEY = 'k'.repeat(43);
let stored: Map<string, string>;
let page: EventTarget;
let address: URL;

beforeEach(() => {
  FakeSocket.all = [];
  stored = new Map();
  page = new EventTarget();
  address = new URL('http://127.0.0.1:47615/app/?x=1');
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', address);
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: string) => (address.href = new URL(to, address).href) });
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
  });
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const connect = () => {
  const links: Link[] = [];
  const messages: LiveMessage[] = [];
  const close = liveSource.open({
    link: (link) => links.push(link),
    office: (message) => messages.push(message),
  });
  return { links, messages, close };
};

describe('the live connection', () => {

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

  it('loads the page again, once, for a service that speaks differently and has another version', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (name: string) => kept.get(name) ?? null,
      setItem: (name: string, value: string) => void kept.set(name, value),
    });
    const reload = vi.fn();
    Object.assign(address, { reload });
    const { links } = connect();
    for (const strange of [
      { ...empty, agents: 'none', service: { version: VERSION } },
      { service: { version: '99.0.0', updates: 'new' }, crowd: [] },
      { service: { version: '99.0.0', updates: 'new' }, crowd: [] },
    ]) {
      FakeSocket.last.say(strange);
      vi.advanceTimersByTime(10_000);
    }
    expect(reload).toHaveBeenCalledTimes(1);
    expect(links.at(-1)).toBe('lost');
  });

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

describe('the key of this browser', () => {
  /** Signing takes its own time, whatever the clock of the test says. */
  const connected = (count = 1) => vi.waitFor(() => expect(FakeSocket.all).toHaveLength(count));
  /** A service that knows the key, or something else on its port. */
  const serve = (known = KEY, answer: () => Response | Promise<Response> = () => Response.json({ key: KEY })) => {
    const traded: unknown[] = [];
    vi.stubGlobal('fetch', async (route: string, init: RequestInit) => {
      expect(JSON.stringify(init)).not.toContain(KEY);
      if (route === '/api/proof') {
        return Response.json({ proof: pageProofFor(known, JSON.parse(init.body as string).challenge) });
      }
      traded.push([route, init.body, address.href]);
      return answer();
    });
    return traded;
  };
  const elsewhere = (key: string) => {
    stored.set(key, KEY);
    page.dispatchEvent(Object.assign(new Event('storage'), { key }));
  };

  it('is presented beside the address, never in it', async () => {
    stored.set(KEY_STORAGE, KEY);
    serve();
    connect();
    await connected();
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
    expect(FakeSocket.last.url).not.toContain(KEY);
  });

  it('is not told to an office that does not know it, but tried again in case ours comes back', async () => {
    stored.set(KEY_STORAGE, KEY);
    serve('x'.repeat(43));
    const { links } = connect();
    await connected();
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL]);
    FakeSocket.last.close(NO_KEY);
    expect(links).toEqual(['locked']);
    serve();
    await connected(2);
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['nobody answers', () => Promise.reject(new TypeError('no network'))],
    ['the service is too busy', () => Response.json({ code: 'tooMany' }, { status: 429 })],
    ['the service is failing', () => Response.json({ proof: 'x'.repeat(43) }, { status: 500 })],
    ['another program answers', () => new Response('hello')],
    ['the answer has another form', () => Response.json({ proof: 'x' })],
  ])('is kept for later when %s', async (_, answer) => {
    stored.set(KEY_STORAGE, KEY);
    vi.stubGlobal('fetch', async () => answer());
    const { links } = connect();
    await vi.waitFor(() => expect(links).toEqual(['lost']));
    expect(FakeSocket.all).toEqual([]);
    serve();
    await connected();
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
  });

  it('comes in exchange for the code in the address, which disappears first', async () => {
    address.hash = '#code=abc';
    const traded = serve();
    const { links } = connect();
    expect(FakeSocket.all).toEqual([]);
    await connected();
    expect(traded).toEqual([['/api/enter', '{"code":"abc"}', 'http://127.0.0.1:47615/app/?x=1']]);
    expect([...stored]).toEqual([[KEY_STORAGE, KEY]]);
    expect(FakeSocket.all.map(({ names }) => names)).toEqual([[LIVE_PROTOCOL, KEY]]);
    expect(links).toEqual([]);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['was used before', () => Response.json({ code: 'forbidden' }, { status: 403 })],
    ['gets a strange answer', () => Response.json({ key: 'a b' })],
    ['meets no service', () => Promise.reject(new TypeError('no network'))],
  ])('stays the one from before when the code %s', async (_, answer) => {
    stored.set(KEY_STORAGE, KEY);
    address.hash = '#code=abc';
    serve(KEY, answer);
    connect();
    await connected();
    expect(FakeSocket.all.map(({ names }) => names)).toEqual([[LIVE_PROTOCOL, KEY]]);
  });

  it('is waited for quietly, until another tab gets it', async () => {
    serve();
    const { links } = connect();
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL]);
    FakeSocket.last.close(NO_KEY);
    vi.advanceTimersByTime(60_000);
    elsewhere('officommand.settings');
    expect([links, FakeSocket.all.length]).toEqual([['locked'], 1]);
    elsewhere(KEY_STORAGE);
    await connected(2);
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
    // An open connection is not disturbed.
    elsewhere(KEY_STORAGE);
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('is used at once when it arrives while the page is still being refused', async () => {
    serve();
    const { links } = connect();
    elsewhere(KEY_STORAGE);
    FakeSocket.last.close(NO_KEY);
    await connected(2);
    expect([links, FakeSocket.last.names]).toEqual([[], [LIVE_PROTOCOL, KEY]]);
  });

  it('is also taken from an address opened in the same tab', async () => {
    const { close } = connect();
    FakeSocket.last.close(NO_KEY);
    const traded = serve();
    address.hash = '#code=abc';
    page.dispatchEvent(new Event('hashchange'));
    await connected(2);
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
    close();
    address.hash = '#code=def';
    page.dispatchEvent(new Event('hashchange'));
    elsewhere(KEY_STORAGE);
    await vi.advanceTimersByTimeAsync(100);
    expect([traded.length, FakeSocket.all.length]).toEqual([1, 2]);
  });

  it('is not what is missing when the service is off', () => {
    const { links } = connect();
    FakeSocket.last.close();
    expect(links).toEqual(['lost']);
  });

  it('holds until the page closes when the browser blocks the storage', async () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    address.hash = '#code=abc';
    serve();
    connect();
    await connected();
    expect(FakeSocket.last.names).toEqual([LIVE_PROTOCOL, KEY]);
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

  it('presents the key', async () => {
    stored.set(KEY_STORAGE, KEY);
    const requests: unknown[] = [];
    vi.stubGlobal('fetch', async (route: string, { headers, body }: RequestInit) => {
      requests.push([route, (headers as Record<string, string>).authorization, body]);
      return new Response();
    });
    await liveSource.openConversation('s1');
    await liveSource.allowUpdates(true);
    await liveSource.update('1.2.3');
    expect(requests).toEqual([
      ['/api/open-conversation', `Bearer ${KEY}`, '{"sessionId":"s1"}'],
      ['/api/allow-updates', `Bearer ${KEY}`, '{"allowed":true}'],
      ['/api/update', `Bearer ${KEY}`, '{"version":"1.2.3"}'],
    ]);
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
