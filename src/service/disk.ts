import { rename, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

/** Where a file is written before it takes its real name. */
export const draftOf = (path: string) => `${path}.tmp`;

/** Written first and then renamed, so that the real file is always complete. */
export async function writeWhole(path: string, text: string): Promise<void> {
  const draft = draftOf(path);
  // `flush`: without it a power cut can leave a renamed but empty file.
  await writeFile(draft, text, { mode: 0o600, flush: true });
  await replace(draft, path);
}

/** On Windows a virus scanner can hold a file for a moment. */
export async function replace(from: string, to: string, attempts = 5): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (attempt === attempts) throw error;
      await wait(50);
    }
  }
}
