/**
 * Keyword-rules stand-in for the real agent library. It implements the same `Agent` interface, so swapping it out
 * only touches ./index.ts. Deliberately simple.
 */
import {
  CATALOGUE, namedPieces, type ActionCall, type Agent, type AgentPersona, type AgentProgress, type Candidate, type Emote, type TurnInput, type TurnResult,
} from '@speech-craft/shared';
import { placeQuestion } from '../features/find';
import { gearWords } from '../pip-words';

const STRUCTURE_WORDS: [RegExp, string][] = [
  [/\b(pirates?|ship|boat)\b/, 'pirate_ship'], [/\b(rocket|space ?ship)\b/, 'rocket'], [/\b(treasure|cave)\b/, 'treasure_cave'],
  [/\b(playground|slide|swings?|seesaw)\b/, 'playground'], [/\bwind ?mill\b/, 'windmill'], [/\b(market|stall|shop|store)\b/, 'market_stall'],
  [/\b(dinosaur|dino)\b/, 'dinosaur'], [/\bdragon\b/, 'dragon'], [/\b(maze|labyrinth)\b/, 'maze'], [/\bsnow ?man\b/, 'snowman'],
  [/\btree ?house\b/, 'treehouse'], [/\blight ?house\b/, 'lighthouse'], [/\b(house|home|hut)\b/, 'house'], [/\bcabin\b/, 'cabin'],
  [/\btower\b/, 'tower'], [/\b(castle|wall)\b/, 'castle_wall'], [/\bbridge\b/, 'bridge'], [/\bfountain\b/, 'fountain'],
  [/\bwell\b/, 'well'], [/\b(statue|robot)\b/, 'statue'], [/\b(stair(case|s)?|steps)\b/, 'staircase'], [/\bpyramid\b/, 'pyramid'],
  [/\bigloo\b/, 'igloo'], [/\b(path|road|walkway)\b/, 'path'], [/\b(fence|pen|corral)\b/, 'fence_pen'], [/\bgarden\b/, 'garden'],
  [/\b(campfire|camp fire|bonfire)\b/, 'campfire'],
];
/** Whole places. "A castle wall" or "a village well" is one thing, not the place. */
const PLAN_WORDS: [RegExp, string][] = [
  [/\b(tree ?house (camp|village)|camp ?site|camp(?! ?fire))\b/, 'camp'], [/\b(castle|palace)\b(?! (wall|tower|gate)s?\b)/, 'castle'],
  [/\b(village|town)\b(?! (house|well|tower)s?\b)/, 'village'], [/\bfarm\b(?! house)/, 'farm'], [/\b(harbou?r|docks)\b/, 'harbour'], [/\b(fortress|fort)\b/, 'fortress'],
];
const FEATURE_WORDS: [RegExp, string][] = [
  [/\bwater ?fall\b/, 'waterfall'], [/\b(pond|pool|lake)\b/, 'pond'], [/\b(river|stream)\b/, 'river_segment'],
  [/\b(hill|mountain|mound)\b/, 'hill'], [/\b(pit|hole)\b/, 'pit'], [/\b(big|giant|huge) tree\b/, 'big_tree'],
  [/\bforest\b|\b(some|bunch of|lots of) trees\b|\bwoods\b/, 'forest_patch'], [/\btree\b/, 'tree'], [/\bflowers?\b/, 'flowers'],
  [/\b(lamp ?post|street ?light|lamp|lantern)\b/, 'lamp_post'], [/\brainbow\b/, 'rainbow'],
];
const MATERIAL_WORDS: [RegExp, string][] = [
  [/\b(wood|wooden|planks?)\b/, 'wood'], [/\b(stone|cobble(stone)?|rock)\b/, 'stone'], [/\bbricks?\b/, 'brick'], [/\bglass\b/, 'glass'],
  [/\bsand\b/, 'sand'], [/\b(snow|snowy|ice)\b/, 'snow'], [/\bred\b/, 'wool_red'], [/\byellow\b/, 'wool_yellow'], [/\bgreen\b/, 'wool_green'],
  [/\bblue\b/, 'wool_blue'], [/\bpurple\b/, 'wool_purple'], [/\bwhite\b/, 'wool_white'],
];
const BLOCK_WORDS: [RegExp, string][] = [
  [/\btorch(es)?\b/, 'torch'],
  [/\bgrass\b/, 'grass'], [/\bdirt\b/, 'dirt'], [/\bcobble/, 'cobble'], [/\bstone\b/, 'stone'], [/\bsand\b/, 'sand'], [/\b(log|wood)\b/, 'log'],
  [/\bplanks?\b/, 'planks'], [/\bleaves\b/, 'leaves'], [/\bglass\b/, 'glass'], [/\bwater\b/, 'water'], [/\bbricks?\b/, 'brick'], [/\bsnow\b/, 'snow'],
  [/\bjungle (wood|log)\b/, 'jungle_log'], [/\bamber (wood|log)\b/, 'amber_log'],
  [/\b(lamp|light|glow)\b/, 'lamp'], [/\bred\b/, 'wool_red'], [/\byellow\b/, 'wool_yellow'], [/\bgreen\b/, 'wool_green'], [/\bblue\b/, 'wool_blue'],
  [/\bpurple\b/, 'wool_purple'], [/\b(white|wool)\b/, 'wool_white'], [/\bflowers?\b/, 'flower'],
];

/** A very small stand-in for real moderation. */
const BLOCKED = /\b(fuck\w*|shit\w*|bitch\w*|asshole|porn\w*|sex\w*|suicide|kill (yourself|myself)|drugs?)\b/;

const match = (table: [RegExp, string][], text: string) => table.find(([re]) => re.test(text))?.[1];
const pretty = (id: string) => id.replace('wool_', '').replace(/_/g, ' ');

function sizeFrom(t: string): number {
  if (/\b(huge|giant|enormous|massive|gigantic)\b/.test(t)) return 5;
  if (/\b(big|large|tall|long)\b/.test(t)) return 4;
  if (/\b(tiny|very small)\b/.test(t)) return 1;
  if (/\b(small|little|short)\b/.test(t)) return 2;
  return 3;
}

interface Picked { id: string; label: string }

export class StubAgent implements Agent {
  constructor(private persona: AgentPersona) {}

  async handle(input: TurnInput, onProgress?: (e: AgentProgress) => void): Promise<TurnResult> {
    onProgress?.({ stage: 'thinking', detail: 'matching keywords' });
    const t = input.text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const { candidates } = input.context;
    const done = (reply: string, calls: ActionCall[] = [], emote: Emote = 'happy', focus?: string, rule = 'chat'): TurnResult => ({
      calls, reply, emote, focus, trace: [{ agent: 'stub', rule, text: t, calls }],
    });
    const act = (action: string, params: ActionCall['params'], reply: string, focus?: string, emote: Emote = 'excited') =>
      done(reply, [{ action, params }], emote, focus, action);

    if (BLOCKED.test(t)) {
      return { ...done("Let's keep it friendly! I can build things, move trees, or change the time of day.", [], 'sorry', undefined, 'guard'), blocked: { reason: 'inappropriate' } };
    }
    if (/\bstop (fighting|attacking)\b|\bleave (it|them|him|her) alone\b/.test(t)) return act('stop_fighting', {}, 'Okay, no more fighting.', undefined, 'neutral');
    const mine = gearWords(input.text);
    if (mine) return act('pip_gear', { ...mine }, 'Okay!', undefined, 'happy');
    const place = placeQuestion(input.text);
    if (place) return act('find_place', { place }, 'Let me look.', undefined, 'happy');
    const pets = candidates.filter((c) => c.refType === 'animal');
    const lost = /\b(where(?: is|'s| are)|find|bring|fetch)\b/.exec(t)?.[1];
    if (lost && pets.length) {
      const one = pets.find((c) => c.label.toLowerCase().split(',')[0].split(' ').some((w) => !['a', 'the', 'your', 'pet'].includes(w) && t.includes(w)));
      const action = lost === 'bring' || lost === 'fetch' ? 'bring_animal' : 'find_animal';
      return act(action, { animal: one?.id ?? null }, action === 'bring_animal' ? 'Coming up!' : 'Let me look.', one?.id);
    }
    if (/\b(attack|fight|protect me|off me|hit)\b/.test(t)) {
      const foes = candidates.filter((c) => c.refType === 'creature');
      const foe = foes.find((c) => t.includes(c.label.replace(/^(a|an|the) /, '').split(',')[0].toLowerCase()))
        ?? (/\b(it|that|this)\b/.test(t) ? foes.find((c) => c.focused) : undefined);
      return act('attack', { target: foe?.id ?? null }, 'On it!');
    }
    const wish = /\b(?:craft|make me|make) (?:(\d+) )?(?:(?:a|an|some|more) )?([a-z ]+?)(?: please)?$/.exec(t);
    const item = wish && this.pickItem(wish[2]);
    if (item) return act('craft_item', { item, count: Number(wish[1] ?? 1) }, 'Let me make that.');
    if (/\bundo\b|take (that|it) back|put it back/.test(t)) return act('undo_last', {}, 'Okay, undoing my last change.', undefined, 'neutral');
    if (/\bredo\b/.test(t)) return act('redo_last', {}, 'Bringing it back!');
    if (/^(hi|hello|hey|howdy|yo|good (morning|evening|afternoon))\b/.test(t) && t.split(' ').length <= 5) {
      return done(`Hi ${input.speaker}! I'm ${this.persona.name}. Ask me to build something, like "build me a house here".`);
    }
    if (/\b(thank you|thanks|good job|nice work|awesome)\b/.test(t)) return done('Aww, thanks! That was fun. What next?');
    if (/\b(what can you do|help)\b/.test(t)) {
      return done('I can build houses, towers and bridges, add waterfalls, ponds and rainbows, move or remove trees, change the time of day or the weather, and undo.');
    }
    if (/\b(who are you|your name)\b/.test(t)) return done(`I'm ${this.persona.name}, your building helper!`);
    if (/\bhow are you\b/.test(t)) return done("I'm glowing, thanks for asking! Ready to build.");

    const weather = /\b(stop|no more|end)\b.*\b(rain\w*|snow\w*|storm\w*|thunder)\b|\b(clear the sky|clear skies|clear weather)\b/.test(t) ? 'clear'
      : /\b(storm\w*|thunder\w*)\b/.test(t) ? 'storm' : /\b(rain|rainy|raining|snow|snowing)\b(?!bow)/.test(t) ? 'rain' : undefined;
    if (weather && (/\b(make|set|turn|change|switch|stop|start|let|end|clear)\b/.test(t) || t.split(' ').length <= 2)) {
      return act('set_weather', { weather }, weather === 'clear' ? 'Okay, blue skies.' : `Okay, ${weather === 'storm' ? 'a little storm' : 'here comes the rain'}.`, undefined, 'happy');
    }

    const time = /\b(night|midnight|dark)\b/.test(t) ? 'night' : /\b(sunset|evening|dusk)\b/.test(t) ? 'sunset'
      : /\b(noon|midday|daytime|day time|day|sunny)\b/.test(t) ? 'noon' : /\b(morning|sunrise|dawn)\b/.test(t) ? 'morning' : undefined;
    if (time && (/\b(make|set|turn|change|switch)\b/.test(t) || t.split(' ').length <= 2)) return act('set_time', { time }, `Okay, ${time} it is.`, undefined, 'happy');

    if (/\bgive me\b|\bi want to (place|use)\b/.test(t)) {
      const block = match(BLOCK_WORDS, t);
      if (block) return act('give_block', { block }, `Here's some ${pretty(block)}.`, undefined, 'happy');
    }
    if (/\b(teleport|take me|zap me|bring me)\b/.test(t)) {
      const obj = this.pickObject(t, candidates);
      const to = obj && candidates.some((c) => c.id === `place:near:${obj.id}`) ? `place:near:${obj.id}` : 'place:crosshair';
      return act('teleport_player', { to }, 'Hold on tight!', to);
    }

    const verb = /\b(move|drag|push|relocate)\b/.test(t) ? 'move_object'
      : /\b(copy|duplicate|clone|another one of)\b/.test(t) ? 'copy_object'
        : /\b(remove|delete|destroy|get rid of|chop down|cut down|knock down)\b/.test(t) ? 'remove_object' : undefined;
    const resize = /\b(bigger|larger|taller)\b/.test(t) ? 'bigger' : /\b(smaller|shorter|tinier)\b/.test(t) ? 'smaller' : undefined;
    const refersBack = /\b(it|that|this)\b/.test(t);

    if (/\b(add|put|give|install|needs?)\b.*\bdoor\b/.test(t) && !/\b(give me|build)\b/.test(t)) {
      const obj = this.pickObject(t, candidates);
      if (!obj) return done('Which building? Point at it for me.', [], 'confused', 'place:crosshair', 'no-target');
      return act('add_door', { target: obj.id }, `One door for the ${obj.label}!`, obj.id);
    }

    if (/\b(furnish|furniture)\b/.test(t) || (/\b(add|put|give|install)\b/.test(t) && !/\b(give me|build|flower bed|lamp post)\b/.test(t) && namedPieces(t).length)) {
      if (!verb && !resize) {
        const obj = this.pickObject(t, candidates);
        const piece = namedPieces(t)[0]?.piece ?? 'furniture';
        return act('add_furniture', { piece, where: obj?.id ?? null }, 'Let me make it cosy!', obj?.id);
      }
    }

    if (verb) {
      const obj = this.pickObject(t, candidates);
      if (!obj) return done("I'm not sure which thing you mean. Point your crosshair at it and ask me again.", [], 'confused', 'place:crosshair', 'no-target');
      if (verb === 'remove_object') return act(verb, { target: obj.id }, `Poof! Removing the ${obj.label}.`, obj.id);
      const { to, note } = this.destination(t, candidates, obj.id);
      return act(verb, { target: obj.id, to }, `${verb === 'move_object' ? 'Moving' : 'Copying'} the ${obj.label}${note}.`, obj.id);
    }
    if (/\b(rotate|spin)\b|\bface (me|this way)\b|\bturn\b.*\b(around|round|left|right)\b/.test(t) && !/\b(build|create|add|move)\b/.test(t)) {
      const obj = this.pickObject(t, candidates);
      if (!obj) return done('Which one? Point at it for me.', [], 'confused', 'place:crosshair', 'no-target');
      const direction = /\bface\b/.test(t) ? 'toward_me' : /\b(around|round)\b/.test(t) ? 'around' : /\bleft\b/.test(t) ? 'left' : 'right';
      return act('turn_object', { target: obj.id, direction }, `Turning the ${obj.label}.`, obj.id);
    }
    if (resize && refersBack && !/\b(build|create|add)\b/.test(t)) {
      const obj = this.pickObject(t, candidates);
      if (!obj) return done('Which one? Point at it for me.', [], 'confused', 'place:crosshair', 'no-target');
      return act('resize_object', { target: obj.id, change: resize }, `Making the ${obj.label} ${resize}.`, obj.id);
    }
    if (/\b(make|paint|turn|change)\b( the)?( \w+)? (it|that|this|house|tower|cabin|statue|bridge)\b/.test(t)) {
      const material = match(MATERIAL_WORDS, t);
      const obj = this.pickObject(t, candidates);
      if (material && obj) return act('recolor_object', { target: obj.id, material }, `Giving the ${obj.label} a ${pretty(material)} makeover.`, obj.id);
    }

    const size = sizeFrom(t);
    const material = match(MATERIAL_WORDS, t) ?? 'auto';
    const { to: at } = this.destination(t, candidates);
    const shape = /\b(circle|round)\b/.test(t) ? 'circle' : /\b(cube|box)\b/.test(t) ? 'cube' : 'flat_square';
    if (/\b(clear|flatten|level|empty)\b/.test(t)) return act('clear_area', { shape, size, at }, 'Clearing some space!', at);
    if (/\b(fill|floor|platform)\b/.test(t)) return act('fill_area', { shape, material, size, at }, 'Laying down blocks!', at);

    const crop = /\b(goldtuft|moonroot|twirlbean|puffgourd)\b/.exec(t)?.[1];
    if (/\b(plant|sow|grow)\b.*\b(field|farm|crops?|seeds)\b/.test(t) || (crop && /\b(plant|sow|grow)\b/.test(t))) return act('plant_field', { crop: crop ?? 'mixed', at }, 'Planting time!', at);

    const plan = match(PLAN_WORDS, t);
    if (plan) return act('build_plan', { plan, material, size, at }, `One ${plan}, coming right up!`, at);
    const structure = match(STRUCTURE_WORDS, t);
    if (structure) {
      const what = `${material === 'auto' ? '' : `${pretty(material)} `}${pretty(structure)}`;
      return act('build_structure', { structure, material, size, at }, `One ${what}, coming right up!`, at);
    }
    const feature = match(FEATURE_WORDS, t);
    if (feature) return act('add_feature', { feature, size, at }, `Adding ${feature === 'flowers' ? 'flowers' : `a ${pretty(feature)}`}!`, at);

    return done("I'm only good at things in this world. Try \"add a waterfall here\" or \"move this tree\".", [], 'confused', undefined, 'fallback');
  }

  /** An item of the crafting list, by its name. */
  private pickItem(said: string): string | undefined {
    const spec = CATALOGUE.find((a) => a.id === 'craft_item')?.params.item;
    const options = spec?.kind === 'choice' ? spec.options : [];
    return (options.find((o) => o.label === said) ?? options.find((o) => `${o.label}s` === said))?.id;
  }

  private pickObject(t: string, candidates: Candidate[]): Picked | undefined {
    const objects = candidates.filter((c) => c.refType === 'object').sort((a, b) => Number(b.focused ?? false) - Number(a.focused ?? false) || (a.distance ?? 1e9) - (b.distance ?? 1e9));
    const kind = match(PLAN_WORDS, t) ?? match(STRUCTURE_WORDS, t) ?? (/\btrees?\b/.test(t) ? 'tree' : match(FEATURE_WORDS, t));
    const nameOf = (c: Candidate) => String(c.meta?.name ?? c.label);
    let found: Candidate | undefined;
    const trees = ['tree', 'big_tree'];
    if (kind) found = objects.find((c) => (trees.includes(kind) ? trees.includes(String(c.meta?.kind)) : c.meta?.kind === kind));
    else found = objects.find((c) => c.focused) ?? (/\b(it|that)\b/.test(t) ? objects.find((c) => c.meta?.last) : undefined);
    return found && { id: found.id, label: nameOf(found) };
  }

  private destination(t: string, candidates: Candidate[], movingId?: string): { to: string; note: string } {
    const has = (id: string) => candidates.some((c) => c.id === id);
    const near = /\b(?:next to|beside|near|by) (?:the |my |that )?([a-z ]+)/.exec(t)?.[1]?.trim();
    if (near && !/^(me|us)\b/.test(near)) {
      const obj = candidates.find((c) => c.refType === 'object' && c.id !== movingId && near.includes(String(c.meta?.kind ?? '?')));
      if (obj && has(`place:near:${obj.id}`)) return { to: `place:near:${obj.id}`, note: ` next to the ${String(obj.meta?.name)}` };
    }
    if (/\b(to my|on my|to the|on the) left\b/.test(t)) return { to: 'place:left', note: ' to your left' };
    if (/\b(to my|on my|to the|on the) right\b/.test(t)) return { to: 'place:right', note: ' to your right' };
    if (/\bbehind( me)?\b/.test(t)) return { to: 'place:behind', note: ' behind you' };
    if (/\b(next to|beside|near|by|to) me\b|\bin front\b/.test(t)) return { to: 'place:ahead', note: ' in front of you' };
    if (!movingId) return { to: 'place:crosshair', note: '' };
    // Moving: "here"/"there" means the crosshair, unless the crosshair is on the thing being moved.
    const onTarget = candidates.some((c) => c.id === movingId && c.focused);
    if (/\b(here|there)\b/.test(t) && !onTarget) return { to: 'place:crosshair', note: ' over there' };
    if (/\b(here|there)\b/.test(t)) return { to: 'place:ahead', note: ' closer to you' };
    return { to: 'place:right', note: ' just to your right (tell me where if you want it somewhere else)' };
  }
}
