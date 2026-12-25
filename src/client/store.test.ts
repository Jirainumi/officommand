import { beforeEach, describe, expect, it } from 'vitest';
import { OfficeEngine } from '../core/engine';
import type { LiveMessage } from '../core/protocol';
import { Refusal, type Sink, type Source } from './source';
import { createOfficeStore } from './store';

/** An office with one idle agent per session id. */
function office(...sessions: string[]): LiveMessage {
  const engine = new OfficeEngine();
  for (const session of sessions) engine.receive({ event: 'SessionStart', at: 1_000, session }, 1_000);
  return { ...engine.snapshot(1_000), service: { version: '1.2.3', chat: true, updates: null } };
}

class FakeSource implements Source {
  sink!: Sink;
  stopped = 0;
  asked: { question: string; onText: (text: string) => void; signal: AbortSignal }[] = [];
  finish!: () => void;
  refuse!: (error: unknown) => void;
  open(sink: Sink) {
    this.sink = sink;
    return () => void this.stopped++;
  }
  ask(...[{ question }, onText, signal]: Parameters<Source['ask']>) {
    this.asked.push({ question, onText, signal });
    return new Promise<void>((resolve, reject) => {
      this.finish = resolve;
      this.refuse = reject;
    });
  }
  async openConversation() {}
  async allowUpdates() {}
  async update() {}
}

let saved: Map<string, string>;
let live: FakeSource;
let demo: FakeSource;
const storage = () => ({
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
});
const createStore = (browserLanguage = 'en-US') =>
  createOfficeStore({ sources: { live, demo }, storage, browserLanguage });

beforeEach(() => {
  saved = new Map();
  live = new FakeSource();
  demo = new FakeSource();
});

describe('live and demo', () => {
  it('never mix, not even when the old source has something in flight', () => {
    const store = createStore();
    store.getState().connect('live');
    const oldSink = live.sink;
    oldSink.link('open');
    oldSink.office(office('real'));
    store.getState().select('real');
    store.getState().openChat('real');

    store.getState().connect('demo');
    expect(live.stopped).toBe(1);
    expect(store.getState()).toMatchObject({
      mode: 'demo',
      link: 'connecting',
      agents: [],
      moves: [],
      service: null,
      selectedId: null,
      chat: null,
    });

    demo.sink.office(office('pretend'));
    oldSink.office(office('real'));
    oldSink.link('lost');
    expect(store.getState().agents.map((a) => a.id)).toEqual(['pretend']);
    expect(store.getState().link).toBe('connecting');
  });

  it('do not share answers either', async () => {
    const store = createStore();
    store.getState().connect('live');
    live.sink.office(office('real'));
    store.getState().openChat('real');
    const asking = store.getState().ask('What now?');

    store.getState().connect('demo');
    store.getState().openChat('pretend');
    expect(live.asked[0]!.signal.aborted).toBe(true);
    live.asked[0]!.onText('a real answer');
    live.finish();
    await asking;
    expect(store.getState().chat).toMatchObject({ agentId: 'pretend', lines: [] });
  });
});

describe('updates', () => {
  it('keep the objects of agents that did not change', () => {
    const store = createStore();
    store.getState().connect('live');
    live.sink.office(office('a', 'b'));
    const { agents } = store.getState();
    live.sink.office(office('a', 'b'));
    expect(store.getState().agents).toBe(agents);
    live.sink.office(office('a', 'b', 'c'));
    expect(store.getState().agents[0]).toBe(agents[0]);
    expect(store.getState().agents).toHaveLength(3);
  });

  it('let go of an agent that has left', () => {
    const store = createStore();
    store.getState().connect('live');
    live.sink.office(office('a', 'b'));
    store.getState().select('a');
    store.getState().aim({ kind: 'follow', agentId: 'a' });
    live.sink.office(office('b'));
    expect(store.getState()).toMatchObject({ selectedId: null, camera: { kind: 'free' } });
  });

  it('make a repeated camera request a new one', () => {
    const store = createStore();
    const home = { kind: 'home' } as const;
    store.getState().aim(home);
    const first = store.getState().camera;
    store.getState().aim(home);
    expect(store.getState().camera).not.toBe(first);
  });
});

describe('the camera', () => {
  const open = () => {
    const store = createStore();
    store.getState().connect('live');
    live.sink.office(office('a', 'b'));
    return store;
  };

  it('takes every step, also the same one twice', () => {
    const store = open();
    const steps: unknown[] = [];
    store.subscribe(({ step }, previous) => step !== previous.step && steps.push(step?.move));
    store.getState().nudge('closer');
    store.getState().nudge('closer');
    expect(steps).toEqual(['closer', 'closer']);
    expect(store.getState().camera).toEqual({ kind: 'free' });
  });

  it('follows on while the user turns and zooms, and lets go when they pan', () => {
    const store = open();
    store.getState().aim({ kind: 'follow', agentId: 'a' });
    const { camera } = store.getState();
    for (const move of ['closer', 'farther', 'turnLeft', 'turnRight'] as const) store.getState().nudge(move);
    expect(store.getState().camera).toBe(camera);
    store.getState().nudge('up');
    expect(store.getState().camera).toEqual({ kind: 'free' });
  });

  it('comes out of the office the way it went in', () => {
    const store = open();
    store.getState().aim({ kind: 'follow', agentId: 'a' });
    const { camera } = store.getState();
    store.getState().aim({ kind: 'walk' });
    store.getState().aim({ kind: 'eyes', agentId: 'b' });
    store.getState().nudge('closer');
    expect(store.getState()).toMatchObject({ camera: { kind: 'eyes' }, step: null });
    store.getState().leave();
    expect(store.getState().camera).toBe(camera);
    store.getState().leave();
    expect(store.getState().camera).toBe(camera);

    store.getState().aim({ kind: 'walk' });
    live.sink.office(office('b'));
    store.getState().leave();
    expect(store.getState().camera).toEqual({ kind: 'free' });
  });
});

describe('talking to an agent', () => {
  const open = () => {
    const store = createStore();
    store.getState().connect('live');
    live.sink.office(office('a', 'b'));
    store.getState().openChat('a');
    return store;
  };

  it('grows the answer line by line', async () => {
    const store = open();
    const asking = store.getState().ask('  What now?  ');
    expect(store.getState().chat).toMatchObject({ answering: true, lines: [{}, { text: '' }] });
    live.asked[0]!.onText('Writing ');
    live.asked[0]!.onText('tests.');
    live.finish();
    await asking;
    expect(store.getState().chat).toEqual({
      agentId: 'a',
      answering: false,
      failure: null,
      lines: [
        { from: 'user', text: 'What now?' },
        { from: 'agent', text: 'Writing tests.' },
      ],
    });
  });

  it('allows one question at a time and no empty ones', async () => {
    const store = open();
    await store.getState().ask('   ');
    void store.getState().ask('First');
    await store.getState().ask('Second');
    expect(live.asked.map((a) => a.question)).toEqual(['First']);
  });

  it('says why there is no answer and lets the user try again', async () => {
    const store = open();
    const asking = store.getState().ask('What now?');
    live.refuse(new Refusal('busy'));
    await asking;
    expect(store.getState().chat).toMatchObject({
      answering: false,
      failure: 'busy',
      lines: [{ from: 'user' }],
    });
    void store.getState().ask('And now?');
    expect(store.getState().chat).toMatchObject({ answering: true, failure: null });
  });

  it('stops the answer when the panel closes or moves on to somebody else', async () => {
    const store = open();
    const asking = store.getState().ask('What now?');
    store.getState().openChat('b');
    expect(live.asked[0]!.signal.aborted).toBe(true);
    live.finish();
    await asking;
    expect(store.getState().chat).toMatchObject({ agentId: 'b', lines: [], answering: false });
  });
});

describe('settings', () => {
  it('start with the language of the browser and are remembered', () => {
    expect(createStore('tr-TR').getState().settings).toEqual({
      theme: 'night',
      language: 'tr',
      quality: 'medium',
      motion: 'system',
      labels: true,
      turning: false,
    });
    const store = createStore('de');
    expect(store.getState().settings.language).toBe('en');
    store.getState().change({ language: 'tr', theme: 'nordic', labels: false });
    expect(createStore('de').getState().settings).toMatchObject({
      language: 'tr',
      theme: 'nordic',
      labels: false,
    });
  });

  it('survive damaged storage, value by value', () => {
    saved.set('officommand.settings', JSON.stringify({ theme: 'neon', quality: 'high', turning: 'yes' }));
    expect(createStore().getState().settings).toMatchObject({
      theme: 'night',
      quality: 'high',
      turning: false,
    });
    saved.set('officommand.settings', '{broken');
    expect(createStore().getState().settings.theme).toBe('night');
  });

  it('work without storage at all', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const store = createOfficeStore({
      sources: { live, demo },
      storage: blocked,
      browserLanguage: 'en',
    });
    store.getState().change({ theme: 'pastel' });
    expect(store.getState().settings.theme).toBe('pastel');
  });
});
