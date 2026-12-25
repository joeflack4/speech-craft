/** Pip's things and hearts on screen: its part of the bag, its hearts by yours, what it wears, and its menu section. */
import {
  ARMOR_MATERIALS, ARMOR_SLOTS, PIP_HURT, PIP_SLOTS, allItems, pipCarries, type PipSlot, type Stack,
} from '@speech-craft/shared';
import type { Avatar } from '../avatar';
import { registerClientFeature, registerMenuSection, registerServerMessage, type ClientGame } from '../hooks';
import { itemIcon } from '../item-icons';
import { buttonControl, choiceControl, para, settingControls, withInfo } from '../menu';
import { wearOn } from '../pip-wear';
import type { SlotPicker } from '../slots';
import { icons } from '../vitals';
import { pipAvatar, pipFighting } from './pip';
import { bagAddon, bagSlots, redrawBag } from './survival';
import './pip-gear.css';

interface Own { slots: (Stack | null)[]; dress: string[] | null; hp: number; max: number; asleep: boolean; hurt: boolean }
const none = (): Own => ({ slots: PIP_SLOTS.map(() => null), dress: null, hp: 1, max: 1, asleep: false, hurt: false });
let own = none();
/** What each player's Pip wears and whether it sleeps, by player id. */
const wears = new Map<string, { gear: string[]; asleep: boolean }>();
const dressed = new WeakMap<Avatar, { key: string; undress: () => void }>();
const BARE = PIP_SLOTS.map(() => '').join();

const survival = (game: ClientGame) => game.settings.mode === 'survival';
const WHAT: Record<PipSlot, string> = { weapon: "Pip's sword", tool: "Pip's tool", helmet: "Pip's helmet", chest: "Pip's breastplate", legs: "Pip's leg guards", boots: "Pip's boots" };
const GHOSTS: Record<PipSlot, string> = { weapon: 'iron_sword', tool: 'iron_pickaxe', helmet: 'iron_helmet', chest: 'iron_chest', legs: 'iron_legs', boots: 'iron_boots' };

// ---------- hearts ----------

const hearts = document.createElement('div');
hearts.id = 'piphearts';
hearts.setAttribute('role', 'img');
hearts.hidden = true;

function heartRow(): HTMLElement[] {
  return icons(own.hp, own.max).map((full) => {
    const icon = document.createElement('i');
    icon.className = full === 1 ? 'full' : full ? 'half' : '';
    return icon;
  });
}
const health = () => (own.asleep ? 'Pip is asleep' : `Pip's health: ${own.hp} of ${own.max}`);
let drawn = '';
function showHearts(game: ClientGame): void {
  hearts.hidden = !own.hurt || !survival(game) || (own.hp >= own.max && !own.asleep && !pipFighting(game.me.id));
  const now = `${own.hp} ${own.asleep}`;
  if (hearts.hidden || now === drawn) return;
  drawn = now;
  const name = document.createElement('b');
  name.textContent = own.asleep ? 'Pip zzz' : 'Pip';
  hearts.setAttribute('aria-label', health());
  hearts.replaceChildren(name, ...heartRow());
}

// ---------- the bag ----------

/** The first thing in the bag that fits, or -1. */
const fitting = (slot: PipSlot) => bagSlots().findIndex((s) => !!s && pipCarries(slot, s.item));

function section(game: ClientGame, picker: SlotPicker): HTMLElement {
  const root = document.createElement('div');
  root.id = 'pipgear';
  const title = document.createElement('b');
  title.textContent = 'Pip';
  const slots = picker.grid('pip', own.slots);
  slots.querySelectorAll<HTMLButtonElement>('button').forEach((button, i) => {
    const slot = PIP_SLOTS[i];
    const stack = own.slots[i];
    button.title = stack ? `${WHAT[slot]}: ${button.title}. Shift click to take back` : fitting(slot) < 0 ? WHAT[slot] : `${WHAT[slot]}: click to give`;
    button.setAttribute('aria-label', button.title);
    if (stack) return;
    const at = fitting(slot);
    const ghost = itemIcon(at < 0 ? GHOSTS[slot] : bagSlots()[at]!.item);
    ghost.classList.add('ghost');
    button.append(ghost);
    if (at < 0) return;
    button.classList.add('ready');
    const usual = button.onclick!;
    button.onclick = (e) => (picker.holding ? usual.call(button, e) : game.tell('pip:give', { from: at, slot: i }));
  });
  root.append(title, slots);
  if (own.hurt) {
    const row = document.createElement('div');
    row.className = 'piphealth';
    row.title = health();
    row.append(...heartRow());
    const side = document.createElement('div');
    side.append(row);
    if (own.hp < own.max || own.asleep) side.append(buttonControl('Feed Pip', () => game.tell('pip:feed')));
    root.append(side);
  }
  return root;
}

// Beside what is already in the bag window, such as armor, which hears of anything that isn't Pip's.
const before = { ...bagAddon };
bagAddon.section = (game, picker) => {
  const both = document.createElement('div');
  if (before.section) both.append(before.section(game, picker));
  both.append(section(game, picker));
  return both;
};
bagAddon.move = (game, from, to) => {
  if (from.area === 'pip') {
    if (to.area === 'bag') game.tell('pip:take', { slot: from.index, to: to.index });
  } else if (to.area === 'pip') {
    const stack = bagSlots()[from.index];
    if (from.area === 'bag' && stack && pipCarries(PIP_SLOTS[to.index], stack.item)) game.tell('pip:give', { from: from.index, slot: to.index });
    else game.hint("That doesn't go there.");
  } else return before.move?.(game, from, to) ?? false;
  return true;
};
bagAddon.quick = (game, from) => {
  if (from.area !== 'pip') return before.quick?.(game, from) ?? false;
  game.tell('pip:take', { slot: from.index });
  return true;
};

// ---------- the menu ----------

/** In creative, the lists show what Pip has on. */
const dressers: (() => void)[] = [];
function dresser(game: ClientGame, label: string, slots: number[], options: { id: string; label: string }[], item: (option: string, slot: number) => string): HTMLElement {
  const control = choiceControl(label, '', [{ id: '', label: 'Nothing' }, ...options], (option) => {
    for (const slot of slots) game.tell('pip:dress', { slot, item: option && item(option, slot) });
  });
  const select = control.querySelector('select')!;
  const show = () => { select.value = options.find((o) => item(o.id, slots[0]) === own.dress?.[slots[0]])?.id ?? ''; };
  dressers.push(show);
  show();
  return control;
}

registerMenuSection({
  id: 'pip', title: 'Pip', order: 45,
  render(root, game) {
    dressers.length = 0;
    root.append(...settingControls(game, PIP_HURT).map((control) => withInfo(control, 'Pip getting hurt', () => [
      para('**Off:** Pip is always safe. Creatures leave it alone.'),
      para('**On:** in survival, Pip has hearts. Creatures may go for Pip, so it can draw them away from you. Out of hearts, Pip curls up and sleeps for a little while. It can still talk and build. Nothing is lost.'),
      para('Food wakes it at once. Say "have a snack", or open your bag.'),
    ])));
    if (survival(game)) return;
    const items = (slot: PipSlot) => allItems().filter((i) => pipCarries(slot, i.id)).map((i) => ({ id: i.id, label: i.name }));
    const same = (id: string) => id;
    root.append(
      dresser(game, "Pip's sword", [0], items('weapon'), same),
      dresser(game, "Pip's tool", [1], items('tool'), same),
      dresser(game, "Pip's armor", ARMOR_SLOTS.map((_, i) => i + 2), ARMOR_MATERIALS.map((m) => ({ id: m.id, label: m.name })), (material, slot) => `${material}_${PIP_SLOTS[slot]}`),
    );
  },
});

// ---------- the server's news ----------

registerServerMessage('pip:own', (game, data: Own) => {
  own = data;
  drawn = '';
  showHearts(game);
  for (const show of dressers) show();
  redrawBag(game);
});
registerServerMessage('pip:wears', (_game, data: { id: string; gear: string[]; asleep: boolean }) => { wears.set(data.id, data); });

registerClientFeature({
  id: 'pip-gear',
  entered(game) {
    own = none();
    wears.clear();
    drawn = '';
    document.getElementById('vitals')!.append(hearts);
  },
  settingsChanged: showHearts,
  frame(game) {
    showHearts(game);
    const brave = survival(game) && game.options<{ on: boolean }>(PIP_HURT).on;
    for (const [id, { gear, asleep }] of wears) {
      const pip = pipAvatar(id, game.me.id);
      if (!pip) continue;
      pip.asleep = asleep;
      pip.brave = brave;
      const key = gear.join();
      const now = dressed.get(pip);
      if ((now?.key ?? BARE) === key) continue;
      now?.undress();
      dressed.set(pip, { key, undress: wearOn(pip, gear) });
      // Another player's is drawn with the creatures, so it is looked over afresh.
      if (id !== game.me.id) { game.batch.remove(pip.root); game.batch.add(pip.root); }
    }
  },
});
