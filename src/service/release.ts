import { createHash } from 'node:crypto';
import type { UpdateFailure } from '../core/protocol';
import { REPOSITORY, REPOSITORY_ID } from '../core/runtime';
import { z } from '../core/schema';
import { isVersion } from '../core/version';

export type Fetch = (address: string, init: RequestInit) => Promise<Response>;

/** Why an update cannot go on, in the words of the protocol. */
export class UpdateProblem extends Error {
  readonly why: UpdateFailure;
  constructor(why: UpdateFailure) {
    super(why);
    this.why = why;
  }
}

const SECOND = 1_000;
const MEGABYTE = 1024 * 1024;
const MAX_ANSWER_BYTES = MEGABYTE;
/** Many times what a release has today. */
const MAX_BUNDLE_BYTES = 32 * MEGABYTE;
const MAX_NOTES_LENGTH = 4_000;
const MAX_REDIRECTS = 5;

/** The file of a release that holds the built program. */
export const bundleName = (version: string) => `officommand-${version}.json.gz`;

/** What we keep of a release. It waits in the data folder, so it is checked again when it comes back from there. */
export const releaseSchema = z.object({
  version: z.string().refine(isVersion),
  notes: z.string().max(MAX_NOTES_LENGTH),
  size: z.number().int().min(1).max(MAX_BUNDLE_BYTES),
  sha256: z.string().regex(/^[\da-f]{64}$/),
});
export type Release = z.infer<typeof releaseSchema>;

const answerSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  body: z.string().nullish(),
  assets: z.array(z.object({ name: z.string(), size: z.number(), digest: z.string().nullish() })),
});

/** The latest release, or `null` if there is none that we can install. Throws when GitHub gave no usable answer. */
export async function latestRelease(get: Fetch, signal: AbortSignal): Promise<Release | null> {
  const address = `https://api.github.com/repositories/${REPOSITORY_ID}/releases/latest`;
  const text = (await read(get, address, MAX_ANSWER_BYTES, 15 * SECOND, signal)).toString('utf8');
  const { tag_name, draft, prerelease, body, assets } = answerSchema.parse(JSON.parse(text));
  const version = tag_name.replace(/^v/, '');
  const file = assets.find(({ name }) => name === bundleName(version));
  if (draft || prerelease || tag_name !== `v${version}` || !file) return null;
  const release = releaseSchema.safeParse({
    version,
    notes: (body ?? '').replaceAll('\r\n', '\n').trim().slice(0, MAX_NOTES_LENGTH),
    size: file.size,
    sha256: /^sha256:(.+)$/.exec(file.digest ?? '')?.[1],
  });
  return release.data ?? null;
}

/** The file of the release, exactly as GitHub has announced it. */
export async function downloadBundle({ version, size, sha256 }: Release, get: Fetch, signal: AbortSignal): Promise<Buffer> {
  // Made here and not taken from the answer, so that no answer can lead anywhere else. The size and the digest come from
  // the right repository, so it does no harm that this one is named.
  const address = `https://github.com/${REPOSITORY}/releases/download/v${version}/${bundleName(version)}`;
  let bytes: Buffer;
  try {
    bytes = await read(get, address, size, 5 * 60 * SECOND, signal);
  } catch (error) {
    throw error instanceof UpdateProblem ? error : new UpdateProblem('offline');
  }
  if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new UpdateProblem('damaged');
  }
  return bytes;
}

/** Follows redirects itself, so that not one request goes out without https. */
async function read(get: Fetch, address: string, limit: number, timeoutMs: number, closing: AbortSignal): Promise<Buffer> {
  // Node.js then takes any certificate, so the answer could come from anybody. The same error as without a connection.
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new TypeError('Certificates are not checked');
  const signal = AbortSignal.any([closing, AbortSignal.timeout(timeoutMs)]);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!address.startsWith('https://')) throw new Error('Not encrypted');
    const response = await get(address, { headers: { 'user-agent': 'officommand' }, redirect: 'manual', signal });
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location');
    if (next) {
      await response.body?.cancel();
      address = new URL(next, address).href;
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`Answered with ${response.status}`);
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > limit) throw new UpdateProblem('damaged');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Too many redirects');
}
