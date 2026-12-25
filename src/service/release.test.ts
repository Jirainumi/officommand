import { describe, expect, it, vi } from 'vitest';
import { digestOf, NEXT, packBundle, releaseAnswer } from './fake-release';
import { downloadBundle, latestRelease, type Fetch, type Release } from './release';

const packed = packBundle();
const never = new AbortController().signal;
const good = releaseAnswer(packed);
const [file] = good.assets as [(typeof good.assets)[number]];
const look = (answer: object) => latestRelease(async () => Response.json(answer), never);

describe('the latest release', () => {
  it('is asked for by name only, and its notes are kept as text', async () => {
    const requests: unknown[] = [];
    const release = await latestRelease(async (address, { headers, method, body }) => {
      requests.push({ address, headers, method, body });
      return Response.json(good);
    }, never);
    expect(requests).toEqual([
      {
        address: 'https://api.github.com/repositories/1510590439/releases/latest',
        headers: { 'user-agent': 'officommand' },
      },
    ]);
    expect(release).toEqual({ version: NEXT, notes: 'What is **new**', size: packed.length, sha256: digestOf(packed).slice(7) });
    expect((await look({ ...good, body: 'x'.repeat(100_000) }))!.notes).toHaveLength(4_000);
    expect((await look({ ...good, body: null }))!.notes).toBe('');
  });

  it.each<[string, object]>([
    ['a draft', { draft: true }],
    ['a preview', { prerelease: true }],
    ['a tag without v', { tag_name: NEXT }],
    ['a tag with more behind it', { tag_name: `v${NEXT}-beta` }],
    ['a tag that is a path', { tag_name: 'v../../1.0.0' }],
    ['no file', { assets: [] }],
    ['a file with another name', { assets: [{ ...file, name: `officommand-${NEXT}.zip` }] }],
    ['the file of another version', { assets: [{ ...file, name: 'officommand-99.0.0.json.gz' }] }],
    ['no digest', { assets: [{ ...file, digest: null }] }],
    ['another kind of digest', { assets: [{ ...file, digest: 'md5:d41d8cd98f00b204e9800998ecf8427e' }] }],
    ['a digest that is too short', { assets: [{ ...file, digest: 'sha256:abc' }] }],
    ['an empty file', { assets: [{ ...file, size: 0 }] }],
    ['a file that is far too large', { assets: [{ ...file, size: 1e9 }] }],
  ])('is no update with %s', async (_, more) => {
    expect(await look({ ...good, ...more })).toBeNull();
  });

  it.each<[string, () => Response]>([
    ['an error', () => Response.json({ message: 'rate limit' }, { status: 403 })],
    ['another form', () => Response.json({ hello: 'world' })],
    ['no JSON', () => new Response('<html>')],
    ['far too much', () => new Response('x'.repeat(2_000_000))],
    ['a way out of https', () => new Response(null, { status: 302, headers: { location: 'http://api.github.com/x' } })],
    ['redirects without end', () => new Response(null, { status: 302, headers: { location: '/again' } })],
  ])('is not known when GitHub answers with %s', async (_, answer) => {
    await expect(latestRelease(async () => answer(), never)).rejects.toThrow();
  });
});

describe('the download', () => {
  const release: Release = { version: NEXT, notes: '', size: packed.length, sha256: digestOf(packed).slice(7) };
  const serve = (bytes: Uint8Array) => () => new Response(new Uint8Array(bytes));

  it('comes from an address made here, also through a redirect', async () => {
    const asked: string[] = [];
    const get: Fetch = async (address) => {
      asked.push(address);
      const location = 'https://release-assets.example/file';
      return asked.length === 1 ? new Response(null, { status: 302, headers: { location } }) : serve(packed)();
    };
    expect(await downloadBundle(release, get, never)).toEqual(packed);
    expect(asked).toEqual([
      `https://github.com/Jirainumi/officommand/releases/download/v${NEXT}/officommand-${NEXT}.json.gz`,
      'https://release-assets.example/file',
    ]);
  });

  const changed = Buffer.from(packed);
  changed[20]! ^= 1;
  it.each<[string, () => Response, string]>([
    ['a single other bit', serve(changed), 'damaged'],
    ['a missing end', serve(packed.subarray(0, -1)), 'damaged'],
    ['more than announced', serve(Buffer.concat([packed, packed])), 'damaged'],
    ['nothing there', () => new Response('Not Found', { status: 404 }), 'offline'],
    ['a redirect without https', () => new Response(null, { status: 302, headers: { location: 'http://github.com/x' } }), 'offline'],
  ])('is refused with %s', async (_, answer, why) => {
    const asked: string[] = [];
    const get: Fetch = async (address) => (asked.push(address), answer());
    await expect(downloadBundle(release, get, never)).rejects.toMatchObject({ why });
    expect(asked.every((address) => address.startsWith('https://'))).toBe(true);
  });

  it('is not even asked for while Node.js takes any certificate', async () => {
    vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
    const asked: string[] = [];
    const get: Fetch = async (address) => (asked.push(address), serve(packed)());
    await expect(downloadBundle(release, get, never)).rejects.toMatchObject({ why: 'offline' });
    await expect(latestRelease(get, never)).rejects.toThrow(TypeError);
    expect(asked).toEqual([]);
    vi.unstubAllEnvs();
  });

  it('is given up without a connection', async () => {
    const get: Fetch = () => Promise.reject(new TypeError('fetch failed'));
    await expect(downloadBundle(release, get, never)).rejects.toMatchObject({ why: 'offline' });
  });
});
