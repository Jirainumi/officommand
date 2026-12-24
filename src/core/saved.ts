import { BACKGROUND_KINDS, DOINGS, MILESTONES } from './activity';
import { ERROR_KINDS } from './event';
import { personaSchema } from './persona';
import { SIMULATED } from './runtime';
import { idSchema, text, timestamp, z } from './schema';
import { MAIN, PHASES, WAITS } from './session';

/** Upper bound for the whole file, in characters. An office of 30 agents needs a few ten thousand. */
export const MAX_SAVED_LENGTH = 1_000_000;
/** Far above anything real; keeps a made-up file from filling the office. */
const MANY = 1_000;

const file = text(120).nullable();
const type = text(80).nullable();
const task = text(200).nullable();

const savedSessionSchema = z.object({
  id: idSchema,
  project: text(120).nullable(),
  title: text(200).nullable(),
  lastAt: timestamp,
  agents: z
    .array(
      z.object({
        id: z.union([z.literal(MAIN), idSchema]),
        persona: personaSchema,
        phase: z.enum(PHASES),
        phaseAt: timestamp,
        startedAt: timestamp,
        lastAt: timestamp,
        turnAt: timestamp,
        endedAt: timestamp.nullable(),
        doing: z.enum(DOINGS),
        file,
        pending: z.array(z.tuple([z.enum(WAITS), timestamp])).max(MANY),
        error: z.enum(ERROR_KINDS).nullable(),
        type,
        task,
        foreground: z.boolean(),
        unsure: z.boolean(),
        /** This and the next are missing in files of earlier builds. */
        asks: z.boolean().default(false),
        background: z.enum(BACKGROUND_KINDS).nullable().default(null),
      }),
    )
    .max(MANY)
    .refine((agents) => agents.some(({ id }) => id === MAIN)),
  launches: z.array(z.object({ id: idSchema.nullable(), type, task, at: timestamp })).max(MANY),
  moves: z
    .array(
      z.object({
        at: timestamp,
        agent: z.union([z.literal(MAIN), idSchema]),
        kind: z.enum([...DOINGS, ...MILESTONES]),
        file,
      }),
    )
    .max(MANY),
});

const savedOfficeSchema = z.object({
  /** Goes up when an older program could misread the file. Any other number means: start empty. */
  format: z.literal(1),
  savedAt: timestamp,
  /** The one heard from last comes first. */
  sessions: z.array(savedSessionSchema).max(MANY),
});
/** What survives a restart: only what the office can show. In particular no names of tools. */
export type SavedOffice = z.infer<typeof savedOfficeSchema>;

/** Goes through the schema, so a field that is not listed above cannot get into the file. */
export function serializeOffice({ format, savedAt, sessions }: SavedOffice): string {
  let kept = sessions
    .filter(({ id }) => !id.startsWith(SIMULATED))
    .flatMap((session) => savedSessionSchema.safeParse(session).data ?? [])
    .slice(0, MANY);
  for (;;) {
    const json = JSON.stringify({ format, savedAt, sessions: kept } satisfies SavedOffice);
    if (json.length <= MAX_SAVED_LENGTH) return json;
    kept = kept.slice(0, Math.floor(kept.length / 2));
  }
}

/** `null` for anything that is not exactly what `serializeOffice` writes. */
export function parseOffice(json: string, now: number, fileNames: boolean): SavedOffice | null {
  if (json.length > MAX_SAVED_LENGTH) return null;
  const correct = (key: string, value: unknown) => {
    if (key === 'file' && !fileNames) return null;
    // If the clock was set back, stored times lie in the future and new events would look too old to count.
    return typeof value === 'number' && value > now ? now : value;
  };
  try {
    return savedOfficeSchema.parse(JSON.parse(json, correct));
  } catch {
    return null;
  }
}
