/**
 * Grids of item slots, for the bag, chests, furnaces and gear, worked as in Minecraft: left click takes or puts a whole
 * stack, right click half or one, a drag shares, Shift click sends across, a double click gathers, 1 to 9 swap with the
 * hotbar and Q throws down. Nothing moves until the server says so; see server/src/features/cursor.ts.
 */
import { itemDef, usesOf, type Stack } from '@speech-craft/shared';
import { itemIcon } from './item-icons';
import { itemLabel, pointer, setLabel } from './label';

/** `area` names a row of slots, such as 'bag' or 'chest'. */
export interface SlotRef { area: string; index: number }

/** What is asked of the server. */
export type SlotAct =
  | ({ do: 'click'; button: 0 | 2 } & SlotRef)
  | ({ do: 'shift' | 'gather' } & SlotRef)
  | ({ do: 'swap'; hotbar: number } & SlotRef)
  | ({ do: 'drop'; all: boolean } & SlotRef)
  | { do: 'drag'; button: 0 | 2; slots: SlotRef[] }
  | { do: 'outside'; button: 0 | 2 };

/** The stack on the cursor, as the server last said. */
export const carried: { stack: Stack | null } = { stack: null };
/** Two clicks on one slot this close together gather. */
const DOUBLE_MS = 250;

/** What a slot or hotbar square shows: the picture, how many, and how worn a tool is. */
export function slotContents(stack: Stack | null): Node[] {
  if (!stack) return [];
  const out: Node[] = [itemIcon(stack.item)];
  if (stack.count > 1) {
    const count = document.createElement('em');
    count.textContent = String(stack.count);
    out.push(count);
  }
  const uses = usesOf(itemDef(stack.item));
  if (uses && stack.used) {
    const wear = document.createElement('u');
    wear.style.width = `${Math.max(8, 80 * (1 - stack.used / uses))}%`;
    if (uses - stack.used <= Math.ceil(uses / 10)) wear.className = 'low';
    out.push(wear);
  }
  return out;
}

export function slotLabel(stack: Stack | null): string {
  if (!stack) return 'Empty';
  const name = itemDef(stack.item)?.name ?? stack.item;
  return stack.count > 1 ? `${name}, ${stack.count}` : name;
}

const key = (ref: SlotRef) => `${ref.area}:${ref.index}`;
/** What each slot on screen is, and whose. */
const known = new WeakMap<Element, { ref: SlotRef; picker: SlotPicker; easy?: () => void }>();

/** The button held down on a slot: sharing out what is carried, or sending across whatever is passed over. */
let drag: { picker: SlotPicker; button: 0 | 2; refs: SlotRef[] } | null = null;
let sweep: { picker: SlotPicker; done: Set<string> } | null = null;
let last = { key: '', at: 0 };

addEventListener('mouseup', () => {
  sweep = null;
  if (!drag) return;
  const { picker, button, refs } = drag;
  drag = null;
  document.querySelectorAll('.slot.dragged').forEach((el) => el.classList.remove('dragged'));
  picker.send(refs.length > 1 ? { do: 'drag', button, slots: refs } : { do: 'click', button, ...refs[0] });
});

/** A click outside the window throws down what is carried. */
addEventListener('mousedown', (e) => {
  const panel = e.target as HTMLElement;
  if (panel.id !== 'panel' || (e.button !== 0 && e.button !== 2)) return;
  const slot = panel.querySelector('.slot[data-index]');
  if (slot) known.get(slot)?.picker.send({ do: 'outside', button: e.button });
});

/** The slot under the pointer, or else the one the keyboard is on. */
function pointed(): { ref: SlotRef; picker: SlotPicker } | undefined {
  const under = pointer.x < 0 ? null : document.elementFromPoint(pointer.x, pointer.y)?.closest('.slot');
  return known.get(under ?? document.activeElement ?? document.body);
}

/** 1 to 9 and Q over a slot. `code` is a key's, with "Ctrl+" before it if Ctrl is down. True if it was used. */
export function slotKey(code: string): boolean {
  const at = pointed();
  if (!at) return false;
  const digit = /^Digit([1-9])$/.exec(code);
  if (digit) at.picker.send({ do: 'swap', hotbar: Number(digit[1]) - 1, ...at.ref });
  else if (code === 'KeyQ' || code === 'Ctrl+KeyQ') at.picker.send({ do: 'drop', all: code !== 'KeyQ', ...at.ref });
  else return false;
  return true;
}

/** One for each window, shared by all its grids. */
export class SlotPicker {
  /** `send` asks the server. */
  constructor(readonly send: (act: SlotAct) => void) {}

  /** The slots from `start` to `end` of an area, nine to a row. */
  grid(area: string, slots: readonly (Stack | null)[], start = 0, end = slots.length): HTMLElement {
    const root = document.createElement('div');
    root.className = 'slots';
    root.dataset.area = area;
    for (let index = start; index < end; index++) root.append(this.slot({ area, index }, slots[index] ?? null));
    return root;
  }

  /** What a plain left click on a slot does instead, when nothing is carried. */
  easy(button: Element, act: () => void): void { known.get(button)!.easy = act; }

  private slot(ref: SlotRef, stack: Stack | null): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `slot${drag?.refs.some((r) => key(r) === key(ref)) ? ' dragged' : ''}`;
    button.setAttribute('aria-label', slotLabel(stack));
    if (stack) setLabel(button, () => itemLabel(stack));
    button.dataset.index = String(ref.index);
    button.append(...slotContents(stack));
    known.set(button, { ref, picker: this });
    button.onmousedown = (e) => { e.preventDefault(); this.down(button, ref, e); };
    button.onmouseenter = (e) => this.enter(button, ref, e);
    // The mouse is dealt with above: this is Enter or Space on a slot.
    button.onclick = (e) => {
      if (e.detail) return;
      const { easy } = known.get(button)!;
      if (e.shiftKey) this.send({ do: 'shift', ...ref });
      else if (easy && !carried.stack) easy();
      else this.send({ do: 'click', button: 0, ...ref });
    };
    button.oncontextmenu = (e) => e.preventDefault();
    return button;
  }

  private down(button: Element, ref: SlotRef, e: MouseEvent): void {
    if ((e.button !== 0 && e.button !== 2) || drag) return;
    if (e.shiftKey) {
      sweep = { picker: this, done: new Set([key(ref)]) };
      this.send({ do: 'shift', ...ref });
      return;
    }
    const twice = e.button === 0 && last.key === key(ref) && e.timeStamp - last.at < DOUBLE_MS;
    last = { key: e.button === 0 && !twice ? key(ref) : '', at: e.timeStamp };
    if (twice) { this.send({ do: 'gather', ...ref }); return; }
    const { easy } = known.get(button)!;
    // With something carried it waits for the button to come up, in case this is a drag.
    if (carried.stack) drag = { picker: this, button: e.button, refs: [ref] };
    else if (e.button === 0 && easy) easy();
    else this.send({ do: 'click', button: e.button, ...ref });
  }

  private enter(button: Element, ref: SlotRef, e: MouseEvent): void {
    // The button came up somewhere that never told us.
    if (!e.buttons) return;
    if (drag?.picker === this && !drag.refs.some((r) => key(r) === key(ref))) {
      drag.refs.push(ref);
      button.classList.add('dragged');
      document.querySelectorAll(`.slot`).forEach((el) => { const at = known.get(el); if (at && key(at.ref) === key(drag!.refs[0])) el.classList.add('dragged'); });
    } else if (sweep?.picker === this && !sweep.done.has(key(ref))) {
      sweep.done.add(key(ref));
      this.send({ do: 'shift', ...ref });
    }
  }
}
