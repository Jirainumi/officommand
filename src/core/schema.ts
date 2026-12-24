import { z } from 'zod';

// Zod compiles validators with `new Function` by default, which our content security policy forbids.
z.config({ jitless: true });

export { z };

/** Session and agent ids as Claude Code hands them out. Never contains `/`, which joins the two in agent keys. */
export const idSchema = z.string().regex(/^[\w@.:-]{1,128}$/);

export const text = (max: number) => z.string().trim().min(1).max(max);

export const timestamp = z.number().int().nonnegative();
