/**
 * The cat people of the villager test room (docs/villager-room.md): an invented folk with a cat's ears and tail. Nobody
 * old yet. Each is made in five styles, to choose between; the voices are those of the cast.
 */
import type { CastAccent, CastAge, CastGender } from './villager-cast';

export type CatId = 'cat-girl' | 'cat-woman' | 'cat-boy' | 'cat-man';
/**
 * From the flattest to the most lifelike. `paper`: real 2D drawings, cut out, that turn to you. `ink`: inked lines and flat
 * colours on a solid figure. `paint`: soft watercolour with thin lines. `semi`: a real person's proportions and materials
 * with a drawn one's face. `life`: as if such people lived.
 */
export const CAT_STYLES = ['paper', 'ink', 'paint', 'semi', 'life'] as const;
export type CatStyle = (typeof CAT_STYLES)[number];

export interface CatMember {
  id: CatId;
  age: CastAge;
  gender: CastGender;
  /** In blocks, to the top of the head without the ears. */
  height: number;
  /** Who they are and which voice speaks for them, by accent. */
  as: Record<CastAccent, { name: string; role: string; voice: string }>;
}

export const CATS: readonly CatMember[] = [
  { id: 'cat-girl', age: 'child', gender: 'female', height: 1.3,
    as: { american: { name: 'Pella', role: 'finds things and climbs things, talks fast', voice: '102' }, british: { name: 'Minna', role: 'keeps a list of every bird, polite and cheerful', voice: '104' } } },
  { id: 'cat-woman', age: 'adult', gender: 'female', height: 1.7,
    as: { american: { name: 'Sorrel', role: 'the village scout, calm, warm and quick', voice: '311' }, british: { name: 'Isolde', role: 'leads the night watch, brisk and kind', voice: '312' } } },
  { id: 'cat-boy', age: 'child', gender: 'male', height: 1.33,
    as: { american: { name: 'Tuck', role: 'is going to be a fisherman, bold and noisy', voice: '502' }, british: { name: 'Jory', role: 'up on every roof, cheeky', voice: '504' } } },
  { id: 'cat-man', age: 'adult', gender: 'male', height: 1.82,
    as: { american: { name: 'Corin', role: 'makes saddles and boats, steady and friendly', voice: '689' }, british: { name: 'Bram', role: 'the ferryman, hearty and relaxed', voice: '690' } } },
];
export const catMember = (id: string): CatMember | undefined => CATS.find((c) => c.id === id);
