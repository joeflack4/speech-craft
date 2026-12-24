/** Survival on screen: the hotbar with your things, digging that takes a while, the bag and crafting. */
import { B, BAG_SLOTS, HOTBAR_SLOTS, bookRecipes, canOpen, digSeconds, facingFromYaw, itemDef, knowsRecipe, placement, raycast, type Stack, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type Aim, type ClientGame } from '../hooks';
import { note } from '../menu';
import { recipeBook } from '../recipe-book';
import { SlotPicker, slotContents, slotLabel, type SlotRef } from '../slots';
import './survival.css';

/** Right clicking one of these sends 'interact' instead of placing against it. Add a block that does something. */
export const usableBlocks = new Set<number>();
/** What another feature adds to the bag window, such as armor slots. `move` and `quick` say true if it was theirs. */
export const bagAddon: {
  section?(game: ClientGame, picker: SlotPicker): Node;
  move?(game: ClientGame, from: SlotRef, to: SlotRef): boolean;
  quick?(game: ClientGame, from: SlotRef): boolean;
} = {};

let bag: (Stack | null)[] = Array.from({ length: BAG_SLOTS }, () => null);
/** The bag window while it is open. */
let panel: HTMLElement | null = null;
let picker: SlotPicker | null = null;
/** Every item this player has held, and recipes that are new to their book. */
let seen: Set<string> | undefined;
const fresh = new Set<string>();
/** Where the bag window is crafting, such as 'workbench'. */
let place: string | undefined;
let dig: { block: Vec3; started: number; seconds: number } | null = null;
let digging = false;
let sentSlot = -1;
let noFlyHint = 0;

const meter = document.createElement('progress');
meter.id = 'dig';
meter.max = 1;
meter.hidden = true;
meter.setAttribute('aria-label', 'Digging');

const survival = (game: ClientGame) => game.settings.mode === 'survival';
export const bagIsOpen = () => !!panel && panel.isConnected && !panel.closest('[hidden]');
export const bagCount = (item: string) => bag.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
export const bagHasThings = () => bag.some(Boolean);
export const held = (game: ClientGame) => bag[game.selectedSlot];
export const bagSlots = (): readonly (Stack | null)[] => bag;

/** Tells the server which slot is in hand, before doing something with it. */
export function select(game: ClientGame): number {
  if (sentSlot !== game.selectedSlot) { sentSlot = game.selectedSlot; game.tell('survival:select', { slot: sentSlot }); }
  return sentSlot;
}

function stopDigging(): void {
  digging = false;
  dig = null;
  meter.hidden = true;
}
addEventListener('mouseup', (e) => { if (e.button === 0) stopDigging(); });

export function redrawBag(game: ClientGame): void {
  if (!panel || !picker) return;
  const heading = document.createElement('h2');
  heading.textContent = place === 'workbench' ? 'Workbench' : 'Your bag';
  const hotbar = picker.grid('bag', bag, 0, HOTBAR_SLOTS);
  hotbar.classList.add('hotbarrow');
  const title = document.createElement('h3');
  title.textContent = 'Recipe book';
  const list = recipeBook({
    recipes: bookRecipes(game.settings).filter((r) => knowsRecipe(r, seen ?? new Set())),
    have: bagCount, place, fresh,
    craft: (id, all) => game.tell('survival:craft', { id, all }),
  });
  const scroll = panel.querySelector('.recipes')?.scrollTop ?? 0;
  panel.replaceChildren(
    heading, ...(bagAddon.section ? [bagAddon.section(game, picker)] : []), picker.grid('bag', bag, HOTBAR_SLOTS), hotbar, note('Click to pick up and put down. Right click takes half. Shift click moves it across.'),
    title, list, note('Click a picture to make one. Shift click makes lots.'),
  );
  list.scrollTop = scroll;
}

export function openBag(game: ClientGame, at?: string, closed?: () => void): void {
  stopDigging();
  if (panel) game.closePanel();
  place = at;
  panel = document.createElement('div');
  panel.id = 'bag';
  picker = new SlotPicker(
    (from, to, half) => { if (!bagAddon.move?.(game, from, to)) game.tell('survival:move', { from, to, half }); },
    (from) => { if (!bagAddon.quick?.(game, from)) game.tell('survival:quick', { index: from.index }); },
    () => redrawBag(game),
  );
  game.openPanel(panel, () => { panel = null; picker = null; fresh.clear(); closed?.(); });
  redrawBag(game);
}

registerServerMessage('survival:bag', (game, data) => {
  bag = data.slots;
  const before = seen;
  const now = new Set<string>(data.seen);
  seen = now;
  // Not on arriving, when everything already known would count as new.
  const found = before ? bookRecipes(game.settings).filter((r) => knowsRecipe(r, now) && !knowsRecipe(r, before)) : [];
  for (const r of found) fresh.add(r.id);
  if (found.length) game.hint('⭐ New in your recipe book! Press Tab.', 5);
  game.redrawHotbar();
  redrawBag(game);
});
registerServerMessage('survival:hint', (game, text: string) => game.hint(text, 3));

/** The left button is down: get on with whatever is under the crosshair. */
function keepDigging(game: ClientGame): void {
  if (!digging || game.panelOpen || game.menuOpen || game.me.vitals.dead) { stopDigging(); return; }
  const hit = raycast(game.world, game.player.eye, game.player.direction, 6, false);
  const block = hit && hit.block[1] > 1 ? hit.block : null;
  const stack = held(game);
  const seconds = block ? digSeconds(game.world.getBlock(...block), stack ? itemDef(stack.item) : undefined) : Infinity;
  if (!block || !Number.isFinite(seconds)) { dig = null; meter.hidden = true; return; }
  // Starts again on another block, or with something else in hand.
  if (!dig || dig.block.some((v, i) => v !== block[i]) || sentSlot !== game.selectedSlot || dig.seconds !== seconds) {
    sentSlot = game.selectedSlot;
    dig = { block, started: performance.now(), seconds };
    game.tell('survival:dig', { block, slot: sentSlot });
  }
  const done = (performance.now() - dig.started) / 1000 / seconds;
  meter.hidden = seconds < 0.3;
  meter.value = Math.min(1, done);
  if (done < 1) return;
  game.edit([...dig.block, B.air]);
  dig = null;
  meter.hidden = true;
}

function use(game: ClientGame, aim: Aim): void {
  const aimed = aim.block ? game.world.getBlock(...aim.block.block) : B.air;
  if (aim.block && (usableBlocks.has(aimed) || canOpen(aimed))) { game.send({ type: 'interact', block: aim.block.block }); return; }
  const stack = held(game);
  const item = stack ? itemDef(stack.item) : undefined;
  if (item?.tool?.kind === 'hoe' && aim.block && (aimed === B.grass || aimed === B.dirt)) { select(game); game.tell('farming:till', { block: aim.block.block }); return; }
  if (item?.food) { game.tell('survival:eat', { slot: select(game) }); return; }
  if (!aim.block || item?.block === undefined) return;
  const edits = placement((x, y, z) => game.world.getBlock(x, y, z), item.block, facingFromYaw(game.player.yaw), aim.block);
  if (typeof edits === 'string') { if (edits) game.hint(edits); return; }
  if (game.player.blockedBy(edits)) return;
  select(game);
  // The server adds the top of a door.
  game.edit(edits[0]);
}

registerClientFeature({
  id: 'survival',
  entered(game) {
    document.getElementById('hud')!.append(meter);
    sentSlot = -1;
    game.redrawHotbar();
  },
  hotbar(game) {
    if (!survival(game)) return null;
    return bag.slice(0, HOTBAR_SLOTS).map((stack) => ({
      name: stack ? slotLabel(stack) : 'Empty', block: (stack && itemDef(stack.item)?.block) || B.air, contents: slotContents(stack),
    }));
  },
  settingsChanged(game) {
    if (!survival(game)) {
      stopDigging();
      if (bagIsOpen()) game.closePanel();
    }
    sentSlot = -1;
    game.redrawHotbar();
  },
  frame(game) {
    if (!survival(game)) return;
    if (game.player.flying) {
      game.player.flying = false;
      if (performance.now() > noFlyHint) game.hint("You can't fly in survival.");
      noFlyHint = performance.now() + 500;
    }
    if (digging) keepDigging(game);
  },
  key(game, code, down) {
    if (!down || !survival(game)) return false;
    if (code === 'KeyF') { game.hint("You can't fly in survival."); return true; }
    if (code !== 'KeyE') return false;
    if (bagIsOpen()) game.closePanel();
    else if (!game.panelOpen) openBag(game);
    return true;
  },
  mouse(game, button, down, aim) {
    if (!survival(game)) return false;
    if (!down) { if (button === 0) stopDigging(); return false; }
    // Hitting and using creatures works as usual, with what is in hand.
    if (aim.entity) { select(game); return false; }
    if (button === 0) { digging = true; keepDigging(game); } else if (button === 2) use(game, aim);
    return true;
  },
  died() { stopDigging(); },
});
