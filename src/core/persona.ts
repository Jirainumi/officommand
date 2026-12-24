import type { Language } from './language';
import { NAMES } from './names';
import { z } from './schema';

export const personaSchema = z.object({
  gender: z.enum(['female', 'male']),
  /** 32-bit seed for everything visual: hair, skin, clothes. Unrelated to gender and name. */
  seed: z.number().int().nonnegative(),
  /** Position in the name lists. The same position is used in every language, so uniqueness carries over. */
  name: z.number().int().nonnegative(),
});
export type Persona = z.infer<typeof personaSchema>;

const POOL_SIZE = NAMES.en.female.length;

/** FNV-1a followed by an avalanche step, so that ids differing in one character end up far apart. */
function hash(id: string, salt: number): number {
  let h = 0x811c9dc5 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Gender and look depend on the id alone. The name starts from the id too, then moves on to the next free one
 * when somebody in `present` already has it.
 */
export function createPersona(id: string, present: Iterable<Persona> = []): Persona {
  const gender = hash(id, 1) % 2 === 0 ? 'female' : 'male';
  const taken = new Set<number>();
  for (const other of present) if (other.gender === gender) taken.add(other.name);

  const first = hash(id, 2) % POOL_SIZE;
  let step = 0;
  const slot = () => ((first + step) % POOL_SIZE) + Math.floor(step / POOL_SIZE) * POOL_SIZE;
  while (taken.has(slot())) step++;
  return { gender, seed: hash(id, 3), name: slot() };
}

/** Once every name of a gender is in use, the lists start over with a number: `Emma 2`. */
export function personaName(persona: Persona, language: Language): string {
  const name = NAMES[language][persona.gender][persona.name % POOL_SIZE]!;
  const round = Math.floor(persona.name / POOL_SIZE);
  return round === 0 ? name : `${name} ${round + 1}`;
}
