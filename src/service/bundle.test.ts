import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { VERSION } from '../core/version';
import { openBundle } from './bundle';
import { NEXT, packBundle, programFiles, speaks } from './fake-release';
import { deleteVersions, installVersion } from './versions';

const base64 = (text: string) => Buffer.from(text).toString('base64');
const encoded = Object.fromEntries(Object.entries(programFiles()).map(([path, content]) => [path, base64(content)]));
let root = '';
const temporary = () => (root = mkdtempSync(join(tmpdir(), 'officommand paket ğ-')));
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  root = '';
});

describe('a bundle', () => {
  it('gives back its files', async () => {
    const files = await openBundle(packBundle({ files: { ...programFiles(), 'web/assets/a_b-C1.2': 'ğ' } }), NEXT);
    expect(String(files.get('web/assets/a_b-C1.2'))).toBe('ğ');
    expect(files.size).toBe(5);
  });

  it.each<[string, Buffer]>([
    ['no archive', Buffer.from('hello')],
    ['no JSON inside', gzipSync('hello')],
    ['another name', packBundle({ name: 'other' })],
    ['another version', packBundle({ version: '99.1.1' })],
    ['no version of Node.js', packBundle({ node: 'any' })],
    ['a list in place of the files', gzipSync(JSON.stringify({ name: 'officommand', version: NEXT, node: '20.19', files: [] }))],
    ['content that is no base64', gzipSync(JSON.stringify({ name: 'officommand', version: NEXT, node: '20.19', files: { ...encoded, 'web/a': '§§' } }))],
    ['far more inside than outside', gzipSync(Buffer.alloc(65 * 1024 * 1024, ' '))],
    ...Object.keys(encoded).map((path): [string, Buffer] => {
      const files = programFiles();
      delete files[path];
      return [`no ${path}`, packBundle({ files })];
    }),
  ])('is refused with %s', async (_, packed) => {
    await expect(openBundle(packed, NEXT)).rejects.toMatchObject({ why: 'damaged' });
  });

  it.each([
    ...['../x', 'web/../../x', 'web/..', 'web/./x', 'web//x', '/web/x', 'web/', 'web', 'other/x', 'package.json'],
    ...['C:/x', 'C:x', 'web/C:x', 'web/x:stream', 'web\\x', 'web/..\\x', '//server/x', '__proto__/x', 'WEB/x'],
    ...['web/con', 'web/NUL.js', 'web/com1/x', 'web/lpt9.txt', 'web/x.', 'web/x./y', 'web/x ', 'web/.env', 'web/a b'],
    ...['web/x\0', 'web/x\n', 'web/ğ', 'web/%2e%2e', 'web/~x', 'web/$x', `web/${'x'.repeat(200)}`],
  ])('is refused with the path %j', async (path) => {
    await expect(openBundle(packBundle({ files: { ...programFiles(), [path]: 'x' } }), NEXT)).rejects.toMatchObject({ why: 'damaged' });
  });

  it('is refused for an older Node.js only', async () => {
    await expect(openBundle(packBundle({ node: '24.3' }), NEXT, '24.2.9')).rejects.toMatchObject({ why: 'unsuitable' });
    for (const node of ['24.3', '24.3.0', '20.19']) await openBundle(packBundle({ node }), NEXT, '24.3.0');
  });
});

describe('the folder of the versions', () => {
  it('holds only whole versions', async () => {
    const data = temporary();
    const files = await openBundle(packBundle(), NEXT);
    await installVersion(data, NEXT, files);
    expect(readdirSync(join(data, 'versions'))).toEqual([NEXT]);
    expect(readFileSync(join(data, 'versions', NEXT, 'cli', 'main.mjs'), 'utf8')).toBe(speaks(NEXT));

    // A file where a folder has to be.
    const impossible = new Map([...files, ['web/index.html/x', Buffer.from('x')]]);
    await expect(installVersion(data, '99.2.0', impossible)).rejects.toMatchObject({ why: 'notSaved' });
    expect(existsSync(join(data, 'versions', '99.2.0'))).toBe(false);
  });

  it('is cleared of what we have put there, and of nothing else', () => {
    const data = temporary();
    const theirs = ['photos', '1.0', 'v1.0.0', '1.0.0.zip', '1.0.0.part.old', '.part1.0.0'];
    for (const name of ['1.0.0', '1.1.0', '1.1.0.part', ...theirs]) mkdirSync(join(data, 'versions', name, 'cli'), { recursive: true });
    deleteVersions(data, '1.1.0');
    expect(readdirSync(join(data, 'versions')).sort()).toEqual([...theirs, '1.1.0'].sort());
    deleteVersions(data, null);
    expect(readdirSync(join(data, 'versions')).sort()).toEqual([...theirs].sort());
  });
});

describe('npm run bundle', () => {
  const project = join(import.meta.dirname, '..', '..');
  const bundle = (files: Record<string, string>) => {
    temporary();
    for (const name of ['src', 'node_modules']) symlinkSync(join(project, name), join(root, name), 'junction');
    mkdirSync(join(root, 'tools'));
    for (const name of ['package.json', 'tools/bundle.mjs']) copyFileSync(join(project, name), join(root, name));
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, 'dist', path)), { recursive: true });
      writeFileSync(join(root, 'dist', path), content);
    }
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'tools/bundle.mjs')], { encoding: 'utf8' });
    for (const name of ['src', 'node_modules']) unlinkSync(join(root, name));
    return { status, output: stdout + stderr };
  };
  const build = { ...programFiles(speaks(VERSION)), 'web/assets/index.js': `"${VERSION}"` };

  it('makes a file that the office accepts', async () => {
    const { status, output } = bundle(build);
    expect([status, output]).toEqual([0, expect.stringMatching(/5 files, \d+ bytes\nsha256:[\da-f]{64}\n$/)]);
    const files = await openBundle(readFileSync(join(root, 'release', `officommand-${VERSION}.json.gz`)), VERSION);
    expect(Object.fromEntries([...files].map(([path, content]) => [path, String(content)]))).toEqual(build);
  });

  it.each<[string, Record<string, string>, RegExp]>([
    ['commands of another version', { 'cli/main.mjs': speaks('0.0.1') }, /npm run bundle/],
    ['pages of another version', { 'web/assets/index.js': '"0.0.1"' }, /npm run bundle/],
    ['a path of this computer', { 'hook/hook.mjs': `// ${homedir()}` }, /hook\.mjs contains a path/],
    ['such a path in JSON', { 'web/a.js.map': JSON.stringify(join(homedir(), 'x')) }, /a\.js\.map contains a path/],
    ['a name that an update refuses', { 'web/a b.js': '' }, /would not accept/],
  ])('refuses %s', (_, more, why) => {
    expect(bundle({ ...build, ...more })).toEqual({ status: 1, output: expect.stringMatching(why) });
    expect(existsSync(join(root, 'release'))).toBe(false);
  });
});
