/**
 * The one label for items, shown at once beside the pointer: a name, then short useful lines. Give an element one with
 * `setLabel`; keep its `aria-label` too, for screen readers. Other features add lines, or colour a name, through
 * `labelExtras`.
 */
import { itemDef, usesOf, type Stack } from '@speech-craft/shared';
import { lettering } from './label-font';
import './label.css';

export interface Label {
  name: string;
  /** A CSS colour for the name, such as an upgraded tool's. */
  colour?: string;
  lines: string[];
}

/** Changes a stack's label: add a line, rename it or colour the name. */
export const labelExtras: ((label: Label, stack: Stack) => void)[] = [];

export function itemLabel(stack: Stack): Label {
  const item = itemDef(stack.item);
  const label: Label = { name: item?.name ?? stack.item, lines: [] };
  const uses = usesOf(item);
  const { food, tool, armor } = item ?? {};
  if (food) label.lines.push(`Food: +${food} hunger`);
  if (tool) {
    label.lines.push(`Damage: ${tool.damage}`);
    if (tool.speed > 1 && tool.kind !== 'sword') label.lines.push(`Digs ${tool.speed}× faster`);
    if (tool.extraFinds) label.lines.push('Sometimes finds one more');
    if (tool.nightDamage) label.lines.push(`+${tool.nightDamage} damage at night`);
  }
  if (armor) label.lines.push(`Armor: +${armor.protection}`);
  if (uses) label.lines.push(`Uses left: ${uses - (stack.used ?? 0)} of ${uses}`);
  for (const extra of labelExtras) extra(label, stack);
  return label;
}

const labels = new WeakMap<Element, () => Label>();
export function setLabel(el: Element, label: () => Label): void {
  labels.set(el, label);
  el.setAttribute('data-label', '');
}

/** Where the pointer is. Off the page until it has moved. */
export const pointer = { x: -1, y: -1 };
/** Says when no label should be in the way, such as while a stack is carried. */
export const quiet = { when: (): boolean => false };

const box = document.createElement('div');
box.id = 'itemlabel';
box.setAttribute('role', 'tooltip');
box.hidden = true;
let shown = '';
/** The element the keyboard is on, while that is what is being used. */
let focused: Element | null = null;

function show(el: Element, x: number, y: number): void {
  const label = labels.get(el)!();
  const text = JSON.stringify(label);
  if (text !== shown) {
    shown = text;
    const name = document.createElement('b');
    const art = lettering(label.name);
    const words = document.createElement('span');
    words.textContent = label.name;
    if (art) words.className = 'spoken';
    name.append(words, ...(art ? [art] : []));
    name.style.color = label.colour ?? '';
    box.replaceChildren(name, ...label.lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }
  if (!box.isConnected) document.body.append(box);
  box.hidden = false;
  const { width, height } = box.getBoundingClientRect();
  // Beside the pointer, on the other side of it near an edge, and never off the screen.
  const left = x + 16 + width > innerWidth - 4 ? x - width - 12 : x + 16;
  const top = y + 16 + height > innerHeight - 4 ? y - height - 8 : y + 16;
  box.style.left = `${Math.max(4, Math.min(innerWidth - width - 4, left))}px`;
  box.style.top = `${Math.max(4, Math.min(innerHeight - height - 4, top))}px`;
}

const hide = () => { box.hidden = true; };

/** Looks at what is under the pointer now, which may have changed without it moving. */
function look(): void {
  if (document.pointerLockElement || quiet.when()) return hide();
  if (focused) {
    if (!focused.isConnected || !focused.getClientRects().length) { focused = null; return hide(); }
    const r = focused.getBoundingClientRect();
    return show(focused, r.right - 16, r.bottom - 16);
  }
  const el = pointer.x < 0 ? null : document.elementFromPoint(pointer.x, pointer.y)?.closest('[data-label]');
  if (el && labels.has(el)) show(el, pointer.x, pointer.y);
  else hide();
}

addEventListener('pointermove', (e) => {
  if (document.pointerLockElement) return;
  Object.assign(pointer, { x: e.clientX, y: e.clientY });
  focused = null;
  look();
}, true);
document.addEventListener('pointerleave', () => { pointer.x = -1; look(); });
addEventListener('focusin', (e) => {
  const el = e.target as Element;
  focused = labels.has(el) && el.matches(':focus-visible') ? el : null;
  look();
});
addEventListener('focusout', () => { focused = null; look(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { focused = null; hide(); } }, true);
(function watch() {
  requestAnimationFrame(watch);
  look();
})();
