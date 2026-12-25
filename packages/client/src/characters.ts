/** The characters somebody has made, kept in this browser: up to five, and which one they are. No DOM. */
import { MAX_NAME, STARTER, cleanText, readLook, writeLook, type Look } from '@speech-craft/shared';

export interface Character { name: string; look: Look }
export const MOST_CHARACTERS = 5;
const KEY = 'speech-craft-characters';
/** What the server calls somebody without a name, so their bag is under this too. */
const NAMELESS = 'Builder';

/** One of these is what a new player begins as. */
export const STARTERS: Look[] = [
  STARTER,
  { ...STARTER, skin: 8, hair: 9, hairColour: 0, eyes: 1, outfit: 8, colour: 9, second: 0, shoes: 12 },
  { ...STARTER, skin: 1, hair: 4, hairColour: 4, eyes: 2, eyeColour: 3, cheeks: 2, outfit: 4, colour: 10, second: 0, shoes: 12 },
  { ...STARTER, skin: 5, hair: 2, hairColour: 0, eyes: 0, outfit: 1, colour: 2, second: 6, shoes: 15 },
  { ...STARTER, skin: 2, hair: 0, hairColour: 6, eyes: 5, eyeColour: 4, outfit: 6, colour: 0, second: 6, shoes: 12 },
  { ...STARTER, skin: 6, hair: 12, hairColour: 1, eyes: 3, outfit: 7, colour: 1, second: 0, shoes: 12, extra: 9 },
];
const NAMES = ['Robin', 'Juniper', 'Remy', 'Wren', 'Kit', 'Marlow', 'Sage', 'Ash', 'Indigo', 'Rowan', 'Sol', 'Quinn'];

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class Characters {
  list: Character[] = [];
  picked = 0;
  /** Told whenever something about them has changed. */
  changed: () => void = () => {};

  /** `oldName` is the name saved before there were characters. */
  constructor(private readonly store: Store, oldName = '') {
    let saved: any;
    try { saved = JSON.parse(store.getItem(KEY) ?? 'null'); } catch { /* damaged: begin afresh */ }
    for (const c of Array.isArray(saved?.list) ? saved.list : []) {
      if (!c || typeof c !== 'object' || this.list.length >= MOST_CHARACTERS) continue;
      this.list.push({ name: this.free(typeof c.name === 'string' ? c.name : '', -1), look: readLook(c.look) });
    }
    if (Number.isInteger(saved?.picked) && this.list[saved.picked]) this.picked = saved.picked;
    if (this.list.length) return;
    this.list.push({ name: this.free(typeof oldName === 'string' ? oldName : '', -1), look: STARTERS[Math.floor(Math.random() * STARTERS.length)] });
    this.save();
  }

  get current(): Character { return this.list[this.picked]; }
  get look(): Look { return this.current.look; }
  get full(): boolean { return this.list.length >= MOST_CHARACTERS; }

  /** A clean name that none of the others has: what is saved in a world goes by it. */
  private free(name: string, self: number): string {
    const base = cleanText(name, MAX_NAME) || NAMELESS;
    let free = base;
    const taken = (n: string) => this.list.some((c, i) => i !== self && c.name.toLowerCase() === n.toLowerCase());
    for (let i = 2; taken(free); i++) free = `${base.slice(0, MAX_NAME - 2)} ${i}`;
    return free;
  }
  /** A name to begin with. */
  suggest(): string {
    const left = NAMES.filter((n) => !this.list.some((c) => c.name.toLowerCase() === n.toLowerCase()));
    return left[Math.floor(Math.random() * left.length)];
  }

  pick(i: number): void {
    if (!this.list[i] || i === this.picked) return;
    this.picked = i;
    this.save();
  }
  /** Adds one and picks it. False if there is no room. */
  add(name: string, look: Look): boolean {
    if (this.full) return false;
    this.list.push({ name: this.free(name, -1), look });
    this.picked = this.list.length - 1;
    this.save();
    return true;
  }
  edit(i: number, name: string, look: Look): void {
    if (!this.list[i]) return;
    this.list[i] = { name: this.free(name, i), look };
    this.save();
  }
  /** The last one always stays. */
  remove(i: number): boolean {
    if (this.list.length < 2 || !this.list[i]) return false;
    this.list.splice(i, 1);
    if (this.picked > i || this.picked >= this.list.length) this.picked--;
    this.save();
    return true;
  }

  private save(): void {
    // Without room to save, they last until the page is left.
    try { this.store.setItem(KEY, JSON.stringify({ picked: this.picked, list: this.list.map(({ name, look }) => ({ name, look: writeLook(look) })) })); } catch { /* full or forbidden */ }
    this.changed();
  }
}
