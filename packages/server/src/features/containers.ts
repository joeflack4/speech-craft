/**
 * Using a workbench, furnace or chest. The server keeps track of who has which one open, decides every move, runs the
 * furnaces and puts the pictures on the chests. Chests and furnaces work in creative too.
 */
import {
  B, BLOCKS, HOTBAR_SLOTS, blockDrops, fuelSeconds, smeltRecipe, turnedTo, type Edit, type Stack, type Vec3,
} from '@speech-craft/shared';
import { CAPS, FULL } from '../caps';
import { FUEL, INPUT, OUTPUT, boxAt, boxKey, boxKind, chestCells, chestsBeside, contentsAt, cook, type BoxKind } from '../containers';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, copySlots, moveSlot, quickMove, sendBag, type Slots } from '../inventory';

/** From the eyes to the middle of the block: to open it, and before it closes by itself. */
const OPEN_REACH = 7;
const KEEP_REACH = 8;

type Station = BoxKind | 'workbench';
interface View { kind: Station; at: Vec3; sent?: string }
type BoxView = View & { kind: BoxKind };
const views = new WeakMap<GamePlayer, View>();

const stationOf = (block: number): Station | undefined => (block === B.workbench ? 'workbench' : boxKind(block));
const near = (game: Game, player: GamePlayer, [x, y, z]: Vec3, reach: number) => {
  const [ex, ey, ez] = game.eyes(player);
  return Math.hypot(x + 0.5 - ex, y + 0.5 - ey, z + 0.5 - ez) <= reach;
};
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);

function close(game: Game, player: GamePlayer): void {
  if (views.delete(player)) game.tell('containers:view', null, player);
}

/** What the player has open, closing it if they may no longer use it. */
function openView(game: Game, player: GamePlayer): View | undefined {
  const view = views.get(player);
  if (!view) return;
  if (!player.vitals.dead && stationOf(game.getBlock(...view.at)) === view.kind && near(game, player, view.at, KEEP_REACH)) return view;
  close(game, player);
}

/** Where the player is crafting, if anywhere. */
export const placeOf = (game: Game, player: GamePlayer): string | undefined => (openView(game, player)?.kind === 'workbench' ? 'workbench' : undefined);

/** The slots of what is open, two chests joined into one. `keep` writes them back. */
function slotsOf(game: Game, view: BoxView): { slots: Slots; keep(slots: Slots): void } {
  const boxes = (view.kind === 'chest' ? chestCells(game.state, view.at) : [view.at]).map((at) => boxAt(game.state, view.kind, at));
  return {
    slots: boxes.flatMap((box) => box.slots),
    keep(slots) {
      let from = 0;
      for (const box of boxes) box.slots.splice(0, box.slots.length, ...slots.slice(from, (from += box.slots.length)));
      game.markDirty();
    },
  };
}

/** Sends what the player is looking at, if it has changed since they were last told. */
function sync(game: Game, player: GamePlayer): void {
  const view = openView(game, player);
  if (!view) return;
  const data: Record<string, unknown> = { kind: view.kind, at: view.at };
  if (view.kind !== 'workbench') {
    data.slots = slotsOf(game, view as BoxView).slots;
    data.bag = bagOf(game, player);
  }
  if (view.kind === 'furnace') {
    const box = boxAt(game.state, 'furnace', view.at);
    const input = box.slots[INPUT];
    data.flame = box.burn ? Math.ceil((box.burn / box.burnMax!) * 20) / 20 : 0;
    data.done = box.progress && input ? Math.floor((box.progress / smeltRecipe(input.item)!.seconds!) * 20) / 20 : 0;
  }
  const text = JSON.stringify(data);
  if (text === view.sent) return;
  // Only the first news of it opens the window: later news may arrive after the player has closed it.
  const opened = view.sent === undefined ? { opened: true } : {};
  view.sent = text;
  // A copy, so that what was sent stays as it was.
  game.tell('containers:view', { ...JSON.parse(text), ...opened }, player);
}
const syncAll = (game: Game) => { for (const player of game.players) sync(game, player); };

/** The chest or furnace a player has open, for the cursor's moves. */
export function openBox(game: Game, player: GamePlayer): { kind: BoxKind; slots: Slots; keep(slots: Slots): void } | undefined {
  const view = openView(game, player);
  return view && view.kind !== 'workbench' ? { kind: view.kind, ...slotsOf(game, view as BoxView) } : undefined;
}
export const syncBoxes = syncAll;

// ---------- moving things ----------

const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const same = (a: Stack | null, b: Stack | null) => a?.item === b?.item && a?.count === b?.count;

/** A furnace only takes what it can bake or burn, and nothing can be put where things come out. */
function fits(before: Slots, after: Slots): boolean {
  const input = after[INPUT];
  const fuel = after[FUEL];
  const was = before[OUTPUT];
  const out = after[OUTPUT];
  return (!input || same(input, before[INPUT]) || !!smeltRecipe(input.item))
    && (!fuel || same(fuel, before[FUEL]) || fuelSeconds(fuel.item) > 0)
    && (!out || (out.item === was?.item && out.count <= was.count));
}

/** Makes a change to copies of the open slots and the bag, and keeps it only if it is allowed. */
function change(game: Game, player: GamePlayer, act: (box: Slots, bag: Slots, kind: BoxKind) => boolean): void {
  const view = openView(game, player);
  if (!view || view.kind === 'workbench') return;
  const open = slotsOf(game, view as BoxView);
  const bag = bagOf(game, player);
  const box = copySlots(open.slots);
  const next = copySlots(bag);
  if (!act(box, next, view.kind)) return;
  if (view.kind === 'furnace' && !fits(open.slots, box)) { hint(game, player, "That doesn't go there."); return; }
  open.keep(box);
  bag.splice(0, bag.length, ...next);
  sendBag(game, player);
  syncAll(game);
}

registerClientMessage('containers:move', (game, player, data) => {
  const { from, to, half } = object(data);
  const a = object(from);
  const b = object(to);
  if (![a.area, b.area].every((area) => area === 'bag' || area === 'box')) return;
  change(game, player, (box, bag) => moveSlot(a.area === 'bag' ? bag : box, a.index as number, b.area === 'bag' ? bag : box, b.index as number, half === true));
});

registerClientMessage('containers:quick', (game, player, data) => {
  const { area, index } = object(object(data).from);
  if ((area !== 'bag' && area !== 'box') || !Number.isInteger(index)) return;
  change(game, player, (box, bag, kind) => {
    const i = index as number;
    if (area === 'box') return quickMove(box, i, bag);
    if (kind === 'chest') return quickMove(bag, i, box);
    const item = bag[i]?.item;
    if (!item) return false;
    const slot = fuelSeconds(item) ? FUEL : smeltRecipe(item) ? INPUT : undefined;
    if (slot !== undefined) return quickMove(bag, i, box, slot, slot + 1);
    // Nothing for the furnace, so between the hotbar and the rest of the bag.
    return i < HOTBAR_SLOTS ? quickMove(bag, i, bag, HOTBAR_SLOTS, bag.length) : quickMove(bag, i, bag, 0, HOTBAR_SLOTS);
  });
});

registerClientMessage('containers:close', (_game, player) => { views.delete(player); });

// ---------- the pictures on chests ----------

/** The item there is most of, or nothing. */
function main(slots: Slots): string | null {
  const counts = new Map<string, number>();
  for (const s of slots) if (s) counts.set(s.item, (counts.get(s.item) ?? 0) + s.count);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function signs(game: Game): Map<string, string> {
  const found = new Map<string, string>();
  for (const [key, box] of Object.entries(game.state.containers)) {
    if (!key.startsWith('chest:')) continue;
    const at = key.slice(6);
    const item = main(box.slots);
    if (item && boxKind(game.getBlock(...(at.split(',').map(Number) as Vec3))) === 'chest') found.set(at, item);
  }
  return found;
}
const shown = (game: Game) => game.scratch('chest-signs', () => ({ now: new Map<string, string>() }));

function updateSigns(game: Game): void {
  const before = shown(game).now;
  const now = signs(game);
  const changed: [string, string | null][] = [...now].filter(([at, item]) => before.get(at) !== item);
  for (const at of before.keys()) if (!now.has(at)) changed.push([at, null]);
  shown(game).now = now;
  if (changed.length) game.tell('containers:signs', changed);
}

registerSystem({
  id: 'containers',
  playerJoined(game, player) {
    updateSigns(game);
    if (shown(game).now.size) game.tell('containers:signs', [...shown(game).now], player);
  },
  playerLeft(_game, player) { views.delete(player); },
  playerDied(game, player) { close(game, player); },
  useBlock(game, player, at) {
    const kind = stationOf(game.getBlock(...at));
    if (!kind || !near(game, player, at, OPEN_REACH)) return;
    if (kind !== 'workbench' && !game.state.containers[boxKey(kind, at)] && Object.keys(game.state.containers).length >= CAPS.boxes) { hint(game, player, FULL.boxes); return; }
    if (kind === 'workbench' && game.settings.mode !== 'survival') { hint(game, player, 'The workbench is for survival. In creative you have every block.'); return; }
    views.set(player, { kind, at: [...at] });
    sync(game, player);
  },
  allowEdit(game, player, [x, y, z, block]: Edit) {
    const at: Vec3 = [x, y, z];
    const previous = game.getBlock(x, y, z);
    // Two chests join into one big one, so a third may not touch them.
    if (boxKind(block) === 'chest' && boxKind(previous) !== 'chest') {
      const beside = chestsBeside(game.state, at);
      if (beside.length > 1 || (beside.length && chestsBeside(game.state, beside[0]).length)) {
        hint(game, player, 'Only two chests can join. Leave a gap.');
        return false;
      }
    }
    if (!boxKind(previous)) return;
    if (boxKind(block) === boxKind(previous)) return false;
    const contents = contentsAt(game.state, at).filter((s) => s !== null);
    if (!contents.length) return;
    // Everything inside has to fit, with the block itself.
    const bag = copySlots(bagOf(game, player));
    const drops = game.settings.mode === 'survival' ? blockDrops(previous) : [];
    if (![...contents, ...drops].every((s) => !addItem(bag, { ...s }))) {
      hint(game, player, `Your bag is too full for what is in the ${boxKind(previous)}. Make room first.`);
      return false;
    }
  },
  edited(game, player, [x, y, z], previous) {
    const kind = boxKind(previous);
    if (!kind) return;
    const contents = contentsAt(game.state, [x, y, z], previous);
    delete game.state.containers[boxKey(kind, [x, y, z])];
    if (contents.some((s) => s)) {
      const bag = bagOf(game, player);
      for (const stack of contents) {
        const left = stack && addItem(bag, stack);
        if (left) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], left);
      }
      sendBag(game, player);
      hint(game, player, `What was in the ${kind} is in your bag.`);
    }
    for (const other of game.players) if (String(views.get(other)?.at) === String([x, y, z])) close(game, other);
  },
  settingsChanged(game, before) {
    if (before.mode === game.settings.mode) return;
    for (const player of game.players) close(game, player);
  },
  tick(game, dt) {
    for (const [key, box] of Object.entries(game.state.containers)) {
      if (!key.startsWith('furnace:')) continue;
      const at = key.slice(8).split(',').map(Number) as Vec3;
      const block = game.getBlock(...at);
      if (boxKind(block) !== 'furnace') continue;
      if (cook(box, dt)) game.markDirty();
      const lit = turnedTo(box.burn! > 0 ? B.furnace_lit : B.furnace, BLOCKS[block].box!.front);
      if (block !== lit) game.state.set(...at, lit);
    }
    syncAll(game);
    updateSigns(game);
  },
});
