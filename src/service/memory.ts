import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { OfficeEngine } from '../core/engine';
import { MAX_SAVED_LENGTH, parseOffice, serializeOffice } from '../core/saved';
import { writeWhole } from './disk';

export const OFFICE_FILE = 'office.json';

const SECOND = 1_000;
const GAP = 3 * SECOND;
/** Also without news, so that after a crash we know until when the service was running. */
const SIGN_OF_LIFE = 60 * SECOND;
const LAST_CHANCE = SECOND;

/**
 * Keeps a copy of the office on disk. Works on its own beside the service: nothing waits for it, and when it fails
 * the office goes on without it.
 */
export function officeMemory(
  engine: OfficeEngine,
  folder: string,
  { fileNames, warn }: { fileNames: boolean; warn: (line: string) => void },
) {
  const path = join(folder, OFFICE_FILE);
  let changed = false;
  let startedAt = 0;
  let writing: Promise<void> | null = null;
  let warned = false;

  async function write(): Promise<void> {
    changed = false;
    startedAt = Date.now();
    try {
      await writeWhole(path, serializeOffice(engine.save(startedAt)));
    } catch (error) {
      changed = true;
      if (warned) return;
      warned = true;
      const { code } = error as NodeJS.ErrnoException;
      warn(`The office cannot be saved (${code}), so a restart may forget agents: ${path}`);
    }
  }
  const save = () => {
    writing ??= write().finally(() => (writing = null));
    return writing;
  };

  return {
    /** Fills the empty engine with what was there before, if that can still be used. */
    restore(): void {
      const now = Date.now();
      try {
        const { size } = statSync(path);
        // A character takes at most three bytes.
        const office = size > 3 * MAX_SAVED_LENGTH ? null : parseOffice(readFileSync(path, 'utf8'), now, fileNames);
        if (office) engine.restore(office, now);
      } catch {
        // Not there or not readable: the office starts empty.
      }
      // Replaces a damaged file soon, and one with file names that are no longer wanted.
      changed = true;
    },

    noteChange(): void {
      changed = true;
    },

    /** To be called about once a second. */
    tick(): void {
      if (Date.now() - startedAt >= (changed ? GAP : SIGN_OF_LIFE)) void save();
    },

    /** Saves a last time. Gives up after a moment, because nothing may hold up the exit. */
    async finish(): Promise<void> {
      const last = async () => {
        await writing;
        await save();
      };
      await Promise.race([last(), wait(LAST_CHANCE, undefined, { ref: false })]);
    },
  };
}
