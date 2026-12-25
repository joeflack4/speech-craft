/** Armor on screen: the four slots in the bag, the row of shields, holding up the shield, and what others wear. */
import * as THREE from 'three';
import {
  ARMOR_CAP, ARMOR_SLOTS, B, BLOCK_PACE, SHIELD, armorShare, canOpen, itemDef, type Stack,
} from '@speech-craft/shared';
import { dress, portrait, shieldModel } from '../armor-art';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { itemIcon } from '../item-icons';
import { note } from '../menu';
import { figures, playerHue } from '../remote';
import { bagAddon, bagSlots, held, redrawBag, select, usableBlocks } from './survival';
import { heldThings } from './tools';
import './armor.css';

/** A full row of shields is the most any armor gives. */
const ICONS = 7;
const WHAT = ['Helmet', 'Chest', 'Legs', 'Boots'];

let worn: (Stack | null)[] = ARMOR_SLOTS.map(() => null);
/** What the others wear and whether their shield is up, by player id. */
const looks = new Map<string, { worn: string[]; up: boolean }>();
const dressed = new WeakMap<THREE.Group, { key: string; undress: () => void }>();
/** Your own shield is up. */
let up = false;

const survival = (game: ClientGame) => game.settings.mode === 'survival';
const ids = () => worn.map((s) => s?.item ?? '');
/** Halves of a shield icon: any piece shows at least one. */
const halves = () => (worn.some(Boolean) ? Math.max(1, Math.round((armorShare(ids()) / ARMOR_CAP) * ICONS * 2)) : 0);

function shieldRow(): HTMLElement[] {
  return Array.from({ length: ICONS }, (_, i) => {
    const icon = document.createElement('i');
    const full = halves() - i * 2;
    icon.className = full >= 2 ? 'full' : full === 1 ? 'half' : '';
    return icon;
  });
}

const row = document.createElement('div');
row.id = 'armorrow';
row.setAttribute('role', 'img');
row.hidden = true;
function showRow(game: ClientGame): void {
  row.hidden = !survival(game) || !worn.some(Boolean);
  row.setAttribute('aria-label', `Armor: ${halves() / 2} of ${ICONS} shields`);
  row.replaceChildren(...shieldRow());
}

// ---------- the bag ----------

/** The best piece in the bag for a slot, or -1. */
function best(i: number): number {
  let found = -1;
  let most = 0;
  bagSlots().forEach((s, at) => {
    const armor = s ? itemDef(s.item)?.armor : undefined;
    if (armor?.slot === ARMOR_SLOTS[i] && armor.protection > most) [found, most] = [at, armor.protection];
  });
  return found;
}

bagAddon.section = (game, picker) => {
  const section = document.createElement('div');
  section.id = 'armor';
  const me = portrait(playerHue(game.me.id), ids());
  me.setAttribute('aria-label', 'You');
  const slots = picker.grid('armor', worn);
  slots.querySelectorAll<HTMLButtonElement>('button').forEach((button, i) => {
    const stack = worn[i];
    if (stack) { button.title = `${button.title}. Click then click a bag slot, or Shift click, to take off`; return; }
    const at = best(i);
    button.title = at < 0 ? WHAT[i] : `${WHAT[i]}: click to put on`;
    button.setAttribute('aria-label', button.title);
    const ghost = itemIcon(at < 0 ? `iron_${ARMOR_SLOTS[i]}` : bagSlots()[at]!.item);
    ghost.classList.add('ghost');
    button.append(ghost);
    if (at < 0) return;
    button.classList.add('ready');
    const usual = button.onclick!;
    // One click puts it on, unless something is being carried.
    button.onclick = (e) => (picker.holding ? usual.call(button, e) : game.tell('armor:wear', { from: at, slot: i }));
  });
  const shields = document.createElement('div');
  shields.className = 'shields';
  shields.title = `Armor: ${halves() / 2} of ${ICONS} shields`;
  shields.append(...shieldRow());
  const powers = [
    ids().some((id) => id.startsWith('breezestone_')) && 'Breezestone softens falls.',
    ids().some((id) => id.startsWith('lanternstone_')) && 'Lanternstone makes creatures notice you less.',
  ].filter(Boolean).join(' ');
  const side = document.createElement('div');
  side.append(slots, shields, note(powers || 'Click an empty box, or Shift click armor, to put it on.'));
  section.append(me, side);
  return section;
};
bagAddon.move = (game, from, to) => {
  if (from.area === 'armor') {
    if (to.area === 'bag') game.tell('armor:off', { slot: from.index, to: to.index });
  } else if (to.area === 'armor') {
    const stack = bagSlots()[from.index];
    if (stack && itemDef(stack.item)?.armor?.slot === ARMOR_SLOTS[to.index]) game.tell('armor:wear', { from: from.index, slot: to.index });
    else game.hint("That doesn't go there.");
  } else return false;
  return true;
};
bagAddon.quick = (game, from) => {
  if (from.area === 'armor') game.tell('armor:off', { slot: from.index });
  else if (itemDef(bagSlots()[from.index]?.item ?? '')?.armor) game.tell('armor:wear', { from: from.index });
  else return false;
  return true;
};

registerServerMessage('armor:worn', (game, slots: (Stack | null)[]) => {
  worn = slots;
  showRow(game);
  redrawBag(game);
});
registerServerMessage('armor:look', (_game, data) => { looks.set(data.id, { worn: data.worn, up: data.up }); });

// ---------- the shield ----------

function lower(game: ClientGame): void {
  if (!up) return;
  up = false;
  game.tell('armor:block', { on: false });
}
let release = false;
addEventListener('mouseup', (e) => { if (e.button === 2) release = true; });

heldThings.set(SHIELD, {
  make: shieldModel,
  own(arm, item) {
    arm.position.set(up ? 0.01 : 0.23, -0.2, up ? -0.32 : -0.34);
    arm.rotation.set(0, 0, 0);
    item.position.set(0, 0, 0);
    item.rotation.set(0, up ? 0 : -0.7, 0);
    item.scale.setScalar(up ? 0.36 : 0.24);
  },
  other(id, hand, item) {
    const raised = !!looks.get(id)?.up;
    hand.rotation.x = 0;
    hand.position.set(raised ? 0.1 : 0.45, raised ? 0.78 : 0.68, raised ? -0.48 : -0.04);
    item.position.set(0, 0, 0);
    item.rotation.set(0, raised ? 0 : -1.25, 0);
    item.scale.setScalar(1);
  },
});

/** Dresses the other players' figures in what they are said to wear. */
function dressOthers(): void {
  for (const [id, figure] of figures) {
    const pieces = looks.get(id)?.worn ?? [];
    const key = pieces.join();
    const now = dressed.get(figure.body);
    if (now?.key === key) continue;
    now?.undress();
    dressed.set(figure.body, { key, undress: dress(figure, pieces) });
  }
}

registerClientFeature({
  id: 'armor',
  entered(game) {
    document.getElementById('vitals')!.append(row);
    showRow(game);
  },
  settingsChanged(game) {
    if (!survival(game)) lower(game);
    showRow(game);
  },
  frame(game) {
    if (up && (release || !survival(game) || game.menuOpen || game.panelOpen || game.me.vitals.dead || held(game)?.item !== SHIELD)) lower(game);
    release = false;
    game.player.pace = up ? BLOCK_PACE : 1;
    dressOthers();
  },
  mouse(game, button, down, aim) {
    if (button !== 2 || !survival(game)) return false;
    if (!down) { lower(game); return false; }
    if (held(game)?.item !== SHIELD) return false;
    // A right click still uses doors, chests and friendly things.
    const aimed = aim.block ? game.world.getBlock(...aim.block.block) : B.air;
    if (aim.entity ? aim.entity.faction !== 'hostile' : usableBlocks.has(aimed) || canOpen(aimed)) return false;
    up = true;
    release = false;
    game.tell('armor:block', { on: true, slot: select(game) });
    return true;
  },
  died() { up = false; },
});
