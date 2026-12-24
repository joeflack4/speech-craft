/**
 * Grids of item slots, for the bag, chests and furnaces. Clicking picks a stack up and clicking again puts it down; the
 * right button picks up half; Shift click sends it across. Nothing moves until the server says so.
 */
import { itemDef, usesOf, type Stack } from '@speech-craft/shared';
import { itemIcon } from './item-icons';

/** `area` names a row of slots, such as 'bag' or 'chest'. */
export interface SlotRef { area: string; index: number }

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

/** One for each window, shared by all its grids, so things can be moved between them. */
export class SlotPicker {
  private picked: (SlotRef & { item: string; half: boolean }) | null = null;

  /** `move` and `quick` ask the server; `redraw` draws the window again. */
  constructor(
    private readonly move: (from: SlotRef, to: SlotRef, half: boolean) => void,
    private readonly quick: (from: SlotRef) => void,
    private readonly redraw: () => void,
  ) {}

  clear(): void { this.picked = null; }
  /** Whether something is being carried from slot to slot. */
  get holding(): boolean { return !!this.picked; }

  /** The slots from `start` to `end` of an area, nine to a row. */
  grid(area: string, slots: readonly (Stack | null)[], start = 0, end = slots.length): HTMLElement {
    const root = document.createElement('div');
    root.className = 'slots';
    root.dataset.area = area;
    for (let index = start; index < end; index++) root.append(this.slot({ area, index }, slots[index] ?? null));
    return root;
  }

  private slot(ref: SlotRef, stack: Stack | null): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    const held = this.picked?.area === ref.area && this.picked.index === ref.index;
    // It may have gone since it was picked up.
    if (held && stack?.item !== this.picked!.item) this.picked = null;
    button.className = `slot${held && this.picked ? (this.picked.half ? ' picked half' : ' picked') : ''}`;
    button.title = slotLabel(stack);
    button.setAttribute('aria-label', button.title);
    button.dataset.index = String(ref.index);
    button.append(...slotContents(stack));
    button.onclick = (e) => this.press(ref, stack, false, e.shiftKey);
    button.oncontextmenu = (e) => { e.preventDefault(); this.press(ref, stack, true, false); };
    return button;
  }

  private press(ref: SlotRef, stack: Stack | null, right: boolean, shift: boolean): void {
    const from = this.picked;
    if (shift && stack) { this.picked = null; this.quick(ref); } else if (from) {
      this.picked = null;
      if (from.area !== ref.area || from.index !== ref.index) this.move({ area: from.area, index: from.index }, ref, from.half);
    } else if (stack) this.picked = { ...ref, item: stack.item, half: right && stack.count > 1 };
    this.redraw();
  }
}
