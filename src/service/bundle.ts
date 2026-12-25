import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { z } from '../core/schema';
import { isNewer } from '../core/version';
import { UpdateProblem } from './release';

/** Without one of these a build is not complete. The first one is the program. */
export const PROGRAM_FILES = ['cli/main.mjs', 'web/index.html', 'web/app/index.html', 'hook/hook.mjs'] as const;

/** Many times what a build has today. */
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
const MAX_PATH_LENGTH = 200;

/** Below one of our three folders, in plain letters. No part begins with a dot. */
const PATH = /^(cli|web|hook)(\/[\w@+-][\w@+.-]*)+$/;
/** Names that Windows reads in its own way: devices, whatever follows them, and a dot at the end. */
const SPECIAL = /\/(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)|\.(\/|$)/i;

const bundleSchema = z.object({
  name: z.literal('officommand'),
  version: z.string(),
  /** The oldest Node.js it runs on, as in package.json. */
  node: z.string().regex(/^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/),
  files: z.record(z.string(), z.string()),
});

/** The files of a bundle by their path in the build. Everything in it is checked before anything is written. */
export async function openBundle(packed: Buffer, version: string, node = process.versions.node): Promise<Map<string, Buffer>> {
  let bundle: z.infer<typeof bundleSchema>;
  try {
    const json = await promisify(gunzip)(packed, { maxOutputLength: MAX_UNPACKED_BYTES });
    bundle = bundleSchema.parse(JSON.parse(json.toString('utf8')));
  } catch {
    throw new UpdateProblem('damaged');
  }
  if (bundle.version !== version) throw new UpdateProblem('damaged');
  if (isNewer(bundle.node.split('.').length === 2 ? `${bundle.node}.0` : bundle.node, node)) {
    throw new UpdateProblem('unsuitable');
  }
  const files = new Map<string, Buffer>();
  for (const [path, content] of Object.entries(bundle.files)) {
    const bytes = Buffer.from(content, 'base64');
    const isWhole = bytes.toString('base64') === content;
    if (path.length > MAX_PATH_LENGTH || !PATH.test(path) || SPECIAL.test(path) || !isWhole) throw new UpdateProblem('damaged');
    files.set(path, bytes);
  }
  if (!PROGRAM_FILES.every((path) => files.has(path))) throw new UpdateProblem('damaged');
  return files;
}
