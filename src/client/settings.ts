import { LANGUAGES, type Language } from '../core/language';
import { z } from '../core/schema';
import { THEMES } from './themes';

const STORAGE_KEY = 'officommand.settings';

export const QUALITIES = ['low', 'medium', 'high'] as const;
export const MOTIONS = ['system', 'full', 'reduced'] as const;

/** A damaged or outdated value falls back on its own, without losing the others. */
const settingsSchema = (language: Language) =>
  z.object({
    theme: z.enum(THEMES).catch('night'),
    language: z.enum(LANGUAGES).catch(language),
    quality: z.enum(QUALITIES).catch('medium'),
    /** `system` follows the operating system's "reduce motion". */
    motion: z.enum(MOTIONS).catch('system'),
    labels: z.boolean().catch(true),
    /** The office turns slowly by itself. */
    turning: z.boolean().catch(false),
  });
export type Settings = z.infer<ReturnType<typeof settingsSchema>>;

/** A function, because merely touching `localStorage` throws where the browser blocks it. */
export type OpenStorage = () => Pick<Storage, 'getItem' | 'setItem'>;

export function loadSettings(storage: OpenStorage, browserLanguage: string): Settings {
  const schema = settingsSchema(browserLanguage.toLowerCase().startsWith('tr') ? 'tr' : 'en');
  try {
    return schema.parse(JSON.parse(storage().getItem(STORAGE_KEY) ?? '{}'));
  } catch {
    return schema.parse({});
  }
}

export function saveSettings(storage: OpenStorage, settings: Settings): void {
  try {
    storage().setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage is full or blocked: the choice still holds until the page closes.
  }
}
