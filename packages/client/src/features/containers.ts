/** The chest and furnace windows, opening the workbench, and the pictures on chests. */
import * as THREE from 'three';
import { B, BLOCK_LIST, HOTBAR_SLOTS, craftRecipes, fuelItems, type Stack, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { itemIcon } from '../item-icons';
import { note } from '../menu';
import { picture } from '../recipe-book';
import { SlotPicker } from '../slots';
import { putAway } from './cursor';
import { SLOT_HELP, openBag, usableBlocks } from './survival';

interface View { kind: 'chest' | 'furnace' | 'workbench'; at: Vec3; slots: (Stack | null)[]; bag: (Stack | null)[]; flame?: number; done?: number; later?: boolean }

for (const { id, box } of BLOCK_LIST) if (box || id === B.workbench) usableBlocks.add(id);

/** The window of ours that is open: its kind, and for a chest or furnace what is needed to draw it again. */
let open: { kind: View['kind']; panel?: HTMLElement; picker?: SlotPicker; view?: View; drawn?: string } | null = null;

const el = (tag: string, cls = '', ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.className = cls;
  node.append(...children);
  return node;
};
const meter = (cls: string, label: string) => {
  const bar = el('progress', cls) as HTMLProgressElement;
  bar.max = 1;
  bar.setAttribute('aria-label', label);
  return bar;
};

function furnace(picker: SlotPicker, view: View): Node[] {
  const one = (index: number, label: string) => {
    const grid = picker.grid('box', view.slots, index, index + 1);
    grid.classList.add('one');
    grid.setAttribute('aria-label', label);
    return grid;
  };
  const stove = el('div', 'stove',
    el('div', '', one(0, 'To bake'), meter('flame', 'Fire'), one(1, 'Fuel')),
    meter('baking', 'Baking'),
    one(2, 'Ready'));
  const bakes = el('div', 'bakes', ...craftRecipes().filter((r) => r.place === 'furnace')
    .map((r) => el('span', 'pair', picture(Object.keys(r.inputs)[0]), '➜', picture(r.output.item))));
  const burns = el('div', 'bakes', el('span', 'pair', '🔥', ...fuelItems().map((item) => picture(item))));
  return [stove, bakes, burns];
}

function draw(): void {
  const { panel, picker, view } = open ?? {};
  if (!panel || !picker || !view) return;
  const { slots, bag } = view;
  const hotbar = picker.grid('bag', bag, 0, HOTBAR_SLOTS);
  hotbar.classList.add('hotbarrow');
  const top = view.kind === 'chest' ? [picker.grid('box', slots)] : furnace(picker, view);
  panel.replaceChildren(
    el('h2', '', view.kind === 'chest' ? (slots.length > 27 ? 'Big chest' : 'Chest') : 'Furnace'),
    ...top,
    el('h3', '', 'Your bag'), picker.grid('bag', bag, HOTBAR_SLOTS), hotbar,
    note(SLOT_HELP),
  );
  meters(panel, view);
}

function meters(panel: HTMLElement, view: View): void {
  const flame = panel.querySelector<HTMLProgressElement>('.flame');
  const baking = panel.querySelector<HTMLProgressElement>('.baking');
  if (flame) flame.value = view.flame ?? 0;
  if (baking) baking.value = view.done ?? 0;
}

registerServerMessage('containers:view', (game, view: View | null) => {
  if (!view) {
    if (open) game.closePanel();
    return;
  }
  // News of a window that was closed while it was on its way must not bring it back.
  // An older server doesn't mark it, and its windows open as they did.
  if (view.later && open?.kind !== view.kind) return;
  if (view.kind === 'workbench') {
    openBag(game, 'workbench', () => { open = null; game.tell('containers:close'); });
    open = { kind: 'workbench' };
    return;
  }
  if (open?.kind !== view.kind || !open.panel) {
    const panel = el('div', `box ${view.kind}`);
    const picker = new SlotPicker((act) => game.tell('cursor:act', act));
    // Before `open` is set, since this closes any window that was there.
    game.openPanel(panel, () => { open = null; putAway(game); game.tell('containers:close'); });
    open = { kind: view.kind, panel, picker };
  }
  open.view = view;
  const items = JSON.stringify([view.slots, view.bag]);
  // Only the bars moved: leave the buttons be, so that a click is never lost.
  if (items === open.drawn) meters(open.panel!, view);
  else { open.drawn = items; draw(); }
});

// ---------- the pictures on chests ----------

const signs = new Map<string, THREE.Sprite>();

function sign(game: ClientGame, at: string, item: string | null): void {
  const old = signs.get(at);
  if (old) {
    game.scene.remove(old);
    old.material.map?.dispose();
    old.material.dispose();
    signs.delete(at);
  }
  if (!item) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff6dd';
  ctx.beginPath();
  ctx.arc(12, 12, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(itemIcon(item), 4, 4);
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
  const [x, y, z] = at.split(',').map(Number);
  sprite.position.set(x + 0.5, y + 1.32, z + 0.5);
  sprite.scale.setScalar(0.5);
  signs.set(at, sprite);
  game.scene.add(sprite);
}

registerServerMessage('containers:signs', (game, list: [string, string | null][]) => {
  for (const [at, item] of list) sign(game, at, item);
});

registerClientFeature({
  id: 'containers',
  // Survival sends these itself; this is for creative.
  mouse(game, button, down, aim) {
    if (game.settings.mode === 'survival' || button !== 2 || !down || aim.entity || !aim.block) return false;
    if (!usableBlocks.has(game.world.getBlock(...aim.block.block))) return false;
    game.send({ type: 'interact', block: aim.block.block });
    return true;
  },
  key(game, code, down) {
    if (!down || code !== 'KeyE' || !open?.panel) return false;
    game.closePanel();
    return true;
  },
});
