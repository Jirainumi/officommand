import type { Persona } from '../../core/persona';
import { pick, randomFrom } from '../plan/random';

/** Hair, build and clothes never overlap between the two, so a figure is recognised from far away. */
const FEMALE = {
  hair: ['long', 'bob', 'ponytail', 'bun', 'curls', 'braid'],
  outfit: ['dress', 'skirt', 'blouse', 'cardigan'],
} as const;
const MALE = {
  hair: ['short', 'quiff', 'parted', 'curlyTop', 'buzz', 'bald'],
  outfit: ['shirt', 'tshirt', 'hoodie', 'blazer'],
} as const;

export interface Looks {
  gender: Persona['gender'];
  /** Overall size; 1 is 1.75 m. */
  scale: number;
  skin: string;
  hairColor: string;
  hair: (typeof FEMALE.hair)[number] | (typeof MALE.hair)[number];
  beard: 'none' | 'full' | 'short' | 'moustache';
  outfit: (typeof FEMALE.outfit)[number] | (typeof MALE.outfit)[number];
  top: string;
  /** Shirt under a jacket, belt, hair tie. */
  accent: string;
  bottom: string;
  shoes: string;
  glasses: boolean;
}

const SKINS = ['#ffdcc2', '#f7c8a0', '#e9b087', '#d0946a', '#a96f48', '#7d4f34', '#5b3a28'];
const HAIR = ['#231c1d', '#3b2720', '#5d3a26', '#8a5530', '#b8743c', '#dcb062', '#a8432a'];
const GREY = '#a3a1a3';
const FEMALE_TOPS = ['#e4576b', '#f08a4b', '#f2b544', '#3fae9c', '#a45ec4', '#e77fa9', '#4b83d6', '#f4ecdf'];
const MALE_TOPS = ['#2f6fb5', '#3b8f6b', '#c65a3a', '#5a6b86', '#d99a35', '#7b4f9c', '#2f9aa8', '#e9e4d8'];
const BOTTOMS = ['#2d3a5c', '#3b3f4a', '#6b5a48', '#4a5d7e', '#7d6f5e', '#2f4a4a'];
const SHOES = ['#f1efe9', '#2b2a30', '#7a4a2e', '#c4513f'];

/** The same person always gets the same looks. */
export function looksOf({ gender, seed }: Persona): Looks {
  const random = randomFrom(seed);
  const female = gender === 'female';
  const skinTone = Math.floor(random() * SKINS.length);
  // Fair hair on fair skin only, as it mostly is.
  const shades = skinTone < 3 ? HAIR : HAIR.slice(0, 3);
  const hair = pick(random, female ? FEMALE.hair : MALE.hair);
  const grey = random() < 0.1;
  const beard = pick(random, ['none', 'none', 'full', 'short', 'moustache'] as const);
  const top = pick(random, female ? FEMALE_TOPS : MALE_TOPS);
  const accent = pick(random, (female ? FEMALE_TOPS : MALE_TOPS).filter((color) => color !== top));
  return {
    gender,
    scale: (female ? 0.94 : 1) * (0.97 + random() * 0.06),
    skin: SKINS[skinTone]!,
    hairColor: grey ? GREY : pick(random, shades),
    hair,
    beard: female ? 'none' : hair === 'bald' && beard === 'none' ? 'full' : beard,
    outfit: pick(random, female ? FEMALE.outfit : MALE.outfit),
    top,
    accent,
    bottom: pick(random, BOTTOMS),
    shoes: pick(random, SHOES),
    glasses: random() < 0.22,
  };
}
