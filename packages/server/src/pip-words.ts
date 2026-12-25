/** What a sentence says about giving Pip things or asking for them back, read with no model. */

const MATERIALS: [RegExp, string][] = [[/\bwood(en)?\b/, 'wooden'], [/\bstone\b/, 'stone'], [/\biron\b/, 'iron'], [/\bdiamond\b/, 'diamond'], [/\bbreeze ?stone\b/, 'breezestone'], [/\blantern ?stone\b/, 'lanternstone'], [/\bcloth\b/, 'cloth']];
const THINGS: [RegExp, string][] = [
  [/\bsword\b/, 'sword'], [/\bpick(axe)?\b/, 'pickaxe'], [/\baxe\b/, 'axe'], [/\bshovel\b/, 'shovel'], [/\bhoe\b/, 'hoe'], [/\bshears\b/, 'shears'], [/\btool\b/, 'tool'],
  [/\barmou?r\b/, 'armor'], [/\b(helmet|cap)\b/, 'helmet'], [/\b(breastplate|chestplate|jacket)\b/, 'chest'], [/\b(leg ?guards|leggings|trousers)\b/, 'legs'], [/\bboots\b/, 'boots'],
  [/\b(everything|all (of )?(your|my|the|those) things|your things|my things|your stuff|my stuff)\b/, 'all'],
];
const EAT = /\b(feed (you|pip)|have (a|an|some|something to) (snack|apple|berries|berry|food|eat)|eat (this|that|a|an|some|something)|snack time)\b/;
const BACK = /\b(give (me )?.*\bback\b|give me (my|your)\b|(can|may) i (have|get) .*\bback\b|i want .*\bback\b|hand (it|that|them|those) (back|over)|take (off|.* off))/;
const TAKE = /\b(take|hold|carry|use|put on|wear|keep|have|borrow|here('s| is| are)|for you)\b/;

export interface GearWords { do: 'take' | 'back' | 'eat'; thing: string; material: string }

/** Null unless it is about something Pip carries, wears or eats. */
export function gearWords(text: string): GearWords | null {
  const t = text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(hey |ok |okay )?pip /, '');
  // Questions, and messages that ask for something else too, are for the helper to work out.
  if (/^(what|how|why|where|which|can i (use|make|craft))\b|\b(craft|make|build|attack|fight|house|tower|tree|statue)\b/.test(t)) return null;
  const material = MATERIALS.find(([re]) => re.test(t))?.[1] ?? 'any';
  const found = THINGS.find(([re]) => re.test(t))?.[1];
  if (EAT.test(t)) return { do: 'eat', thing: 'this', material: 'any' };
  if (BACK.test(t) && (found || /\b(your|my)\b.*\bback\b/.test(t))) return { do: 'back', thing: found ?? 'all', material };
  // "Take me to the tower" and "take it down" are about other things.
  if (TAKE.test(t) && found) return { do: 'take', thing: found, material };
  return null;
}
