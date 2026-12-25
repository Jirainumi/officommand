// npm run bundle: builds, then packs the build into the one file that belongs to a release. The office downloads it for
// an update, so it has to be attached to the release on GitHub under exactly this name.
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import process from 'node:process';
import { gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const release = join(root, 'release');
const { name, version, engines } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const files = {};
for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  files[relative(dist, path).split(sep).join('/')] = readFileSync(path);
}

// With a data folder that does not exist, so that the build answers itself and hands over to no other version.
const env = { ...process.env, OFFICOMMAND_DATA_DIR: join(release, 'none') };
const { stdout } = spawnSync(process.execPath, [join(dist, 'cli', 'main.mjs'), '--version'], { encoding: 'utf8', env });
const pages = Object.keys(files).filter((path) => /^web\/.*\.js$/.test(path));
if (stdout?.trim() !== version || !pages.some((path) => files[path].includes(version))) {
  fail(`The build is not version ${version}. Run: npm run bundle`);
}

const places = [homedir(), root].flatMap((place) => [place, place.replaceAll('\\', '/'), place.replaceAll('\\', '\\\\')]);
for (const [path, content] of Object.entries(files)) {
  const text = content.toString('latin1').toLowerCase();
  const found = places.find((place) => text.includes(Buffer.from(place).toString('latin1').toLowerCase()));
  if (found) fail(`dist/${path} contains a path of this computer: ${found}`);
}

const encoded = Object.fromEntries(Object.entries(files).map(([path, content]) => [path, content.toString('base64')]));
const node = engines.node.replace('>=', '');
const packed = gzipSync(JSON.stringify({ name, version, node, files: encoded }), { level: 9 });
// Read by the very code that will read it on the computers of others.
const { module } = await runnerImport(join(root, 'src/service/bundle.ts'), { logLevel: 'error' });
await module.openBundle(packed, version).catch(() => fail('The office would not accept this file.'));

mkdirSync(release, { recursive: true });
const target = join(release, `officommand-${version}.json.gz`);
writeFileSync(target, packed);
const digest = createHash('sha256').update(packed).digest('hex');
process.stdout.write(`${target}\n${Object.keys(files).length} files, ${packed.length} bytes\nsha256:${digest}\n`);

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
