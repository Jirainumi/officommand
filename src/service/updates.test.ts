import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VERSION } from '../core/version';
import { fakeGitHub, NEXT, packBundle, programFiles, releaseAnswer, speaks } from './fake-release';
import type { Fetch } from './release';
import { noteFailure, officeUpdates, UPDATES_FILE, type UpdateOptions } from './updates';

const T0 = 1_800_000_000_000;
const HOUR = 60 * 60 * 1_000;

let data: string;
let warnings: string[];
let started: string[];
const running: ReturnType<typeof officeUpdates>[] = [];

beforeEach(() => {
  data = mkdtempSync(join(tmpdir(), 'officommand sürüm-'));
  warnings = [];
  started = [];
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((updates) => updates.finish()));
  vi.useRealTimers();
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const packed = packBundle();
const offline: Fetch = () => Promise.reject(new TypeError('fetch failed'));

/** As a service does it when it starts. */
function begin(get: Fetch, more: Partial<UpdateOptions> = {}) {
  const updates = officeUpdates(
    data,
    { isChanged: async () => false, replaceWith: (version) => started.push(version), fetch: get, ...more },
    { env: process.env, onChange: () => {}, warn: (line) => warnings.push(line) },
  );
  running.push(updates);
  void updates.start();
  return updates;
}
type Office = ReturnType<typeof begin>;
const end = (updates: Office) => updates.finish();
const offered = (updates: Office) => vi.waitFor(() => expect(updates.info().offer?.version).toBe(NEXT));
const over = (updates: Office) => vi.waitFor(() => expect(updates.info().step).toBeNull(), { timeout: 10_000 });
const versions = () => (existsSync(join(data, 'versions')) ? readdirSync(join(data, 'versions')).sort() : []);
/** Long enough for a request that must not happen. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('looking for new versions', () => {
  it('waits for the answer of the user, then looks at once', async () => {
    const { asked, get } = fakeGitHub(packed);
    const updates = begin(get);
    updates.tick();
    await aMoment();
    expect([asked, updates.info()]).toEqual([
      [],
      { allowed: null, offer: null, changed: false, step: null, failure: null },
    ]);
    expect(existsSync(join(data, UPDATES_FILE))).toBe(false);

    updates.allow(true);
    await offered(updates);
    expect(updates.info()).toMatchObject({ allowed: true, offer: { version: NEXT, notes: 'What is **new**' } });
    expect(asked).toHaveLength(1);
  });

  it('never looks after a no, and does not forget the answer', async () => {
    const { asked, get } = fakeGitHub(packed);
    const first = begin(get);
    first.allow(false);
    await end(first);
    vi.setSystemTime(T0 + 100 * HOUR);
    const second = begin(get);
    second.tick();
    await aMoment();
    expect([asked, second.info().allowed]).toEqual([[], false]);
  });

  it('looks once a day, however often the office starts', async () => {
    const { asked, get } = fakeGitHub(packed);
    const first = begin(get);
    first.allow(true);
    await offered(first);
    first.tick();
    await end(first);

    vi.setSystemTime(T0 + 23.9 * HOUR);
    const second = begin(get);
    // What was found is still there.
    expect(second.info().offer?.version).toBe(NEXT);
    second.tick();
    await aMoment();
    expect(asked).toHaveLength(1);
    vi.setSystemTime(T0 + 24 * HOUR);
    second.tick();
    second.tick();
    await vi.waitFor(() => expect(asked).toHaveLength(2));
  });

  it('is silent without a connection and tries again after an hour, but not when GitHub has answered', async () => {
    let asked = 0;
    let answer: () => Promise<Response> = offline as () => Promise<Response>;
    const updates = begin(() => (asked++, answer()));
    updates.allow(true);
    await aMoment();
    expect([asked, updates.info().failure, warnings]).toEqual([1, null, []]);
    vi.setSystemTime(T0 + 0.9 * HOUR);
    updates.tick();
    await aMoment();
    expect(asked).toBe(1);

    answer = async () => new Response('', { status: 500 });
    vi.setSystemTime(T0 + HOUR);
    updates.tick();
    await aMoment();
    vi.setSystemTime(T0 + 24.9 * HOUR);
    updates.tick();
    await aMoment();
    expect(asked).toBe(2);
    vi.setSystemTime(T0 + 25 * HOUR);
    updates.tick();
    await aMoment();
    expect(asked).toBe(3);
  });

  it('does not wait for years when the clock was wrong', async () => {
    const { asked, get } = fakeGitHub(packed);
    vi.setSystemTime(T0 + 9_000 * HOUR);
    const updates = begin(offline);
    updates.allow(true);
    await end(updates);
    vi.setSystemTime(T0);
    begin(get);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
  });

  it.each([VERSION, '0.0.1'])('does not offer version %s', async (version) => {
    const { asked, get } = fakeGitHub(packed, releaseAnswer(packed, version));
    const updates = begin(get);
    updates.allow(true);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await aMoment();
    expect(updates.info().offer).toBeNull();
    expect(await updates.install(version)).toBe('invalid');
  });

  it.each(['', '{', '[]', '{"allowed":"yes"}', '{"allowed":true}', '\0\0\0'])('asks the user again when the file is damaged: %j', async (text) => {
    writeFileSync(join(data, UPDATES_FILE), text);
    const { asked, get } = fakeGitHub(packed);
    const updates = begin(get);
    await aMoment();
    expect([updates.info().allowed, asked, warnings]).toEqual([null, [], []]);
    updates.allow(false);
    await end(updates);
    expect(JSON.parse(readFileSync(join(data, UPDATES_FILE), 'utf8'))).toMatchObject({ allowed: false });
  });

  it('does not take an offer from the file that could not have come from GitHub', async () => {
    const found = { version: '../../x', notes: '', size: 5, sha256: 'a'.repeat(64) };
    writeFileSync(join(data, UPDATES_FILE), JSON.stringify({ allowed: true, nextTry: T0 + HOUR, found, failure: 'x' }));
    expect(begin(offline).info()).toMatchObject({ allowed: true, offer: null, failure: null });
  });

  it('goes on when the answer cannot be saved', async () => {
    mkdirSync(join(data, UPDATES_FILE));
    const updates = begin(fakeGitHub(packed).get);
    updates.allow(true);
    await offered(updates);
    await vi.waitFor(() => expect(warnings).toEqual([expect.stringMatching(/cannot be saved/)]));
  });
});

describe('an update', () => {
  const ready = async (get: Fetch = fakeGitHub(packed).get, more: Partial<UpdateOptions> = {}) => {
    const updates = begin(get, more);
    updates.allow(true);
    await offered(updates);
    return updates;
  };

  it('is downloaded, tried and then handed on, one at a time', async () => {
    for (const name of ['1.0.0', '1.1.0.part', VERSION, 'photos']) mkdirSync(join(data, 'versions', name), { recursive: true });
    const { asked, get } = fakeGitHub(packed);
    const updates = await ready(get);
    const [first, second] = await Promise.all([updates.install(NEXT), updates.install(NEXT)]);
    expect([first, second]).toEqual([null, 'busy']);
    expect(updates.info().step).toBe('downloading');
    expect(updates.next()).toBeNull();
    await vi.waitFor(() => expect(updates.info().step).toBe('restarting'), { timeout: 10_000 });
    expect(started).toEqual([NEXT]);
    expect(updates.next()).toBe(NEXT);
    expect(await updates.install(NEXT)).toBe('busy');
    expect(asked).toHaveLength(2);
    // The version that is running stays, for the way back. Others go, except for what is not ours.
    expect(versions()).toEqual([VERSION, NEXT, 'photos'].sort());
    // Only who has seen it answer may say so.
    expect(existsSync(join(data, 'version'))).toBe(false);
  });

  it('is not begun for another version than the one on offer, or without permission', async () => {
    const updates = await ready();
    for (const version of ['', '99.0.0', `v${NEXT}`, VERSION, `../${NEXT}`]) expect(await updates.install(version)).toBe('invalid');
    updates.allow(false);
    expect(updates.info().offer).toBeNull();
    expect(await updates.install(NEXT)).toBe('invalid');
    expect([started, versions()]).toEqual([[], []]);
  });

  it('is refused while the user has changed the program', async () => {
    let changed = true;
    const { asked, get } = fakeGitHub(packed);
    const updates = await ready(get, { isChanged: async () => changed });
    expect(updates.info().changed).toBe(true);
    expect(await updates.install(NEXT)).toBe('disabled');
    expect([updates.info().step, asked.length, started]).toEqual([null, 1, []]);
    await end(updates);
    await vi.waitFor(() => expect(begin(get, { isChanged: async () => changed }).info().offer).not.toBeNull());
    await vi.waitFor(() => expect(running.at(-1)!.info().changed).toBe(true));
    // Asked again at that moment, because the page may have been open for long.
    changed = false;
    expect(await running.at(-1)!.install(NEXT)).toBeNull();
    await over(running.at(-1)!).catch(() => {});
    expect(started).toEqual([NEXT]);
  });

  const lies = packBundle({ files: programFiles(speaks('99.0.9')) });
  const crashes = packBundle({ files: programFiles('throw new Error()') });
  const newerNode = packBundle({ node: '99.0' });
  it.each<[string, Fetch, string]>([
    ['the connection is lost', (address, init) => (address.includes('api.') ? fakeGitHub(packed).get(address, init) : offline(address, init)), 'offline'],
    ['the file is another one', fakeGitHub(crashes, releaseAnswer(packed)).get, 'damaged'],
    ['the file holds another version', fakeGitHub(packBundle({ version: '99.0.9' })).get, 'damaged'],
    ['it needs a newer Node.js', fakeGitHub(newerNode).get, 'unsuitable'],
    ['it does not run', fakeGitHub(crashes).get, 'unsuitable'],
    ['it says that it is another version', fakeGitHub(lies).get, 'unsuitable'],
  ])('ends with a reason and without a trace when %s', async (_, get, why) => {
    const updates = await ready(get);
    expect(await updates.install(NEXT)).toBeNull();
    await over(updates);
    expect(updates.info()).toMatchObject({ failure: why, offer: { version: NEXT } });
    expect([started, versions()]).toEqual([[], []]);
    await end(updates);
    expect(begin(get).info().failure).toBe(why);
  });

  it('says so when there is no place for it', async () => {
    writeFileSync(join(data, 'versions'), 'a file');
    const updates = await ready();
    await updates.install(NEXT);
    await over(updates);
    expect(updates.info().failure).toBe('notSaved');
  });

  it.each<[string, (address: string) => Response]>([
    ['offline', () => new Response('', { status: 404 })],
    ['damaged', () => new Response(new Uint8Array(packBundle({ version: '99.0.9' })))],
  ])('looks again soon after a download that was %s, but only once', async (why, file) => {
    let answer: object = releaseAnswer(packed);
    const asked: string[] = [];
    const updates = await ready(async (address) => {
      asked.push(address);
      return address.includes('api.') ? Response.json(answer) : file(address);
    });
    await updates.install(NEXT);
    await over(updates);
    expect([updates.info().failure, asked.length]).toEqual([why, 2]);

    vi.setSystemTime(T0 + HOUR / 4);
    updates.tick();
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    await aMoment();
    vi.setSystemTime(T0 + 24 * HOUR);
    updates.tick();
    await aMoment();
    expect(asked).toHaveLength(3);
    // Still the same release, so still the same problem.
    expect(updates.info()).toMatchObject({ failure: why, offer: { version: NEXT } });

    // Another file under the same number.
    answer = releaseAnswer(packBundle({ note: 'repaired' }));
    vi.setSystemTime(T0 + 25 * HOUR);
    updates.tick();
    await vi.waitFor(() => expect(updates.info()).toMatchObject({ failure: null, offer: { version: NEXT } }));
    answer = { ...releaseAnswer(packed), assets: [] };
    vi.setSystemTime(T0 + 50 * HOUR);
    updates.tick();
    await vi.waitFor(() => expect(updates.info().offer).toBeNull());
  });

  it('leaves everything as it is when the settings are such that nothing could start again', async () => {
    const updates = await ready(undefined, {
      replaceWith: () => {
        throw new Error('The settings cannot be used.');
      },
    });
    await updates.install(NEXT);
    await over(updates);
    expect(updates.info().failure).toBe('notStarted');
    expect([updates.next(), versions()]).toEqual([null, []]);
    expect(warnings).toEqual([`Version ${NEXT} was not started. The settings cannot be used.`]);
  });

  it('is over for the pages when it is certain that this version stays, or after a while', async () => {
    const updates = begin(offline, { onTrial: true });
    updates.tick();
    expect(updates.info().step).toBe('restarting');
    // It has not begun one itself.
    expect(updates.next()).toBeNull();
    expect(await updates.install(NEXT)).toBe('busy');
    writeFileSync(join(data, 'version'), `${VERSION}\n`);
    updates.tick();
    expect(updates.info().step).toBeNull();

    rmSync(join(data, 'version'));
    const forgotten = begin(offline, { onTrial: true });
    vi.setSystemTime(T0 + HOUR);
    forgotten.tick();
    expect(forgotten.info().step).toBeNull();
  });

  it('that failed is no longer mentioned once that version runs, or another try has begun', async () => {
    const updates = await ready();
    await end(updates);
    await noteFailure(data, 'notStarted');
    const again = begin(fakeGitHub(packed).get);
    expect(again.info().failure).toBe('notStarted');
    await again.install(NEXT);
    await vi.waitFor(() => expect(again.info().step).toBe('restarting'), { timeout: 10_000 });
    await end(again);
    expect(JSON.parse(readFileSync(join(data, UPDATES_FILE), 'utf8')).failure).toBeNull();

    // As the version itself finds it, also when it came by hand.
    const found = { version: VERSION, notes: '', size: 5, sha256: 'a'.repeat(64) };
    const memory = { allowed: true, nextTry: Date.now() + HOUR, found, failure: 'notStarted' };
    writeFileSync(join(data, UPDATES_FILE), JSON.stringify(memory));
    expect(begin(offline).info()).toMatchObject({ allowed: true, offer: null, failure: null });
  });

  it('is given up when nobody ends this service', async () => {
    const updates = await ready(undefined, { patience: 50 });
    await updates.install(NEXT);
    await vi.waitFor(() => expect(updates.info().failure).toBe('notStarted'), { timeout: 10_000 });
    expect(updates.next()).toBeNull();
  });

  it('is not carried on by a service that is about to end', async () => {
    const updates = await ready();
    await updates.install(NEXT);
    await end(updates);
    await aMoment();
    expect(started).toEqual([]);
    expect(await updates.install(NEXT)).toBe('busy');
  });

  it('shows the failure of the switch in the next service, until there is another version', async () => {
    await end(await ready());
    await noteFailure(data, 'notStarted');
    const newer = '99.2.0';
    const { get } = fakeGitHub(packed, releaseAnswer(packBundle({ version: newer }), newer));
    const updates = begin(get);
    expect(updates.info()).toMatchObject({ failure: 'notStarted', offer: { version: NEXT } });
    vi.setSystemTime(T0 + 24 * HOUR);
    updates.tick();
    await vi.waitFor(() => expect(updates.info()).toMatchObject({ failure: null, offer: { version: newer } }));
  });
});
