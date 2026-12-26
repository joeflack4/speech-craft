/** The list of all blocks in creative, sorted into groups and searched. No DOM. */
import { BLOCKS, type ItemDef } from '@speech-craft/shared';

/** In the order they are shown. A block goes to the first group that takes it, by the name it has in the code. */
const GROUPS: { title: string; takes: RegExp }[] = [
  { title: 'Ground and water', takes: /^(grass|dirt|stone|cobble|sand|snow|mud|moss_grass|litter|soil|water.*|bucket.*)$/ },
  { title: 'Wood and leaves', takes: /(^|_)(log|leaves|needles)$|^planks$/ },
  { title: 'Building', takes: /^(glass|brick|door|ladder|fence|gate|trapdoor)$|_(stairs|slab)$/ },
  { title: 'Wool', takes: /^wool_/ },
  { title: 'Lights', takes: /^(lamp|torch|floor_lamp)$/ },
  { title: 'Workshop and storage', takes: /^(workbench|furnace|chest)$/ },
  { title: 'Furniture', takes: /^(bed|rug|curtains)_|^(wardrobe|chair|bench|table|shelf|picture|clock)$/ },
  { title: 'Ores and metal', takes: /_(ore|block)$/ },
];
const PLANTS = 'Flowers and plants';
const FARM = 'Farming';
const DEFENSE = 'Defense plants';
/** For a block that nobody has sorted yet. */
export const OTHER = 'Other';
const ORDER = [...GROUPS.map((g) => g.title), PLANTS, FARM, DEFENSE, OTHER];

export function groupOf(item: ItemDef): string {
  const kind = BLOCKS[item.block!]?.kind;
  if (kind === 'liquid') return GROUPS[0].title;
  if (kind === 'flower') return PLANTS;
  if (kind === 'crop') return FARM;
  if (kind === 'plant') return DEFENSE;
  return GROUPS.find((g) => g.takes.test(item.id))?.title ?? OTHER;
}

/** Everything that can be placed, group by group. A group with nothing in it is left out. */
export function blockGroups(items: readonly ItemDef[]): { title: string; items: ItemDef[] }[] {
  const blocks = items.filter((i) => i.block !== undefined);
  return ORDER.map((title) => ({ title, items: blocks.filter((i) => groupOf(i) === title) })).filter((g) => g.items.length);
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
/** Whether a name has every word that was typed, or part of one, in any order: "stairs wo" finds Wood Stairs. */
export function matches(name: string, typed: string): boolean {
  const all = plain(name);
  return plain(typed).split(' ').every((word) => all.includes(word));
}

/** Runs `search` when typing has paused, or at once when asked. */
export class Pause {
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly search: () => void, private readonly ms = 500) {}
  typed(): void { this.stop(); this.timer = setTimeout(() => this.now(), this.ms); }
  now(): void { this.stop(); this.search(); }
  stop(): void { clearTimeout(this.timer); this.timer = undefined; }
}
