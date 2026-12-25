import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { UPDATE_FAILURES, type FailureCode, type UpdateFailure, type Updates } from '../core/protocol';
import { timestamp, z } from '../core/schema';
import { isNewer, VERSION } from '../core/version';
import { openBundle } from './bundle';
import { writeWhole } from './disk';
import { downloadBundle, latestRelease, releaseSchema, UpdateProblem, type Fetch, type Release } from './release';
import { deleteVersions, installVersion, recordedVersion, runsHere } from './versions';

/** What we remember about new versions: the answer of the user, when to ask GitHub again and what it said. */
export const UPDATES_FILE = 'updates.json';

const HOUR = 60 * 60 * 1_000;
const DAY = 24 * HOUR;
const LAST_CHANCE = 1_000;
/** Time to read why a download has failed, before the offer may change. */
const SOON = 60 * 1_000;
/** Longer than a trial can take. */
const LONGEST_TRIAL = 60 * 1_000;

const memorySchema = z.object({
  allowed: z.boolean(),
  /** A day after the last try. */
  nextTry: timestamp,
  found: releaseSchema.nullable().catch(null),
  failure: z.enum(UPDATE_FAILURES).nullable().catch(null),
});
type Memory = z.infer<typeof memorySchema>;

export interface UpdateOptions {
  /** Whether the user has changed the program in the project folder. */
  isChanged: () => Promise<boolean>;
  /** This version has just come with an update, and nobody has recorded yet that it runs. */
  onTrial?: boolean;
  /** Starts the process that ends this service and begins the new version. Throws when neither could start then. */
  replaceWith: (version: string) => void;
  /** How long this service waits for its end. */
  patience?: number;
  /** For tests. Without it, the one that Node.js has at that moment. */
  fetch?: Fetch;
}

/** Looks for new versions if the user wants that, and installs one if the user says so. */
export function officeUpdates(
  dataFolder: string,
  { isChanged, onTrial = false, replaceWith, patience = 30_000, fetch: get = (...request) => fetch(...request) }: UpdateOptions,
  { env, onChange, warn }: { env: NodeJS.ProcessEnv; onChange: () => void; warn: (line: string) => void },
) {
  const closing = new AbortController();
  let memory: Memory | null = null;
  let changed = false;
  /** What is being installed. */
  let target: Release | null = null;
  // For the pages an update is over only when it is certain that this version stays.
  let step: Updates['step'] = onTrial ? 'restarting' : null;
  const began = Date.now();
  let checking = false;
  let deadline: NodeJS.Timeout | undefined;
  let saving = Promise.resolve();
  let warned = false;

  const offer = () => {
    if (target) return target;
    return memory?.allowed && memory.found && isNewer(memory.found.version, VERSION) ? memory.found : null;
  };
  const save = () => {
    const path = join(dataFolder, UPDATES_FILE);
    saving = saving
      .then(() => writeWhole(path, JSON.stringify(memory)))
      .catch(({ code }: NodeJS.ErrnoException) => {
        if (!warned) warn(`What you chose for new versions cannot be saved (${code}): ${path}`);
        warned = true;
      });
  };

  async function check(): Promise<void> {
    const now = Date.now();
    // Far more than a day away means that the clock was wrong before.
    const isDue = memory?.allowed && (now >= memory.nextTry || memory.nextTry > now + 2 * DAY);
    if (!memory || !isDue || checking || target) return;
    checking = true;
    // Before asking, so that a crash cannot lead to asking again and again.
    memory.nextTry = now + DAY;
    save();
    try {
      const found = await latestRelease(get, closing.signal);
      if (found?.sha256 !== memory.found?.sha256) memory.failure = null;
      memory.found = found;
      if (offer()) changed = await isChanged();
    } catch (error) {
      // Nobody was reached. After signing in, the network is often not there yet.
      if (error instanceof TypeError) memory.nextTry = now + HOUR;
    }
    checking = false;
    if (closing.signal.aborted) return;
    save();
    onChange();
  }

  async function install(release: Release): Promise<void> {
    try {
      deleteVersions(dataFolder, VERSION);
      const packed = await downloadBundle(release, get, closing.signal);
      await installVersion(dataFolder, release.version, await openBundle(packed, release.version));
      if (!(await runsHere(dataFolder, release.version, env))) throw new UpdateProblem('unsuitable');
      if (closing.signal.aborted) return;
      try {
        replaceWith(release.version);
      } catch (error) {
        warn(`Version ${release.version} was not started. ${(error as Error).message}`);
        throw new UpdateProblem('notStarted');
      }
      step = 'restarting';
      onChange();
      // Usually this service is gone long before.
      deadline = setTimeout(() => fail('notStarted'), patience);
    } catch (error) {
      if (closing.signal.aborted) return;
      deleteVersions(dataFolder, VERSION);
      fail(error instanceof UpdateProblem ? error.why : 'notSaved');
    }
  }
  function fail(why: UpdateFailure): void {
    target = step = null;
    memory!.failure = why;
    // The release may have been replaced or withdrawn in the meantime.
    if (why === 'offline' || why === 'damaged') memory!.nextTry = Date.now() + SOON;
    save();
    onChange();
  }

  return {
    /** Reads what was there before. Like the saved office, only once the port is ours. */
    async start(): Promise<void> {
      memory = readMemory(dataFolder);
      void check();
      if (offer() && (await isChanged())) {
        changed = true;
        onChange();
      }
    },

    /** To be called about once a second. */
    tick(): void {
      void check();
      const isOver = () => recordedVersion(dataFolder) === VERSION || Date.now() - began > LONGEST_TRIAL;
      if (step !== 'restarting' || target || !isOver()) return;
      step = null;
      onChange();
    },

    info: (): Updates => {
      const found = offer();
      return {
        allowed: memory?.allowed ?? null,
        offer: found && { version: found.version, notes: found.notes },
        changed,
        step,
        // Without an offer it is about a version that has come to run in another way.
        failure: (found && memory?.failure) ?? null,
      };
    },

    allow(allowed: boolean): void {
      const isNew = allowed && !memory?.allowed;
      memory = { found: null, failure: null, ...memory, allowed, nextTry: isNew ? 0 : (memory?.nextTry ?? 0) };
      save();
      onChange();
      void check();
    },

    /** Begins an update to the version the user has seen, or says why not. */
    async install(version: string): Promise<FailureCode | null> {
      if (target || step || closing.signal.aborted) return 'busy';
      const release = offer();
      if (release?.version !== version) return 'invalid';
      target = release;
      changed = await isChanged();
      if (changed) target = null;
      else {
        step = 'downloading';
        memory!.failure = null;
        save();
        void install(release);
      }
      onChange();
      return changed ? 'disabled' : null;
    },

    /** The version that takes over from this service, if that is why it ends. */
    next: () => (target && step === 'restarting' ? target.version : null),

    async finish(): Promise<void> {
      closing.abort();
      clearTimeout(deadline);
      await Promise.race([saving, wait(LAST_CHANCE, undefined, { ref: false })]);
    },
  };
}

/** `null` without a usable file. The user is then asked again. */
function readMemory(dataFolder: string): Memory | null {
  try {
    return memorySchema.parse(JSON.parse(readFileSync(join(dataFolder, UPDATES_FILE), 'utf8')));
  } catch {
    return null;
  }
}

/** Leaves the failure for the next service, while none is running. */
export async function noteFailure(dataFolder: string, failure: UpdateFailure): Promise<void> {
  const memory = readMemory(dataFolder);
  if (memory) await writeWhole(join(dataFolder, UPDATES_FILE), JSON.stringify({ ...memory, failure }));
}
