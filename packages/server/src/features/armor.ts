/**
 * Armor and the shield: putting on and taking off, what they take off a blow, wear, and what others see. Worn pieces
 * are kept in the player's record beside the bag. None of it does anything in creative.
 */
import {
  ARMOR_SLOTS, BLOCK_ANGLE, BLOCK_SHARE, PARRY_SECONDS, SHIELD, UNARMORED, armorShare, fallShare, forwardFromYaw, itemDef,
  noticeScale, softened, usesOf, type Stack, type Vec3,
} from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { bagOf, newSlots, recordOf, sendBag, type Slots } from '../inventory';
import { heldSlot } from './survival';

interface State {
  /** When the shield went up, by the game's clock. */
  up?: number;
  lowered: number;
  /** Raised afresh, not flicked up and down, so it can push back. */
  parry: boolean;
  /** What this player and the others were last told. */
  own: string;
  look: string;
}
const states = new WeakMap<GamePlayer, State>();
function stateOf(player: GamePlayer): State {
  let state = states.get(player);
  if (!state) states.set(player, (state = { lowered: -Infinity, parry: false, own: '', look: '' }));
  return state;
}

const survival = (game: Game) => game.settings.mode === 'survival';
const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const index = (v: unknown, limit: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < limit;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);

/** The player's four worn slots themselves, in the order of ARMOR_SLOTS. */
export const wornOf = (game: Game, player: GamePlayer): Slots => (recordOf(game, player).worn ??= newSlots(ARMOR_SLOTS.length));
const wornIds = (game: Game, player: GamePlayer) => wornOf(game, player).map((s) => s?.item);
/** Times the distance from which creatures notice this player. */
export const sneaking = (game: Game, player: GamePlayer): number => (survival(game) ? noticeScale(wornIds(game, player)) : 1);

const shieldInHand = (game: Game, player: GamePlayer) => bagOf(game, player)[heldSlot(player)]?.item === SHIELD;
export const blocking = (game: Game, player: GamePlayer): boolean =>
  stateOf(player).up !== undefined && survival(game) && !player.vitals.dead && shieldInHand(game, player);

const inFront = (player: GamePlayer, from: Vec3): boolean => {
  const [dx, dz] = [from[0] - player.pos[0], from[2] - player.pos[2]];
  const [fx, fz] = forwardFromYaw(player.yaw);
  const d = Math.hypot(dx, dz);
  return d > 0.01 && (dx * fx + dz * fz) / d >= Math.cos(BLOCK_ANGLE);
};

/** One use off what is in a slot, which breaks when used up. */
function wearSlot(game: Game, player: GamePlayer, slots: Slots, i: number): void {
  if (!game.options<{ wear: boolean }>('tools').wear) return;
  const stack = slots[i];
  const uses = stack && usesOf(itemDef(stack.item));
  if (!stack || !uses) return;
  stack.used = (stack.used ?? 0) + 1;
  const name = itemDef(stack.item)!.name.toLowerCase();
  if (stack.used === uses - Math.ceil(uses / 10)) hint(game, player, `Your ${name} will break soon!`);
  if (stack.used < uses) return;
  slots[i] = null;
  hint(game, player, `Your ${name} broke!`);
}

/** A blow stopped just in time shoves the creature that struck it. */
function parry(game: Game, player: GamePlayer, from: Vec3): void {
  const striker = game.entities.find((e) => e.faction === 'hostile' && !e.def.rooted && Math.hypot(e.pos[0] - from[0], e.pos[2] - from[2]) < 0.05);
  if (!striker) return;
  const d = Math.hypot(striker.pos[0] - player.pos[0], striker.pos[2] - player.pos[2]) || 1;
  striker.push = [((striker.pos[0] - player.pos[0]) / d) * 9, ((striker.pos[2] - player.pos[2]) / d) * 9];
  if (striker.onGround) striker.vel[1] = 4;
  hint(game, player, 'Bonk! Great block.');
}

// ---------- telling ----------

const others = (game: Game, player: GamePlayer) => game.players.filter((p) => p !== player);
const look = (game: Game, player: GamePlayer) => ({
  id: player.id,
  worn: survival(game) ? wornIds(game, player).map((id) => id ?? '') : ARMOR_SLOTS.map(() => ''),
  up: blocking(game, player),
});

/** Tells the player what they wear, and the others how that looks, if either has changed. */
function sync(game: Game, player: GamePlayer): void {
  const state = stateOf(player);
  if (survival(game)) {
    const own = JSON.stringify(wornOf(game, player));
    if (own !== state.own) { state.own = own; game.tell('armor:worn', JSON.parse(own), player); }
  } else state.own = '';
  const now = look(game, player);
  const text = JSON.stringify(now);
  if (text === state.look) return;
  state.look = text;
  for (const other of others(game, player)) game.tell('armor:look', now, other);
}

function changed(game: Game, player: GamePlayer): void {
  sendBag(game, player);
  sync(game, player);
}

// ---------- moving ----------

/** Puts on what is in a bag slot. What was worn there goes where it came from. */
registerClientMessage('armor:wear', (game, player, data) => {
  const { from, slot } = object(data);
  if (!survival(game) || player.vitals.dead) return;
  const bag = bagOf(game, player);
  if (!index(from, bag.length)) return;
  const stack = bag[from];
  const kind = stack && itemDef(stack.item)?.armor?.slot;
  if (!stack || !kind || (slot !== undefined && slot !== ARMOR_SLOTS.indexOf(kind))) return;
  const worn = wornOf(game, player);
  const i = ARMOR_SLOTS.indexOf(kind);
  [worn[i], bag[from]] = [stack, worn[i]];
  changed(game, player);
});

/** Takes a piece off: into the bag slot asked for if that is empty or holds one to swap with, or the first free one. */
registerClientMessage('armor:off', (game, player, data) => {
  const { slot, to } = object(data);
  if (!survival(game) || player.vitals.dead || !index(slot, ARMOR_SLOTS.length)) return;
  const worn = wornOf(game, player);
  const piece = worn[slot];
  if (!piece) return;
  const bag = bagOf(game, player);
  const there: Stack | null = index(to, bag.length) ? bag[to] : null;
  if (index(to, bag.length) && (!there || itemDef(there.item)?.armor?.slot === ARMOR_SLOTS[slot])) {
    bag[to] = piece;
    worn[slot] = there;
  } else {
    const free = bag.indexOf(null);
    if (free < 0) { hint(game, player, 'Your bag is too full.'); return; }
    bag[free] = piece;
    worn[slot] = null;
  }
  changed(game, player);
});

registerClientMessage('armor:block', (game, player, data) => {
  const { on, slot } = object(data);
  const state = stateOf(player);
  const was = state.up !== undefined;
  if (on === true && survival(game) && !player.vitals.dead && slot === heldSlot(player) && shieldInHand(game, player)) {
    if (!was) { state.up = game.clock; state.parry = game.clock - state.lowered >= 1; }
  } else if (was) {
    state.up = undefined;
    state.lowered = game.clock;
  }
  sync(game, player);
});

registerSystem({
  id: 'armor',
  playerHurt(game, player, amount, cause, from) {
    if (!survival(game)) return;
    const ids = wornIds(game, player);
    if (UNARMORED.includes(cause)) return cause === 'a long fall' ? softened(amount, fallShare(ids)) : undefined;
    const shield = !!from && blocking(game, player) && inFront(player, from);
    const left = softened(amount, shield ? BLOCK_SHARE : 0, armorShare(ids));
    const worn = wornOf(game, player);
    worn.forEach((_, i) => wearSlot(game, player, worn, i));
    if (shield) {
      const state = stateOf(player);
      if (state.parry && game.clock - state.up! <= PARRY_SECONDS) parry(game, player, from!);
      wearSlot(game, player, bagOf(game, player), heldSlot(player));
      sendBag(game, player);
    }
    game.markDirty();
    return left;
  },
  playerDied(game, player) {
    stateOf(player).up = undefined;
    if (!survival(game) || game.options<{ keepBag: boolean }>('survival').keepBag) return;
    const worn = wornOf(game, player);
    worn.forEach((stack, i) => {
      if (!stack) return;
      dropItem(game, player.pos, stack, { owner: player.name, velocity: [Math.cos(i * 1.6) * 2, 3, Math.sin(i * 1.6) * 2] });
      worn[i] = null;
    });
    game.markDirty();
  },
  playerJoined(game, player) {
    Object.assign(stateOf(player), { own: '', look: '' });
    for (const other of others(game, player)) game.tell('armor:look', look(game, other), player);
  },
  settingsChanged(game, before) {
    if (before.mode !== game.settings.mode) for (const player of game.players) stateOf(player).up = undefined;
  },
  tick(game) {
    for (const player of game.players) {
      // Put away, or broken.
      const state = stateOf(player);
      if (state.up !== undefined && !blocking(game, player)) state.up = undefined;
      sync(game, player);
    }
  },
});
