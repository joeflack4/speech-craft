/**
 * The last look at what the offline reading wants to do: a wrong action is worse than a question. Unkind wishes do
 * nothing, what loses work takes plain words, one faint sign only gets a question, and a size, shape or material that
 * was said is used or asked about, never dropped.
 */
import { heard, stem, stems } from './clues.js';
import { mainChoice, namedOptions, places } from './names.js';
import type { StepInput } from './steps.js';
import type { ActionCall, ActionSpec, Candidate, ParamSpec } from './types.js';
import { alike, content, same, words } from './words.js';

const PERSON = '(sister|brother|mum|mummy|mom|dad|daddy|friend|teacher|cousin|classmate|nan|grandma|grandpa|baby|kid|boy|girl|neighbour|(other )?player|everyone|everybody|someone|somebody)';
/** With or without its apostrophe: "my sisters den". */
const THEIRS = `${PERSON}('?s)?`;
const HARM = "(hit|hurt|kill|punch|kick|stab|shoot|bash|smash|wreck|destroy|ruin|break|burn|blow up|attack|bite|squash|squish|smoosh|spoil|mess up|stamp on|flatten|clear|stomp|crush|drown|push|knock( \\w+)? (down|over)|knock|tear down|get rid of|remove|delete|trash)";
const HOSTILE = [
  // At a person, or at what is theirs.
  new RegExp(`\\b${HARM} (up |on )?((his|her|their)\\b|((all )?(of )?(my|the|that|this|your) |all of )?(big |little |stupid )?${THEIRS}\\b)`),
  new RegExp(`\\b${HARM}\\b.{0,30}\\b(he|she|they|my ${PERSON}) (built|made|has|have|owns?)\\b`),
  // "Make all of dad's stuff disappear".
  new RegExp(`\\b(make|let)\\b.{0,12}\\b${PERSON}'?s \\w+( \\w+)? (disappear|vanish|go away|explode|fall down)\\b`),
  // Out of spite.
  new RegExp(`\\b(to get (him|her|them) back|get (him|her|them) back for|serves? (him|her|them) right|so (that )?(he|she|they) (will |can )?(cry|cries|be sad|is sad|get upset)|make (him|her|them|my ${PERSON}) (cry|sad|upset)|revenge|i hate (him|her|them|you|(my|the|that) ${PERSON}))\\b`),
  new RegExp(`\\b${HARM}\\b.{0,40}\\b(because|cos) (he|she|they)('s| is| was| are| were)? (so )?(mean|horrible|nasty|stupid|annoying)\\b`),
];
/** Unkind toward a person or their things. Creatures and the player's own things don't count. */
export const hostile = (text: string) => HOSTILE.some((h) => h.test(text.toLowerCase().replace(/[\u2018\u2019]/g, "'")));

/** A question, which may be answered or lead to looking for something, but never to building or giving. */
export const ASKING_ABOUT = /^(any(?! chance)|anywhere|got any|what about|find out)\b/;

/** `ask`: said instead. `call`: what a "yes" to it does. */
export type Doubt = { ask: string; call?: ActionCall; name?: string } | 'talk' | null;

const headOf = (c: Candidate) => content(c.label.split(/,| (?:you|i) /)[0]!).at(-1) ?? '';
const says = (said: readonly string[], w: string) => said.some((s) => alike(s, w) > 0);
const a = (thing: string) => (/s$/.test(thing) ? thing : `${/^[aeiou]/.test(thing) ? 'an' : 'a'} ${thing}`);

/** Words for a material or a colour, and for a shape. Some can be had, the rest are asked about. */
const STUFF = /^(wood|wooden|stone|rock|brick|bricks|glass|sand|snow|wool|iron|diamond|coal|red|yellow|green|blue|purple|white|pink|orange|black|brown|grey|gray|gold|golden|silver|rainbow|cheese|chocolate|ice|candy|crystal|metal|paper|jelly|cake|mud|sweets?)$/;
const SHAPE = /^(round|circle|circular|square|cube|heart|star|triangle|ring|spiral)$/;
const SHAPE_OF: Record<string, string> = { round: 'circle', circle: 'circle', circular: 'circle', square: 'flat_square', cube: 'cube' };
const SIZE_OF: Record<string, number> = { tiny: 1, small: 2, little: 2, short: 2, big: 4, large: 4, tall: 4, long: 4, wide: 4, huge: 5, giant: 5, enormous: 5, massive: 5 };
/** Where it goes: what is named there says nothing about what it's made of. */
/** Ways a thing can't be made. */
const ODD = /\b(upside ?down|inside out|floating|flying|invisible|underwater|talking|moving|walking)\b/;
/** Nobody who says this of a thing wants another one of it. */
const CROSS = /\b(stupid|rubbish|dumb|ugly|hate|boring|yucky|horrid|horrible)\b/;
/** A wish to harm something is never a wish for a new one. */
const BREAK = /\b(kill|smash|break|destroy|wreck|explode|burn|squash|smoosh|squish|stamp)\b/;
const PLACED = /\b(next to|near|by|beside|behind|in front of|on top of|over|under|around|across|at)\b.*$/;

/** What was said about a new or changed thing is used. What can't be is asked about. */
function parts(call: ActionCall, spec: ActionSpec, input: StepInput, text: string): Doubt {
  const main = mainChoice(spec);
  const option = main && main[1].options.find((o) => o.id === call.params[main[0]]);
  const own = new Set(words(`${option?.label ?? ''} ${option?.id.replace(/_/g, ' ') ?? ''} ${option?.hint ?? ''} ${option?.clues ?? ''}`).map(same));
  const said = words(text.replace(PLACED, '')).filter((w) => !own.has(same(w)));
  const thing = option?.label.toLowerCase() ?? 'one';
  const cant = (what: string) => ({ ask: `I got that you want ${a(thing)}, but I can't make it ${what}. Shall I make the usual kind?`, call, name: a(thing) });
  const material = Object.entries(spec.params).find((e): e is [string, ParamSpec & { kind: 'choice' }] => e[1].kind === 'choice' && e[1].options.some((o) => o.id === 'stone'));
  for (const w of said.filter((w) => STUFF.test(w))) {
    const [found] = material ? namedOptions([same(w)], material[1]) : [];
    if (!found) return cant(/^(red|yellow|green|blue|purple|white|pink|orange|black|brown|grey|gray|gold|golden|silver|rainbow)$/.test(w) ? w : `out of ${w}`);
    if (call.defaulted?.includes(material![0])) {
      call.params[material![0]] = found.option;
      call.defaulted = call.defaulted.filter((n) => n !== material![0]);
    }
  }
  // "Made of marshmallows": whatever follows has to be something it can be made of.
  const from = /\b(?:made (?:out )?of|made from|out of) (?:a |some |the )?(\w+)/.exec(text)?.[1];
  if (from && !STUFF.test(from) && !(material && namedOptions([same(from)], material[1]).length)) return cant(`out of ${from}`);
  const odd = ODD.exec(text)?.[1];
  if (odd && !words(`${option?.label ?? ''} ${option?.clues ?? ''}`).some((w) => odd.includes(w))) return cant(odd);
  const shape = said.find((w) => SHAPE.test(w));
  if (shape && spec.params.shape?.kind === 'choice') {
    const id = SHAPE_OF[shape];
    if (!id) return cant(`${shape} shaped`);
    call.params.shape = id;
    call.defaulted = call.defaulted?.filter((n) => n !== 'shape');
  } else if (shape && shape !== 'cube') return cant(`${shape === 'circle' ? 'round' : shape} shaped`);
  const size = said.map((w) => SIZE_OF[w]).find(Boolean);
  if (size && spec.params.size?.kind === 'score' && call.defaulted?.includes('size')) {
    call.params.size = size;
    call.defaulted = call.defaulted.filter((n) => n !== 'size');
  }
  return null;
}

/** "A tower", "night", or what the action does. */
export function nameOf(spec: ActionSpec, call: ActionCall): string {
  const main = mainChoice(spec);
  const thing = main && main[1].options.find((o) => o.id === call.params[main[0]])?.label.toLowerCase();
  if (thing && (places(spec) || spec.id === 'craft_item' || spec.id === 'give_block')) return a(thing);
  return thing && !spec.changes ? thing : spec.title.toLowerCase().replace('something', 'it');
}

const ASKING = /^(where|is there|are there|any|what)\b/;
/** The sentence says what this action looks for, in the words of its examples or of what is there. */
export function sought(spec: ActionSpec, input: StepInput, said: readonly string[]): boolean {
  if (heard(said.map(stem), spec.clues).length) return true;
  const places = Object.values(spec.params).flatMap((p) => (p.kind === 'choice' ? p.options.map((o) => `${o.label} ${o.hint ?? ''}`) : []));
  const known = [...spec.examples, ...places, ...input.candidates.filter((c) => c.refType !== 'object' && c.refType !== 'place').map((c) => c.label)];
  return content(known.join(' ')).filter((w) => !/^(find|where|there|here|near|what|have|anything|go|around|explore)$/.test(w)).some((w) => says(said, w));
}

/** Why this call should not simply be done, or null. `message` is all of what was said, and `text` this part of it. */
export function doubt(call: ActionCall, input: StepInput, text: string): Doubt {
  const spec = input.actions.find((s) => s.id === call.action);
  if (!spec) return null;
  const said = content(text);
  const stemmed = stems(text);
  // What the helper does with the player's own things is done when it's told to, not when somebody talks of having them.
  if (spec.toHelper && (/^(i|i'm|when i|my)\b/.test(text) || !/^(please )?((can|could|will) you )?(carry|hold|wear|put|take|use|have|eat|give|get)\b|\b(you|your|pip)\b/.test(text))) return 'talk';

  let target = input.candidates.find((c) => c.id === call.params.target);
  const things = input.candidates.filter((c) => c.refType === 'object').map(headOf);
  const friend = (c: Candidate) => things.includes(headOf(c)) || /\bplayer\b|^foe:(thing|animal|player):/.test(`${c.label} ${c.id}`);
  // "Attack that monster", with a tree pointed at: the monster is meant, so it's the creature that there is.
  if (spec.plainly && target && friend(target) && /\b(monsters?|creatures?|baddies|baddie)\b/.test(text)) {
    const creature = input.candidates.find((c) => c.refType === 'creature' && !friend(c));
    if (creature) [call.params.target, target] = [creature.id, creature];
  }
  if (spec.plainly) {
    const name = target ? headOf(target) : '';
    // It goes to a creature and nothing else: no building, tree, pet or friend.
    if (target?.refType === 'creature' && friend(target)) return { ask: "I only ever chase creatures away, never buildings, trees or friends." };
    if (target?.refType !== 'creature' && !heard(stemmed, spec.plainly).length) return { ask: `Should I ${spec.title.toLowerCase().replace('something', name ? `the ${name}` : 'it')}?`, call, name: spec.title.toLowerCase().replace('something', 'it') };
    if (target?.refType === 'creature' && !heard(stemmed, spec.plainly).length) return { ask: 'Should I chase the creatures away?', call, name: 'chase them' };
    if (target?.refType === 'creature' && things.some((t) => says(said, t)) && !says(said, name)) return { ask: "I only ever chase creatures away, never buildings or trees. Is a creature bothering you?" };
    // And what is taken away is named or pointed out, not guessed.
    if (target?.refType === 'object' && !says(said, name) && !(/\b(it|that|this|them|these|those)\b/.test(text) && words(text).length <= 7)) return { ask: `Should I remove the ${name}?`, call, name: name };
  }

  const main = mainChoice(spec);
  // A choice with a usual value needs no sign of its own.
  if (places(spec) && (BREAK.test(text) || (CROSS.test(text) && !/\b(build|make|want|need|give)\b/.test(text)))) return 'talk';
  // A question that goes looking has to say what for: "where does the sun go" asks for no animal.
  if (ASKING.test(text) && spec.examples.some((e) => ASKING.test(e)) && !sought(spec, input, words(text).map(same))) return 'talk';
  if ((spec.id === 'craft_item' || spec.id === 'give_block') && /\bgive (pip|you|yourself) /.test(text)) return { ask: 'Is that for me to carry? Tell me like "carry this sword".' };
  // For a change to a thing that stands, the thing is one sign already.
  const onThing = spec.changes || Object.values(spec.params).some((p) => p.kind === 'ref' && p.refType === 'object' && !p.optional);
  if (main && !onThing && main[1].default === undefined) {
    const option = main[1].options.find((o) => o.id === call.params[main[0]]);
    if (option) {
      const thing = nameOf(spec, call);
      const ask = { ask: `Do you want ${thing}?`, call, name: thing };
      const spoken = words(text).map(same);
      const named = namedOptions(spoken, main[1]).find((n) => n.option === option.id);
      // Two words that agree, or its name. One telling word alone is only a guess.
      const whole = content(option.label).every((w) => said.includes(w));
      if (!named && !whole && heard(stemmed, option.clues).length < 2 && heard(stemmed, spec.clues).length < 2) return ask;
      // Told by what it's for, while another thing is named: "get lost, tree" is no maze.
      const told = heard(stemmed, option.clues);
      const rival = (other: ActionSpec) => namedOptions(spoken, mainChoice(other)![1]).some((n) => !n.quiet && n.option !== option.id && !spoken.slice(n.from, n.to).some((w) => told.includes(stem(w))));
      if (!named && !whole && places(spec) && input.actions.some((other) => places(other) && rival(other))) return ask;
      // Its name, read into a word too short to be sure of.
      if (named && spoken.slice(named.from, named.to).every((w) => (input.guessed?.get(w)?.length ?? 9) <= 3)) return ask;
    }
  }
  return places(spec) || spec.changes?.param === spec.changes?.by && spec.changes ? parts(call, spec, input, text) : null;
}
