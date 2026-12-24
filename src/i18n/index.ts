import type { Language } from '../core/language';

type Placeholders<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never;

type Values<Text extends string> = [Placeholders<Text>] extends [never]
  ? []
  : [values: Record<Placeholders<Text>, string | number>];

export interface Dictionary<English extends Record<string, string>> {
  en: English;
  tr: Record<keyof English, string>;
}

export type Translate<English extends Record<string, string>> = <Key extends keyof English>(
  key: Key,
  ...values: Values<English[Key]>
) => string;

/**
 * One dictionary per area, in a file called `texts.ts`: a test finds every such file and checks that both
 * languages are complete. Placeholders are written as `{name}`.
 */
export const defineTexts = <const English extends Record<string, string>>(
  dictionary: Dictionary<English>,
): Dictionary<English> => dictionary;

export function translator<English extends Record<string, string>>(
  dictionary: Dictionary<English>,
  language: Language,
): Translate<English> {
  const texts: Record<keyof English, string> = dictionary[language];
  return (key, ...[values]) =>
    texts[key].replace(/\{(\w+)\}/g, (_, name: string) =>
      String((values as Record<string, string | number>)[name]),
    );
}
