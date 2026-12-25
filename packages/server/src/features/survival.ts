/**
 * Survival's rules: digging takes time, the bag, crafting, food, hunger, falls and drowning. Everything a client says
 * is checked here, and nothing here does anything in creative.
 */
import {
  B, BLOCKS, EYE_HEIGHT, FALLING, HEIGHT, isWet, HOTBAR_SLOTS, bodyBumps, blockItem, digSeconds, bookRecipes, isBlockId, itemDef, slabJoined, toolDrops,
  type Edit, type ItemDef, type Stack, type Vec3, isLeaves, isLog,
} from '@speech-craft/shared';
import { dropBag, dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { placeOf } from './containers';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, copySlots, moveSlot, quickMove, recordOf, sendBag, takeItems } from '../inventory';

/** How far from the eyes to the middle of a block that can be dug or filled. */
const DIG_REACH = 7;
/** Messages don't all take as long, so a dig may seem a little short. */
const EARLY = 0.2;
const BERRIES = 0.1;
const APPLE = 0.06;

/** Seconds for each point of hunger to go, and how much faster running is. */
export const HUNGER_SECONDS = 40;
const RUNNING = 3;
/** Faster than walking (4.5), slower than any teleport. */
const RUN_SPEED = 5.5;
const WELL_FED = 16;
const HEAL_SECONDS = 4;
const STARVE_SECONDS = 4;
/** An empty stomach never takes the last heart. */
const STARVE_FLOOR = 2;
/** Blocks fallen without harm; each one more costs half a heart. */
const SAFE_FALL = 3;
/** Breezestone is full of air: landing on it does a third of the harm. */
const SOFT: readonly number[] = [B.breezestone_ore, B.breezestone_block];
export const BREATH_SECONDS = 12;
const DROWN_SECONDS = 1.5;
/** After a teleport, old positions may still arrive. */
const SETTLE_SECONDS = 2;

interface Run {
  held: number;
  dig?: { block: Vec3; id: number; slot: number; item?: string; at: number };
  /** The position last looked at. A new message brings a new one. */
  seen?: Vec3;
  /** Highest point since standing or swimming. Null until the ground is touched, so that nothing is owed. */
  peak: number | null;
  settling: number;
  /** Where they were a moment ago, and for how long, to tell running from walking. */
  from?: Vec3;
  moving: number;
  running: boolean;
  air: number;
  heal: number;
  starve: number;
  ate: number;
}
const runs = new WeakMap<GamePlayer, Run>();
function runOf(player: GamePlayer): Run {
  let run = runs.get(player);
  if (!run) runs.set(player, (run = { held: 0, peak: null, settling: 0, moving: 0, running: false, air: 0, heal: 0, starve: 0, ate: -Infinity }));
  return run;
}

/** Forgets how high a player was, for when they are moved rather than falling. */
export function forgetFall(player: GamePlayer): void {
  const run = runOf(player);
  run.peak = null;
  run.settling = SETTLE_SECONDS;
  run.from = undefined;
}

/** The hotbar slot a player last said was in their hand. */
export const heldSlot = (player: GamePlayer): number => runOf(player).held;

const survival = (game: Game) => game.settings.mode === 'survival';
const heldItem = (game: Game, player: GamePlayer): ItemDef | undefined => {
  const stack = bagOf(game, player)[runOf(player).held];
  return stack ? itemDef(stack.item) : undefined;
};
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);

const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const slotNumber = (v: unknown, limit: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < limit;
const cell = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isInteger(n) && Math.abs(n) <= 1e6);
const reaches = (game: Game, player: GamePlayer, [x, y, z]: Vec3) => {
  const [ex, ey, ez] = game.eyes(player);
  return Math.hypot(x + 0.5 - ex, y + 0.5 - ey, z + 0.5 - ez) <= DIG_REACH;
};

/** Wears down the tool in the held slot, which breaks when used up, unless the world has wear off. */
export function wear(game: Game, player: GamePlayer): void {
  if (!game.options<{ wear: boolean }>('tools').wear) return;
  const bag = bagOf(game, player);
  const i = runOf(player).held;
  const stack = bag[i];
  const tool = stack && itemDef(stack.item)?.tool;
  if (!stack || !tool) return;
  stack.used = (stack.used ?? 0) + 1;
  const name = itemDef(stack.item)!.name.toLowerCase();
  if (stack.used === tool.uses - Math.ceil(tool.uses / 10)) hint(game, player, `Your ${name} is nearly worn out!`);
  if (stack.used < tool.uses) return;
  bag[i] = null;
  hint(game, player, `Your ${name} broke!`);
}

const nearTrunk = (game: Game, [x, y, z]: Vec3) => {
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) if (isLog(game.getBlock(x + dx, y + dy, z + dz))) return true;
  return false;
};

type Mark = (game: Game, at: Vec3, drop: Stack) => Stack;
const marks: Mark[] = [];
/** For a block that gives back its item with something of its own on it, such as a hurt plant. */
export const markDrops = (mark: Mark): void => { marks.push(mark); };

/** What digging a block gives. Leaves sometimes turn into food instead, so placing them again is no food machine. */
function drops(game: Game, at: Vec3, block: number, held?: ItemDef): { item: string; count: number }[] {
  if (isLeaves(block) && held?.tool?.kind !== 'shears') {
    const roll = Math.random();
    if (roll < BERRIES) return [{ item: 'berries', count: 1 }];
    if (roll < BERRIES + APPLE && nearTrunk(game, at)) return [{ item: 'apple', count: 1 }];
  }
  return toolDrops(block, held, Math.random());
}

/** Whether a new block may go where this one is. */
const replaceable = (block: number) => ['air', 'liquid', 'flower'].includes(BLOCKS[block]?.kind ?? '');

registerClientMessage('survival:select', (game, player, data) => {
  const { slot } = object(data);
  if (survival(game) && slotNumber(slot, HOTBAR_SLOTS)) runOf(player).held = slot;
});

registerClientMessage('survival:dig', (game, player, data) => {
  const { block, slot } = object(data);
  if (!survival(game) || player.vitals.dead || !cell(block) || !slotNumber(slot, HOTBAR_SLOTS)) return;
  const run = runOf(player);
  run.held = slot;
  const id = game.getBlock(...block);
  run.dig = reaches(game, player, block) ? { block, id, slot, item: bagOf(game, player)[slot]?.item, at: Date.now() } : undefined;
});

/** Breaking by hand arrives as an ordinary edit, which is allowed once the dig has taken long enough. */
function dugLongEnough(game: Game, player: GamePlayer, [x, y, z]: Edit): boolean {
  const run = runOf(player);
  const dig = run.dig;
  if (!dig || dig.block.some((v, i) => v !== [x, y, z][i]) || dig.slot !== run.held) return false;
  const stack = bagOf(game, player)[dig.slot];
  if (stack?.item !== dig.item || game.getBlock(x, y, z) !== dig.id || !reaches(game, player, dig.block)) return false;
  const need = digSeconds(dig.id, stack ? itemDef(stack.item) : undefined);
  return (Date.now() - dig.at) / 1000 >= need * 0.9 - EARLY;
}

registerClientMessage('survival:move', (game, player, data) => {
  const { from, to, half } = object(data);
  const a = object(from);
  const b = object(to);
  // Only the bag here. Screens with their own slots send their own message.
  if (!survival(game) || player.vitals.dead || a.area !== 'bag' || b.area !== 'bag') return;
  const bag = bagOf(game, player);
  if (moveSlot(bag, a.index as number, bag, b.index as number, half === true)) sendBag(game, player);
});

registerClientMessage('survival:quick', (game, player, data) => {
  const { index } = object(data);
  if (!survival(game) || player.vitals.dead || typeof index !== 'number') return;
  const bag = bagOf(game, player);
  const [start, end] = index < HOTBAR_SLOTS ? [HOTBAR_SLOTS, bag.length] : [0, HOTBAR_SLOTS];
  if (quickMove(bag, index, bag, start, end)) sendBag(game, player);
});

registerClientMessage('survival:craft', (game, player, data) => {
  const { id, all } = object(data);
  if (!survival(game) || player.vitals.dead) return;
  const recipe = bookRecipes(game.settings).find((r) => r.id === id);
  // The furnace bakes its own. Others are made by hand, or at the place the player has open.
  if (!recipe || recipe.place === 'furnace' || (recipe.place && recipe.place !== placeOf(game, player))) return;
  const bag = bagOf(game, player);
  let made = 0;
  // "As many as possible" always ends, since each one uses something up or fills the bag.
  for (; made < (all === true ? 999 : 1); made++) {
    const next = copySlots(bag);
    if (!Object.entries(recipe.inputs).every(([item, count]) => takeItems(next, item, count))) { if (!made) hint(game, player, "You don't have everything for that yet."); break; }
    if (addItem(next, { ...recipe.output })) { if (!made) hint(game, player, 'Your bag is too full.'); break; }
    bag.splice(0, bag.length, ...next);
  }
  if (made) sendBag(game, player);
});

registerClientMessage('survival:eat', (game, player, data) => {
  const { slot } = object(data);
  const { vitals } = player;
  if (!survival(game) || vitals.dead || !slotNumber(slot, HOTBAR_SLOTS)) return;
  const run = runOf(player);
  run.held = slot;
  const bag = bagOf(game, player);
  const stack = bag[slot];
  const food = stack && itemDef(stack.item)?.food;
  if (!stack || !food || game.clock - run.ate < 0.8) return;
  if ((vitals.hunger ?? 20) >= 20) { hint(game, player, "You're not hungry."); return; }
  run.ate = game.clock;
  vitals.hunger = Math.min(20, (vitals.hunger ?? 20) + food);
  if (!--stack.count) bag[slot] = null;
  game.sendVitals(player);
  sendBag(game, player);
});

/** Hunger and health are saved while in survival, and come back when the player does. */
function begin(game: Game, player: GamePlayer): void {
  const record = recordOf(game, player);
  // Leaving while out of hearts counts as trying again.
  const out = record.hp !== undefined && record.hp <= 0;
  if (!out && record.hp !== undefined) player.vitals.hp = Math.min(player.vitals.maxHp, record.hp);
  player.vitals.hunger = out ? 20 : (record.hunger ?? 20);
}

function remember(game: Game, player: GamePlayer): void {
  const record = recordOf(game, player);
  const { hp } = player.vitals;
  // Whole points, so the world isn't saved again for every crumb of hunger.
  const hunger = player.vitals.hunger === null ? record.hunger : Math.ceil(player.vitals.hunger);
  if (record.hp === hp && record.hunger === hunger) return;
  record.hp = hp;
  record.hunger = hunger;
  game.markDirty();
}

/** On something, or holding on to a ladder. */
const standing = (game: Game, [x, y, z]: Vec3): boolean => !!bodyBumps(game.state.get, [x, y - 0.05, z], 0.6, 0.1)
  || [0.01, 1].some((up) => BLOCKS[game.getBlock(Math.floor(x), Math.floor(y + up), Math.floor(z))]?.shape?.family === 'ladder');
const water = (game: Game, [x, y, z]: Vec3, up: number): boolean => isWet(game.getBlock(Math.floor(x), Math.floor(y + up), Math.floor(z)));

/** Whether any block under the feet is soft. Half on the edge of one counts. */
const softUnder = (game: Game, [x, y, z]: Vec3): boolean => [x - 0.299, x + 0.299].some((ex) =>
  [z - 0.299, z + 0.299].some((ez) => SOFT.includes(game.getBlock(Math.floor(ex), Math.floor(y - 0.05), Math.floor(ez)))));

/** Falls are worked out from the positions the player's own game reports. */
function falls(game: Game, player: GamePlayer, run: Run, dt: number): void {
  run.settling = Math.max(0, run.settling - dt);
  const { pos } = player;
  if (pos === run.seen) return;
  const before = run.seen;
  run.seen = pos;
  // Too far sideways or upwards to be walking or jumping: they were moved.
  if (before && (Math.hypot(pos[0] - before[0], pos[2] - before[2]) > 8 || pos[1] - before[1] > 4)) forgetFall(player);
  if (run.settling > 0 || pos[1] < 0 || pos[1] > HEIGHT) { run.peak = null; return; }
  if (water(game, pos, 0) || water(game, pos, 0.6)) { run.peak = pos[1]; return; }
  if (!standing(game, pos)) { if (run.peak !== null) run.peak = Math.max(run.peak, pos[1]); return; }
  const fallen = run.peak === null ? 0 : run.peak - pos[1];
  run.peak = pos[1];
  if (fallen <= SAFE_FALL + 0.5) return;
  const harm = Math.floor(fallen - SAFE_FALL);
  const soft = harm > 0 && softUnder(game, pos);
  if (soft) hint(game, player, 'Puff! The breezestone softened your landing.');
  game.damagePlayer(player, soft ? Math.floor(harm / 3) : harm, 'a long fall');
}

function breathe(game: Game, player: GamePlayer, run: Run, dt: number): void {
  // Only water that fills its cell covers a head: a shallow flow doesn't.
  const [x, y, z] = player.pos;
  const head = game.getBlock(Math.floor(x), Math.floor(y + EYE_HEIGHT), Math.floor(z));
  if (head !== B.water && head !== FALLING) { run.air = 0; return; }
  const before = run.air;
  run.air += dt;
  if (before < BREATH_SECONDS - 4 && run.air >= BREATH_SECONDS - 4) hint(game, player, 'Swim up for air!');
  if (run.air < BREATH_SECONDS + DROWN_SECONDS) return;
  run.air = BREATH_SECONDS;
  game.damagePlayer(player, 2, 'drowning');
}

function hunger(game: Game, player: GamePlayer, run: Run, dt: number): void {
  const { vitals } = player;
  // Speed over half a second or so, since positions arrive unevenly.
  run.from ??= player.pos;
  run.moving += dt;
  if (run.moving >= 0.6) {
    const speed = Math.hypot(player.pos[0] - run.from[0], player.pos[2] - run.from[2]) / run.moving;
    run.running = speed > RUN_SPEED;
    run.from = player.pos;
    run.moving = 0;
  }
  const before = vitals.hunger ?? 20;
  let now = Math.max(0, before - (dt / HUNGER_SECONDS) * (run.running ? RUNNING : 1));
  run.heal = now >= WELL_FED && vitals.hp < vitals.maxHp && game.sinceHurt(player) > HEAL_SECONDS ? run.heal + dt : 0;
  const heal = run.heal >= HEAL_SECONDS;
  if (heal) { run.heal = 0; now -= 0.25; }
  vitals.hunger = now;
  if (heal) game.healPlayer(player, 1);
  else if (Math.ceil(now) !== Math.ceil(before)) game.sendVitals(player);
  run.starve = now <= 0 && vitals.hp > STARVE_FLOOR ? run.starve + dt : 0;
  if (run.starve >= STARVE_SECONDS) { run.starve = 0; game.damagePlayer(player, 1, 'an empty tummy'); }
}

registerSystem({
  id: 'survival',
  playerJoined(game, player) {
    if (!survival(game)) return;
    // Somebody whose connection came back is as they were, not as they last left.
    if (!player.gone) begin(game, player);
    game.sendVitals(player);
    sendBag(game, player);
  },
  playerLeft(game, player) { if (survival(game) && !player.vitals.dead) remember(game, player); },
  playerDied(game, player) {
    if (!survival(game)) return;
    remember(game, player);
    if (!game.options<{ keepBag: boolean }>('survival').keepBag) dropBag(game, player);
  },
  playerRespawned(game, player) {
    forgetFall(player);
    Object.assign(runOf(player), { air: 0, starve: 0, dig: undefined });
    if (survival(game)) remember(game, player);
  },
  settingsChanged(game, before) {
    if (before.mode === game.settings.mode) return;
    for (const player of game.players) {
      forgetFall(player);
      Object.assign(runOf(player), { air: 0, starve: 0, heal: 0, dig: undefined });
      if (survival(game)) {
        player.vitals.hunger = recordOf(game, player).hunger ?? 20;
        sendBag(game, player);
      } else {
        remember(game, player);
        player.vitals.hunger = null;
      }
      game.sendVitals(player);
    }
  },
  tick(game, dt) {
    if (!survival(game)) return;
    for (const player of game.alive) {
      const run = runOf(player);
      falls(game, player, run, dt);
      breathe(game, player, run, dt);
      hunger(game, player, run, dt);
      if (!player.vitals.dead) remember(game, player);
    }
  },
  allowEdit(game, player, edit) {
    if (!survival(game)) return;
    const previous = game.getBlock(edit[0], edit[1], edit[2]);
    if (edit[3] === B.air) return dugLongEnough(game, player, edit);
    // A second slab makes a whole block: it is the slab that is used up.
    const slab = slabJoined(previous, edit[3]);
    if (!isBlockId(edit[3]) || !(slab || replaceable(previous)) || !reaches(game, player, [edit[0], edit[1], edit[2]])) return false;
    return heldItem(game, player)?.id === (slab ?? blockItem(edit[3]));
  },
  edited(game, player, edit, previous) {
    if (!survival(game)) return;
    const bag = bagOf(game, player);
    const run = runOf(player);
    if (edit[3] !== B.air) {
      const stack = bag[run.held]!;
      if (!--stack.count) bag[run.held] = null;
    } else {
      run.dig = undefined;
      const held = heldItem(game, player);
      let full = false;
      for (const drop of drops(game, [edit[0], edit[1], edit[2]], previous, held)) {
        const left = addItem(bag, marks.reduce((stack, mark) => mark(game, [edit[0], edit[1], edit[2]], stack), drop));
        if (!left) continue;
        full = true;
        dropItem(game, [edit[0] + 0.5, edit[1] + 0.25, edit[2] + 0.5], left);
      }
      if (full) hint(game, player, 'Your bag is full!');
      // Plants snap without wearing anything out.
      if (digSeconds(previous) >= 0.1 && held?.tool?.kind !== 'bow') wear(game, player);
    }
    sendBag(game, player);
  },
  playerAttacks(game, player) {
    if (!survival(game)) return;
    const tool = heldItem(game, player)?.tool;
    if (!tool) return;
    // Hitting with a bow or shears is no more than a hand, and costs nothing.
    if (tool.kind !== 'bow' && tool.kind !== 'shears') {
      wear(game, player);
      sendBag(game, player);
    }
    return tool.damage;
  },
});
