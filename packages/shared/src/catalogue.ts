import { CROPS } from './crop-table';
import type { ActionCall, ActionGroup, ActionSpec, Candidate, ChoiceOption, ParamSpec } from './agent-contract';

const opts = (ids: readonly string[], hints: Record<string, string> = {}): ChoiceOption[] =>
  ids.map((id) => ({ id, label: id.replace(/_/g, ' '), ...(hints[id] ? { hint: hints[id] } : {}) }));

export const STRUCTURES = [
  'house', 'cabin', 'tower', 'castle_wall', 'bridge', 'fountain', 'well', 'statue', 'staircase', 'pyramid', 'igloo',
  'treehouse', 'path', 'fence_pen', 'garden', 'campfire', 'lighthouse',
  'pirate_ship', 'rocket', 'treasure_cave', 'playground', 'windmill', 'market_stall', 'dinosaur', 'dragon', 'maze', 'snowman',
] as const;
export const FEATURES = [
  'waterfall', 'pond', 'river_segment', 'hill', 'pit', 'tree', 'big_tree', 'flowers', 'forest_patch', 'lamp_post', 'rainbow',
] as const;
export const MATERIALS = [
  'auto', 'wood', 'stone', 'brick', 'glass', 'sand', 'snow', 'wool_white', 'wool_red', 'wool_yellow', 'wool_green',
  'wool_blue', 'wool_purple', 'coal_block', 'iron_block', 'diamond_block', 'lanternstone_block', 'breezestone_block',
] as const;
/** The ready-made places built from parts (plans.ts). */
export const PLAN_IDS = ['castle', 'village', 'farm', 'harbour', 'camp', 'fortress'] as const;
export const SHAPES = ['flat_square', 'cube', 'circle'] as const;
export const TIMES = ['morning', 'noon', 'sunset', 'night'] as const;
export const GIVE_BLOCKS = [
  'grass', 'dirt', 'stone', 'cobble', 'sand', 'log', 'planks', 'leaves', 'glass', 'water', 'brick', 'snow', 'lamp',
  'wool_white', 'wool_red', 'wool_yellow', 'wool_green', 'wool_blue', 'wool_purple', 'flower', 'torch',
  // The blocks before the ores, so that "give me diamond" means the block.
  'coal_block', 'iron_block', 'diamond_block', 'lanternstone_block', 'breezestone_block',
  'coal_ore', 'iron_ore', 'diamond_ore', 'lanternstone_ore', 'breezestone_ore',
  // Shaped blocks. Each name is the plain block, which is the item.
  'door', 'ladder', 'wood_stairs', 'stone_stairs', 'wood_slab', 'stone_slab', 'fence', 'gate', 'trapdoor',
  // Last, so that "give me leaves" or "a log" still means the usual ones.
  'jungle_log', 'amber_log', 'willow_leaves', 'jungle_leaves', 'amber_leaves', 'gold_leaves', 'pine_needles', 'mud', 'moss_grass', 'litter',
  'fern', 'toadstool', 'reeds', 'bluebell', 'tulip', 'seashell',
] as const;
export const WEATHERS = ['clear', 'rain', 'storm'] as const;

/** The ways Pip can turn something, seen by the player. */
export const TURN_WAYS = ['right', 'left', 'around', 'toward_me'] as const;
const TURN_WORDS: Record<string, string> = { right: 'sideways, a bit, clockwise', around: 'round, backwards, the other way', toward_me: 'face me, face this way, look at me' };

export type StructureId = (typeof STRUCTURES)[number];
export type FeatureId = (typeof FEATURES)[number];
export type MaterialId = (typeof MATERIALS)[number];

/** Other words people use. They help every decider, and the offline rules most of all. */
const WORDS: Record<string, string> = {
  house: 'home, hut, cottage', cabin: 'log cabin', tower: 'lookout, turret', castle_wall: 'one long stone wall, rampart', fence_pen: 'fence, pen, corral',
  path: 'road, walkway', statue: 'robot statue', staircase: 'stairs, steps', campfire: 'bonfire', garden: 'flower bed',
  waterfall: 'falling water, cascade', pond: 'pool, lake', river_segment: 'river, stream', hill: 'mountain, mound', pit: 'hole, ditch',
  big_tree: 'giant tree', forest_patch: 'forest, woods, lots of trees', lamp_post: 'lamp, lamp post, street light, lantern', lighthouse: 'tall beacon by the sea',
  wool_white: 'white', wool_red: 'red', wool_yellow: 'yellow', wool_green: 'green', wool_blue: 'blue', wool_purple: 'purple',
  wood: 'wooden, planks', stone: 'cobblestone, rock',
  coal_block: 'coal', iron_block: 'iron', diamond_block: 'diamond', lanternstone_block: 'glowing crystal block', breezestone_block: 'pale stone',
  lanternstone_ore: 'lanternstone, glowing crystal', torch: 'torches',
  door: 'doors', ladder: 'ladders', wood_stairs: 'stairs', stone_stairs: 'stone steps', wood_slab: 'slab', stone_slab: 'stone slab',
  fence: 'fences', gate: 'gates', trapdoor: 'hatch',
  pirate_ship: 'ship, boat, sailing ship, pirates', rocket: 'spaceship, space ship, rocket ship', treasure_cave: 'cave, secret cave, treasure',
  playground: 'play park, slide, swings, seesaw', windmill: 'wind mill', market_stall: 'market, shop, store, stand, stall', dinosaur: 'dino',
  dragon: 'dragon statue', maze: 'labyrinth, hedge maze',
  toadstool: 'mushroom', litter: 'fallen leaves', moss_grass: 'jungle grass', seashell: 'shell', pine_needles: 'pine leaves',
};
const WEATHER_WORDS: Record<string, string> = {
  clear: 'sunny, dry, stop the rain, no more rain, stop the storm', rain: 'raining, rainy, shower, snow, snowing', storm: 'stormy, thunder, thunderstorm',
};

const PLAN_WORDS: Record<string, string> = {
  castle: 'palace, kingdom', village: 'town, hamlet', farm: 'barnyard, ranch', harbour: 'harbor, docks, port',
  camp: 'campsite, camping', fortress: 'fort, stronghold',
};

const material: ParamSpec = { kind: 'choice', label: 'Material', options: opts(MATERIALS, { ...WORDS, auto: 'Nothing was said about material' }), default: 'auto' };
const size: ParamSpec = { kind: 'score', label: 'Size (1 tiny, 3 normal, 5 huge)', min: 1, max: 5, default: 3 };
const at: ParamSpec = { kind: 'ref', label: 'Where', refType: 'place' };
const target: ParamSpec = { kind: 'ref', label: 'Which thing', refType: 'object' };
const destination: ParamSpec = { kind: 'ref', label: 'Destination', refType: 'place', optional: true };

/** The kinds of request there are. Each action says which it belongs to, and may be in more than one. */
export const GROUPS: ActionGroup[] = [
  { id: 'build', label: 'Build something new', hint: 'Make a building, a man-made thing or a filled shape in the world', examples: ['build me a house here', 'make a stone floor'] },
  { id: 'change', label: 'Change something that is there', hint: 'Move, copy, remove, resize, recolour or add to a tree or build that already stands', examples: ['move this tree', 'make that house red'] },
  { id: 'nature', label: 'Shape the land', hint: 'Water, hills, holes, plants and scenery, or clearing and flattening ground', examples: ['add a waterfall here', 'flatten the ground'] },
  { id: 'craft', label: 'Craft an item', hint: 'Make a tool, weapon or other item for the bag from what the player carries', examples: ['make me a pickaxe', 'craft some torches'] },
  { id: 'fight', label: 'Fight or protect', hint: 'Attack creatures, defend the player, or stop fighting', examples: ['attack that mossling', 'protect me'] },
  { id: 'world', label: 'Change the whole world', hint: 'The time of day and the weather', examples: ['make it night', 'make it rain'] },
  { id: 'me', label: 'Do something for the player', hint: 'Take the player somewhere, hand them a block, bring or find an animal, or say where there is something to find', examples: ['take me to the tower', 'give me glass', 'is there anything to find here'] },
  { id: 'undo', label: 'Take back or bring back', hint: 'Undo or redo what the helper did last', examples: ['undo', 'I liked it better before'] },
];

export const CATALOGUE: ActionSpec[] = [
  {
    id: 'build_structure', groups: ['build'], title: 'Build a structure', done: 'I built a {structure}', description: 'Construct one new building or man-made thing, such as a house or a single wall. Not lamp posts or street lights, and not a whole castle or village.',
    examples: ['build me a house here', 'build a big stone tower over there', 'stairs going up'],
    params: { structure: { kind: 'choice', label: 'Structure', options: opts(STRUCTURES, WORDS) }, material, size, at },
  },
  {
    id: 'build_plan', takesParts: true, groups: ['build'], title: 'Build a big place from many parts', done: 'I built a {plan}',
    description: 'A whole place made of many buildings together: a castle, a village, a farm, a harbour, a treehouse camp or a fortress. Not one house, tower or wall.',
    examples: ['make a castle', 'build a village here', 'I want a farm'],
    params: { plan: { kind: 'choice', label: 'Place', options: opts(PLAN_IDS, PLAN_WORDS) }, material, size, at },
  },
  {
    id: 'add_feature', groups: ['build', 'nature'], title: 'Add a landscape feature', done: 'I added a {feature}', description: 'Add nature or scenery: water, hills, holes, plants, lamp posts and street lights, rainbow.',
    examples: ['add a waterfall here', 'put a lamp post by the house', 'plant a big tree', 'make a pond'],
    params: { feature: { kind: 'choice', label: 'Feature', options: opts(FEATURES, WORDS) }, size, at },
  },
  {
    id: 'plant_field', groups: ['nature', 'build'], title: 'Plant a field', done: 'I planted a field', minProbability: 0.55,
    description: `Till the ground and sow a field of crops to eat, such as ${CROPS.map((c) => c.id).join(', ')}. Not flowers, trees or a flower garden.`,
    examples: ['plant a field here', 'sow a farm of crops'],
    params: { crop: { kind: 'choice', label: 'Crop', options: opts(['mixed', ...CROPS.map((c) => c.id)], { mixed: 'No crop was named' }), default: 'mixed' }, at },
  },
  {
    id: 'move_object', groups: ['change'], changes: { param: 'at', by: 'to' }, title: 'Move something', description: 'Pick up an existing tree or build and put it somewhere else.',
    examples: ['move this tree', 'move the house over there'], params: { target, to: destination },
    done: 'I moved it',
  },
  {
    id: 'turn_object', groups: ['change'], title: 'Turn something round', done: 'I turned it', description: 'Rotate a tree or build that stands: left, right, the other way round, or so that it faces the player. Not changing what it is made of.',
    examples: ['turn the house around', 'turn it left', 'turn it right', 'turn it', 'turn the house', 'make it face me', 'rotate the boat'],
    params: { target, direction: { kind: 'choice', label: 'Which way', options: opts(TURN_WAYS, TURN_WORDS), default: 'right' } },
  },
  {
    id: 'remove_object', groups: ['change'], title: 'Remove something', done: 'I removed it', minProbability: 0.6, description: 'Delete an existing tree or build.',
    examples: ['remove that', 'delete the tower'], params: { target },
  },
  {
    id: 'copy_object', groups: ['change', 'build'], title: 'Copy something', description: 'Make another copy of a tree or build somewhere else.',
    examples: ['copy this house over there'], params: { target, to: destination },
    done: 'I made a copy',
  },
  {
    id: 'recolor_object', groups: ['change'], changes: { param: 'material', by: 'material' }, title: 'Change what it is made of', done: 'I changed it to {material}', description: 'Rebuild an existing thing in a different material or colour.',
    examples: ['make that house red', 'turn the tower into glass'],
    params: { target, material: { kind: 'choice', label: 'New material', options: opts(MATERIALS.filter((m) => m !== 'auto'), WORDS) } },
  },
  {
    id: 'resize_object', groups: ['change'], changes: { param: 'size', by: 'change' }, title: 'Make bigger or smaller', done: 'I made it {change}', description: 'Rebuild something the helper built at a new size.',
    examples: ['make it bigger'], params: { target, change: { kind: 'choice', label: 'Change', options: opts(['bigger', 'smaller']) } },
  },
  {
    id: 'add_door', groups: ['change', 'build'], title: 'Add a door', done: 'I added a door', minProbability: 0.55, description: 'Put a door on a house or other building that already stands. Not for building a new one.',
    examples: ['add a door to the house', 'give that cabin a door', 'put a door on it'], params: { target: { ...target, onto: 'door' } as ParamSpec },
  },
  {
    id: 'fill_area', groups: ['build', 'nature'], title: 'Fill an area', done: 'I filled an area', minProbability: 0.55, description: 'Fill a square, circle or cube with blocks.',
    examples: ['make a stone floor here'],
    params: { shape: { kind: 'choice', label: 'Shape', options: opts(SHAPES), default: 'flat_square' }, material, size, at },
  },
  {
    id: 'clear_area', groups: ['nature'], title: 'Clear an area', done: 'I cleared the space', minProbability: 0.6, description: 'Flatten or empty a square, circle or cube of space.',
    examples: ['clear this area', 'flatten the ground here'],
    params: { shape: { kind: 'choice', label: 'Shape', options: opts(SHAPES), default: 'flat_square' }, size, at },
  },
  {
    id: 'set_time', groups: ['world'], title: 'Change the time of day', done: 'I made it {time}', description: 'Morning, noon, sunset or night.',
    examples: ['make it night'], params: { time: { kind: 'choice', label: 'Time', options: opts(TIMES) } },
  },
  {
    id: 'set_weather', groups: ['world'], title: 'Change the weather', done: 'I changed the weather', description: 'Rain (snow where it is cold), a storm with soft thunder, or clear skies.',
    examples: ['make it rain', 'stop the rain', 'stop the storm', 'make it snow'], params: { weather: { kind: 'choice', label: 'Weather', options: opts(WEATHERS, WEATHER_WORDS).map((o) => (o.id === 'clear' ? { ...o, label: 'clear or stop' } : o)) } },
  },
  {
    id: 'teleport_player', groups: ['me'], title: 'Teleport', done: 'I zapped you there', minProbability: 0.55, description: 'Zap the player to a place.',
    examples: ['take me to the tower'], params: { to: { ...at, label: 'Destination' } as ParamSpec },
  },
  {
    id: 'give_block', groups: ['me'], title: 'Give a block', done: 'I gave you {block}', description: 'Put a kind of block in the player\u2019s hand.',
    examples: ['give me glass', 'give me a door'],
    // A door is quiet, so that "put a door on the house" isn't taken for wanting one in the hand.
    params: { block: { kind: 'choice', label: 'Block', options: opts(GIVE_BLOCKS, WORDS).map((o) => (o.id === 'door' ? { ...o, quiet: true } : o)) } },
  },
  { id: 'undo_last', groups: ['undo'], title: 'Undo', done: 'I put it back how it was', description: 'Undo the last thing the helper did.', examples: ['undo'], params: {} },
  { id: 'redo_last', groups: ['undo'], title: 'Redo', done: 'I brought it back', description: 'Redo what was just undone.', examples: ['redo'], params: {} },
];

export type ValidatedCall =
  | { ok: true; action: string; params: Record<string, string | number | boolean | null> }
  | { ok: false; action: string; error: string };

/** Checks a call against the catalogue and fills defaults. Never trust the agent's output blindly. */
export function validateCall(call: ActionCall, candidates: readonly Candidate[], catalogue: readonly ActionSpec[] = CATALOGUE): ValidatedCall {
  const action = String(call?.action ?? '');
  const spec = catalogue.find((a) => a.id === action);
  if (!spec) return { ok: false, action, error: `Unknown action "${action}".` };
  const params: Record<string, string | number | boolean | null> = {};
  for (const [name, p] of Object.entries(spec.params)) {
    const raw = call.params?.[name];
    const missing = raw === undefined || raw === null || raw === '';
    if (p.kind === 'choice') {
      const value = missing ? p.default : String(raw);
      if (value === undefined || !p.options.some((o) => o.id === value)) return { ok: false, action, error: `Bad or missing ${name}.` };
      params[name] = value;
    } else if (p.kind === 'score') {
      const n = missing ? p.default : Number(raw);
      params[name] = Number.isFinite(n) ? Math.min(p.max, Math.max(p.min, Math.round(n))) : p.default;
    } else if (p.kind === 'flag') {
      params[name] = missing ? p.default : raw === true || raw === 'true';
    } else {
      if (missing) {
        if (!p.optional) return { ok: false, action, error: `Missing ${name}.` };
        params[name] = null;
      } else if (candidates.some((c) => c.id === raw && c.refType === p.refType)) {
        params[name] = String(raw);
      } else return { ok: false, action, error: `I don't know which ${p.refType} "${String(raw)}" is.` };
    }
  }
  return { ok: true, action, params };
}
