/** Pip's answer to "is there anything to find here?", from what the world itself says is there. */
import { FIND, PLACE_GEN, compassWay, placesNear, roughly, type Place, type Vec3 } from '@speech-craft/shared';
import type { Game, GamePlayer } from '../game';

const WORDS: Record<Place['kind'], string> = { village: 'a village', ruins: 'any ruins', camp: 'a camp', mine: 'a mine', room: 'a hidden room' };

const THING = '(villages?|ruins?|camps?|mines?|hidden rooms?|secret rooms?|treasure|anything(?: (?:to|i can|we can) (?:find|explore|see|do))?)';
const HERE = '(?: (?:around|near|nearby|close|close by|about)(?: here| me| us)?| here)?';
/** Whole messages that only ask after places, however they are worded. */
const QUESTIONS = [
  `where(?:s| is| are)? (?:the |a |an |some )?(?:nearest |closest )?${THING}${HERE}`,
  `(?:is|are) there (?:a |an |any |some )?${THING}${HERE}`,
  `(?:find|show)(?: me)? (?:a |an |the |the nearest |some )?${THING}${HERE}`,
  `(?:what (?:can|is there to) (?:(?:i|we) )?(?:find|explore)|(?:is there )?anything to (?:find|explore|see)|where can (?:i|we) explore)${HERE}`,
].map((q) => new RegExp(`^(?:(?:hey |hi )?pip )?${q}(?: pip| please)?$`));

/**
 * What such a message asks after, or null. These are answered from the world itself, with no model, so that they work
 * offline too: the offline rules take any question for chat.
 */
export function placeQuestion(text: string): 'anything' | Place['kind'] | null {
  const said = text.toLowerCase().replace(/[^a-z ]+/g, '').replace(/\s+/g, ' ').trim();
  if (!QUESTIONS.some((q) => q.test(said))) return null;
  const found = (['village', 'ruin', 'camp', 'mine'] as const).find((w) => new RegExp(`\\b${w}s?\\b`).test(said));
  return found === 'ruin' ? 'ruins' : found ?? (/\b(treasure|rooms?)\b/.test(said) ? 'room' : 'anything');
}

function where(place: Place, [x, , z]: Vec3): string {
  const [dx, dz] = [place.x + 0.5 - x, place.z + 0.5 - z];
  const far = roughly(Math.hypot(dx, dz));
  const name = place.kind === 'village' ? `a village called ${place.name}` : place.name;
  return far === 'right here' ? `${name} right here` : `${name} to the ${compassWay(dx, dz)}, ${far} away`;
}

export function findPlace(game: Game, player: GamePlayer, wanted: string): { ok: boolean; message: string; position?: Vec3 } {
  const { seed, gen } = game.state;
  const [x, y, z] = player.pos;
  if (gen < PLACE_GEN) return { ok: true, message: 'This is an older land, with nothing hidden in it. A new world has places to find' };
  const near = placesNear(seed, gen, x, z, FIND.reach).filter((p) => wanted === 'anything' || p.kind === wanted);
  const [first] = near;
  if (!first) return { ok: true, message: `I can't find ${Object.hasOwn(WORDS, wanted) ? WORDS[wanted as Place['kind']] : 'anything'} anywhere near. Let's walk further and ask again` };
  // And one of another sort, so that there is a choice.
  const next = wanted === 'anything' ? near.find((p) => p.kind !== first.kind) : undefined;
  const far = Math.hypot(first.x - x, first.z - z) || 1;
  return {
    ok: true,
    message: `Yes! There is ${where(first, player.pos)}${next ? `. There is also ${where(next, player.pos)}` : ''}`,
    // A few steps that way, for Pip to point from.
    position: [x + ((first.x - x) / far) * 6, y + 1, z + ((first.z - z) / far) * 6],
  };
}
