/**
 * The cast of the villager test room (docs/villager-room.md): six people by age and gender, each in two styles of
 * drawing and with one voice for each accent. Only the test room uses them for now; the villages have their own folk.
 */
import { STARTER, writeLook, type Look } from '../person';

export type CastAge = 'child' | 'adult' | 'elder';
export type CastGender = 'female' | 'male';
export type CastId = `${'girl' | 'woman' | 'old-woman' | 'boy' | 'man' | 'old-man'}`;
/** `chibi` is the game's own style; `real` has the proportions, skin and hair of a real person. */
export const CAST_STYLES = ['chibi', 'real'] as const;
export type CastStyle = (typeof CAST_STYLES)[number];
export const CAST_ACCENTS = ['american', 'british'] as const;
export type CastAccent = (typeof CAST_ACCENTS)[number];

export interface CastMember {
  id: CastId;
  age: CastAge;
  gender: CastGender;
  /** In blocks, in the `real` style. */
  height: number;
  look: string;
  /** Who they are and which voice speaks for them, by accent. The voice is the name of its files. */
  as: Record<CastAccent, { name: string; role: string; voice: string }>;
}

const look = (parts: Partial<Look>): string => writeLook({ ...STARTER, ...parts });

export const CAST: readonly CastMember[] = [
  { id: 'girl', age: 'child', gender: 'female', height: 1.28, look: look({ skin: 2, hair: 6, hairColour: 4, eyeColour: 3, cheeks: 2, outfit: 7, colour: 10, second: 0, shoes: 12, extra: 1 }),
    as: { american: { name: 'Wren', role: 'bright and bouncy, talks fast', voice: '102' }, british: { name: 'Linnet', role: 'from London, polite and cheerful', voice: '104' } } },
  { id: 'woman', age: 'adult', gender: 'female', height: 1.68, look: look({ skin: 7, hair: 9, hairColour: 0, eyeColour: 1, outfit: 3, colour: 2, second: 0, shoes: 12, ears: 2, extra: 1, hat: 7 }),
    as: { american: { name: 'Juniper', role: 'the village baker, warm and friendly', voice: '311' }, british: { name: 'Tamsin', role: 'a busy innkeeper, brisk and kind', voice: '312' } } },
  { id: 'old-woman', age: 'elder', gender: 'female', height: 1.6, look: look({ skin: 1, hair: 7, hairColour: 7, eyeColour: 4, eyes: 4, outfit: 4, colour: 6, second: 0, shoes: 13, glasses: 1, extra: 3 }),
    as: { american: { name: 'Bryony', role: 'a grandmother, warm and slow', voice: '308' }, british: { name: 'Orla', role: 'very old, creaky and mischievous', voice: '310' } } },
  { id: 'boy', age: 'child', gender: 'male', height: 1.3, look: look({ skin: 5, hair: 1, hairColour: 1, eyeColour: 0, mouth: 1, outfit: 6, colour: 9, second: 7, shoes: 12, neck: 2, extra: 2 }),
    as: { american: { name: 'Perrin', role: 'bold and noisy', voice: '502' }, british: { name: 'Ferris', role: 'from London, cheeky', voice: '504' } } },
  { id: 'man', age: 'adult', gender: 'male', height: 1.8, look: look({ skin: 8, hair: 12, hairColour: 0, eyeColour: 1, cheeks: 3, outfit: 1, colour: 0, second: 13, shoes: 12, extra: 2, body: 1 }),
    as: { american: { name: 'Alder', role: 'the blacksmith, steady and friendly', voice: '689' }, british: { name: 'Rowan', role: 'a cheerful farmer, hearty and relaxed', voice: '690' } } },
  { id: 'old-man', age: 'elder', gender: 'male', height: 1.7, look: look({ skin: 3, hair: 13, hairColour: 8, eyeColour: 5, eyes: 4, outfit: 8, colour: 11, second: 0, shoes: 12, neck: 1, extra: 1 }),
    as: { american: { name: 'Hollis', role: 'dry, slow and amused', voice: '685' }, british: { name: 'Merrin', role: 'very old, frail and kind', voice: '688' } } },
];
export const castMember = (id: string): CastMember | undefined => CAST.find((c) => c.id === id);
