import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { PROGRAM_FILES } from './bundle';
import { bundleName, type Fetch } from './release';

/** For tests: releases that never were on GitHub. */

export const NEXT = '99.1.0';

/** A program that does nothing but say its version. */
export const speaks = (version: string) => `process.stdout.write('${version}\\n')`;

export const programFiles = (main = speaks(NEXT)): Record<string, string> =>
  Object.fromEntries(PROGRAM_FILES.map((path) => [path, path === PROGRAM_FILES[0] ? main : path]));

export function packBundle({ files = programFiles(), ...more }: { files?: Record<string, string>; [name: string]: unknown } = {}): Buffer {
  const encoded = Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path, Buffer.from(content).toString('base64')]),
  );
  return gzipSync(JSON.stringify({ name: 'officommand', version: NEXT, node: '20.19', files: encoded, ...more }));
}

export const digestOf = (packed: Buffer) => `sha256:${createHash('sha256').update(packed).digest('hex')}`;

/** What GitHub says about a release with this file. */
export const releaseAnswer = (packed: Buffer, version = NEXT) => ({
  tag_name: `v${version}`,
  draft: false,
  prerelease: false,
  body: 'What is **new**\r\n',
  assets: [{ name: bundleName(version), size: packed.length, digest: digestOf(packed) as string | null }],
});

/** In place of the internet. Everything that is asked ends up in `asked`. */
export function fakeGitHub(packed: Buffer, answer: object = releaseAnswer(packed)) {
  const asked: string[] = [];
  const get: Fetch = async (address) => {
    asked.push(address);
    return address.startsWith('https://api.github.com/') ? Response.json(answer) : new Response(new Uint8Array(packed));
  };
  return { asked, get };
}
