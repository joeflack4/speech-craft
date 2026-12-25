/**
 * Farming on the server: the hoe, planting, growing and what digging turns up. Crops grow only while someone is in the
 * world, however far away they are. Partial growth of a stage is forgotten when the world closes; stages are blocks.
 */
import {
  B, CROPS, FARM_LIMIT, HEIGHT, HOTBAR_SLOTS, IDLE_SECONDS, SAPLING, SAPLING_IN_LEAVES, SAPLING_SECONDS, SEED_IN_FLOWER,
  SEED_IN_GRASS, WET_SPEED, blockDrops, cropOf, isCrop, isEarth, isFarm, isFlower, isLeaves, isSapling, isSown, isTilled, itemDef, seedsOf, treeShape,
  type Vec3,
} from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';
import { wetAt } from '../water';
import { heldSlot, wear } from './survival';
import { rainedOn } from './weather';

/** Every random choice comes from here, so that tests can settle them. */
export const farmDice = { roll: () => Math.random() };

/** Seconds between looks at the farm. */
const BEAT = 1;
/** Each soil looks for water once in this many beats, a share of them in each. */
const WATER_BEATS = 4;
/** A tree with no room tries again after this long. */
const RETRY = 10;
const TILL_REACH = 7;

interface Waiting { block: number; left: number }
interface Farm { wait: number; beat: number; growing: Map<string, Waiting>; idle: Map<string, number> }
const farm = (game: Game) => game.scratch<Farm>('farming', () => ({ wait: 0, beat: 0, growing: new Map(), idle: new Map() }));

const survival = (game: Game) => game.settings.mode === 'survival';
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
/** Whether this can stand on that. */
const holds = (block: number, under: number) => isTilled(under) || (isSapling(block) && (isEarth(under) || under === B.snow));

function give(game: Game, player: GamePlayer, item: string): void {
  const left = addItem(bagOf(game, player), { item, count: 1 });
  if (left) dropItem(game, [...player.pos], left);
  sendBag(game, player);
}
/** Perhaps seeds of one of the crops. */
function findSeeds(game: Game, player: GamePlayer, chance: number): void {
  if (farmDice.roll() >= chance) return;
  const crop = CROPS[Math.min(CROPS.length - 1, Math.floor(farmDice.roll() * CROPS.length))];
  give(game, player, seedsOf(crop.id));
  hint(game, player, `You found ${itemDef(seedsOf(crop.id))!.name.toLowerCase()}!`);
}

/** Takes up what has lost its footing. Survival gets what digging it would give. */
function uproot(game: Game, [x, y, z]: Vec3): void {
  const block = game.getBlock(x, y, z);
  game.setBlock(x, y, z, B.air);
  if (survival(game)) for (const drop of blockDrops(block)) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], drop);
}

/** A sapling becomes a tree, if the trunk has room and nobody is standing in it. Leaves only fill empty places. */
function growTree(game: Game, [x, y, z]: Vec3): boolean {
  const trunk = 4 + Math.floor(farmDice.roll() * 3);
  if (y + trunk >= HEIGHT) return false;
  const shape = treeShape(x, y - 1, z, trunk, 2);
  const open = (b: number) => b === B.air || isLeaves(b) || isFlower(b);
  const bodies = [...game.players, ...game.entities];
  const blocked = shape.some((t) => t.b === B.log && ((t.y !== y && !open(game.getBlock(t.x, t.y, t.z)))
    || bodies.some((e) => Math.abs(e.pos[0] - t.x - 0.5) < 0.8 && Math.abs(e.pos[2] - t.z - 0.5) < 0.8 && e.pos[1] < t.y + 1 && e.pos[1] + 1.8 > t.y)));
  if (blocked) return false;
  game.setBlock(x, y, z, B.air);
  for (const t of shape) {
    const here = game.getBlock(t.x, t.y, t.z);
    if (t.b === B.log || here === B.air || isFlower(here)) game.setBlock(t.x, t.y, t.z, t.b);
  }
  return true;
}

function growCrop(game: Game, f: Farm, key: string, at: Vec3, block: number): void {
  const [x, y, z] = at;
  const under = game.getBlock(x, y - 1, z);
  if (!holds(block, under)) return uproot(game, at);
  const crop = cropOf(block);
  const stage = crop ? crop.stages.indexOf(block) : 0;
  if (crop && stage === crop.stages.length - 1) return;
  let waiting = f.growing.get(key);
  if (waiting?.block !== block) {
    const seconds = crop?.seconds ?? SAPLING_SECONDS;
    f.growing.set(key, (waiting = { block, left: seconds * (0.7 + 0.6 * farmDice.roll()) }));
  }
  const wet = under === B.wet_soil || (!isTilled(under) && (wetAt(game.state.get, x, y - 1, z) || rainedOn(game, x, y - 1, z)));
  waiting.left -= BEAT * (wet ? WET_SPEED : 1);
  if (waiting.left > 0) return;
  f.growing.delete(key);
  if (crop) game.setBlock(x, y, z, crop.stages[stage + 1]);
  else if (block === B.sapling) game.setBlock(x, y, z, B.sapling_tall);
  else if (!growTree(game, at)) f.growing.set(key, { block, left: RETRY });
}

function tend(game: Game, f: Farm, key: string, [x, y, z]: Vec3, block: number): void {
  if ((((x + z) % WATER_BEATS) + WATER_BEATS) % WATER_BEATS === f.beat % WATER_BEATS) {
    game.setBlock(x, y, z, wetAt(game.state.get, x, y, z) || rainedOn(game, x, y, z) ? B.wet_soil : B.soil);
  }
  const idle = isCrop(game.getBlock(x, y + 1, z)) ? 0 : (f.idle.get(key) ?? 0) + BEAT;
  if (idle < IDLE_SECONDS) { f.idle.set(key, idle); return; }
  f.idle.delete(key);
  if (isTilled(block)) game.setBlock(x, y, z, B.dirt);
}

/** The hoe: grass or dirt with nothing on it becomes tilled soil. */
registerClientMessage('farming:till', (game, player, data) => {
  const { block } = (data && typeof data === 'object' ? data : {}) as { block?: unknown };
  if (!survival(game) || player.vitals.dead || !Array.isArray(block) || block.length !== 3 || !block.every((n) => Number.isInteger(n) && Math.abs(n) <= 1e6)) return;
  const [x, y, z] = block as Vec3;
  const slot = heldSlot(player);
  const stack = slot < HOTBAR_SLOTS ? bagOf(game, player)[slot] : null;
  const eye = game.eyes(player);
  if (!stack || itemDef(stack.item)?.tool?.kind !== 'hoe' || Math.hypot(x + 0.5 - eye[0], y + 0.5 - eye[1], z + 0.5 - eye[2]) > TILL_REACH) return;
  const was = game.getBlock(x, y, z);
  if (!isEarth(was)) return;
  if (game.getBlock(x, y + 1, z) !== B.air) { hint(game, player, 'Clear the top first.'); return; }
  if (game.state.farm.size >= FARM_LIMIT) { hint(game, player, "That's a big enough farm."); return; }
  if (!game.setBlock(x, y, z, wetAt(game.state.get, x, y, z) || rainedOn(game, x, y, z) ? B.wet_soil : B.soil)) return;
  wear(game, player);
  sendBag(game, player);
  if (was !== B.dirt) findSeeds(game, player, SEED_IN_GRASS);
});

registerSystem({
  id: 'farming',
  tick(game, dt) {
    const f = farm(game);
    if ((f.wait += dt) < BEAT) return;
    f.wait -= BEAT;
    f.beat++;
    // What has gone starts afresh if something new is put there.
    for (const map of [f.growing, f.idle]) for (const key of map.keys()) if (!game.state.farm.has(key)) map.delete(key);
    for (const key of [...game.state.farm]) {
      const at = key.split(',').map(Number) as Vec3;
      const block = game.getBlock(...at);
      if (!isFarm(block)) game.state.farm.delete(key);
      else if (isCrop(block)) growCrop(game, f, key, at, block);
      else tend(game, f, key, at, block);
    }
  },
  allowEdit(game, player, [x, y, z, block]) {
    const previous = game.getBlock(x, y, z);
    if (!isCrop(block) || block === previous) return;
    if ((previous !== B.air && !isFlower(previous)) || (survival(game) && !isSown(block))) return false;
    if (!holds(block, game.getBlock(x, y - 1, z))) {
      hint(game, player, isSapling(block) ? 'Saplings grow on grass or dirt.' : 'Seeds go on tilled soil. Use a hoe first.');
      return false;
    }
    if (game.state.farm.size >= FARM_LIMIT) { hint(game, player, "That's a big enough farm."); return false; }
  },
  edited(game, player, [x, y, z, block], previous) {
    if (isTilled(previous) && !isTilled(block) && isCrop(game.getBlock(x, y + 1, z))) uproot(game, [x, y + 1, z]);
    if (!survival(game) || block !== B.air) return;
    if (isEarth(previous) && previous !== B.dirt) findSeeds(game, player, SEED_IN_GRASS);
    else if (isFlower(previous)) findSeeds(game, player, SEED_IN_FLOWER);
    else if (isLeaves(previous) && farmDice.roll() < SAPLING_IN_LEAVES) {
      give(game, player, SAPLING);
      hint(game, player, 'You found a sapling!');
    }
  },
});
