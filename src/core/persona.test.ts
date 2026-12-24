import { describe, expect, it } from 'vitest';
import { LANGUAGES } from './language';
import { NAMES } from './names';
import { createPersona, personaName, type Persona } from './persona';

const ids = (count: number) => Array.from({ length: count }, (_, i) => `session-${i}`);

function crowd(count: number): Persona[] {
  const present: Persona[] = [];
  for (const id of ids(count)) present.push(createPersona(id, present));
  return present;
}

describe('name lists', () => {
  it('have the same length in every language and gender', () => {
    const lengths = LANGUAGES.flatMap((l) => [NAMES[l].female.length, NAMES[l].male.length]);
    expect(new Set(lengths)).toEqual(new Set([40]));
  });

  it('never use one name twice within a language, across genders too', () => {
    for (const language of LANGUAGES) {
      const all = [...NAMES[language].female, ...NAMES[language].male];
      expect(new Set(all).size).toBe(all.length);
    }
  });
});

describe('createPersona', () => {
  it('gives the same id the same persona every time', () => {
    expect(createPersona('a4d2c8f1')).toEqual(createPersona('a4d2c8f1'));
  });

  it('keeps gender and look when the name is taken', () => {
    const alone = createPersona('a4d2c8f1');
    const crowded = createPersona('a4d2c8f1', [alone]);
    expect(crowded).toMatchObject({ gender: alone.gender, seed: alone.seed });
    expect(crowded.name).not.toBe(alone.name);
  });

  it('takes the name from the list of its own gender in both languages', () => {
    for (const persona of crowd(60)) {
      for (const language of LANGUAGES) {
        const [first] = personaName(persona, language).split(' ');
        expect(NAMES[language][persona.gender]).toContain(first);
      }
    }
  });

  it('gives everybody a different name in both languages, even beyond the size of the lists', () => {
    const present = crowd(200);
    for (const language of LANGUAGES) {
      expect(new Set(present.map((p) => personaName(p, language))).size).toBe(200);
    }
  });

  it('spreads genders and looks', () => {
    const present = ids(400).map((id) => createPersona(id));
    const women = present.filter((p) => p.gender === 'female').length;
    expect(women).toBeGreaterThan(150);
    expect(women).toBeLessThan(250);
    expect(new Set(present.map((p) => p.seed)).size).toBe(400);
  });
});
