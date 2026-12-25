/** Authoritative game state: the world, helper-built objects, undo history and the clock. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  B, DAY_SECONDS, GENERATOR, HEIGHT, World, closedForm, detectTree, isFarm, isShaped, isSolid, turnBlock,
  WEATHERS, type BuildArgs, type Edit, type Plan, type Vec3, type Weather, isLeaves,
} from '@speech-craft/shared';
import { CAPS, trimHistory } from './caps';
import { lift, putDown, type Box } from './containers';

export interface Recipe { type: 'structure' | 'feature' | 'area' | 'plan'; kind: string; args: BuildArgs; shape?: string; plan?: Plan }

export interface WorldObject {
  id: string;
  kind: string;
  /** e.g. "stone house" */
  name: string;
  by: string;
  natural: boolean;
  /** Every cell the object wants, including air it carved out. */
  cells: Edit[];
  /** What those cells held before (only the ones that changed). */
  replaced: Edit[];
  /** Ground level the object stands on. */
  baseY: number;
  center: [number, number];
  min: Vec3;
  max: Vec3;
  recipe?: Recipe;
  /** Blocks taken from a survival bag to make it, by item. */
  paid?: Record<string, number>;
}

export type Change = [number, number, number, number, number]; // x, y, z, previous, next

export interface Transaction {
  by: string;
  changes: Change[];
  added: WorldObject[];
  removed: WorldObject[];
  time?: [number, number];
  weather?: [Weather, Weather];
  /** Survival: what it took from the player's bag, negative where it gave. Missing for creative changes. */
  spent?: Record<string, number>;
  /** The changes that put back what was there before. */
  restored?: Change[];
  /** Chests and furnaces that went along with a move, from and to. Their blocks aren't in `changes`. */
  /** The third is how many quarters they were turned on the way. */
  carried?: [Vec3, Vec3, number?][];
  /** Chests and furnaces that stayed where they were while what they stand in was made again. */
  kept?: Vec3[];
}

export const newTransaction = (by: string): Transaction => ({ by, changes: [], added: [], removed: [] });
export const isEmpty = (tx: Transaction) => !tx.changes.length && !tx.added.length && !tx.removed.length && !tx.time && !tx.weather;

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
/** The same block, even if someone has since opened it. */
const same = (a: number | undefined, b: number) => a !== undefined && closedForm(a) === closedForm(b);

export function bounds(cells: readonly Edit[]): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const solid = cells.filter((c) => c[3] !== B.air);
  for (const c of solid.length ? solid : cells) {
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], c[i]); max[i] = Math.max(max[i], c[i]); }
  }
  return { min, max };
}

export class GameState {
  world: World;
  objects = new Map<string, WorldObject>();
  private cellIndex = new Map<string, string>();
  undoStack: Transaction[] = [];
  redoStack: Transaction[] = [];
  /** What is in each chest and furnace, by kind and position. */
  containers: Record<string, Box> = {};
  /** Blocks raiders broke and nobody has put back, by position (raid-damage.ts). */
  broken = new Map<string, number>();
  nextObject = 1;
  /** Where crops and tilled soil are, so that growing needn't search the world. */
  readonly farm = new Set<string>();
  lastObjectId?: string;
  /** The last thing the helper made or moved for each player, for "make it bigger". */
  lastBy = new Map<string, string>();
  dirty = false;
  /** Settings, feature data and saved entities, as loaded. Game reads it and supplies what to save. */
  extra?: unknown;
  collectExtra: () => unknown = () => this.extra;
  /** What the sky is doing, and for how many more seconds (features/weather.ts). */
  weather: { kind: Weather; left?: number } = { kind: 'clear' };
  /** Whether this world has weather at all, which the menu decides. */
  weatherOn = true;
  private timeAt = 0.35;
  private timeSet = Date.now();
  /** Cells changed since the last drain, for broadcasting. */
  private pending = new Map<string, Edit>();

  constructor(seed: number, gen = GENERATOR) {
    this.world = new World(seed, gen);
  }

  get seed(): number { return this.world.seed; }
  get gen(): number { return this.world.gen; }

  get time(): number { return (this.timeAt + (Date.now() - this.timeSet) / 1000 / DAY_SECONDS) % 1; }

  setTime(t: number): void {
    this.timeAt = t;
    this.timeSet = Date.now();
    this.dirty = true;
  }

  /** It lasts as long as that kind usually does. */
  setWeather(kind: Weather): void {
    this.weather = { kind };
    this.dirty = true;
  }

  get = (x: number, y: number, z: number): number => this.world.getBlock(x, y, z);
  ground = (x: number, z: number): number => this.world.groundY(x, z);

  set(x: number, y: number, z: number, b: number, tx?: Transaction): boolean {
    const prev = this.get(x, y, z);
    if (prev === b || !this.world.setBlock(x, y, z, b)) return false;
    tx?.changes.push([x, y, z, prev, b]);
    this.pending.set(key(x, y, z), [x, y, z, b]);
    if (isFarm(b)) this.farm.add(key(x, y, z)); else this.farm.delete(key(x, y, z));
    this.dirty = true;
    return true;
  }

  /** The cells changed since the last drain. */
  changedCells(): Vec3[] {
    return [...this.pending.values()].map(([x, y, z]): Vec3 => [x, y, z]);
  }

  drainEdits(): Edit[] {
    const out = [...this.pending.values()];
    this.pending.clear();
    return out;
  }

  // ---- objects ----

  /** The registered thing a cell belongs to. */
  ownerOf(x: number, y: number, z: number): WorldObject | undefined {
    return this.objects.get(this.cellIndex.get(key(x, y, z)) ?? '');
  }

  private index(obj: WorldObject): void {
    this.objects.set(obj.id, obj);
    for (const [x, y, z, b] of obj.cells) if (b !== B.air) this.cellIndex.set(key(x, y, z), obj.id);
  }

  private unindex(id: string): void {
    const obj = this.objects.get(id);
    if (!obj) return;
    this.objects.delete(id);
    for (const [x, y, z] of obj.cells) if (this.cellIndex.get(key(x, y, z)) === id) this.cellIndex.delete(key(x, y, z));
  }

  addObject(obj: WorldObject, tx: Transaction): void {
    this.index(obj);
    tx.added.push(obj);
    this.lastObjectId = obj.id;
    this.dirty = true;
  }

  private dropObject(obj: WorldObject, tx: Transaction): void {
    if (!this.objects.has(obj.id)) return;
    this.unindex(obj.id);
    tx.removed.push(obj);
    if (this.lastObjectId === obj.id) this.lastObjectId = undefined;
    this.dirty = true;
  }

  newId(): string { return `obj-${this.nextObject++}`; }

  /** Apply cells to the world and record them as a new object. */
  stamp(cells: Edit[], meta: Pick<WorldObject, 'kind' | 'name' | 'by' | 'baseY' | 'center' | 'recipe' | 'natural'>, tx: Transaction, id = this.newId()): WorldObject {
    const replaced: Edit[] = [];
    const placed: Edit[] = [];
    for (const [x, y, z, b] of cells) {
      if (y < 1 || y >= HEIGHT) continue;
      const prev = this.get(x, y, z);
      // A transplanted tree's leaves should not eat into hills or walls.
      if (meta.natural && isLeaves(b) && (isSolid(prev) || isShaped(prev))) continue;
      placed.push([x, y, z, b]);
      if (this.set(x, y, z, b, tx)) replaced.push([x, y, z, prev]);
    }
    const obj: WorldObject = { id, ...meta, cells: placed, replaced, ...bounds(placed) };
    this.addObject(obj, tx);
    return obj;
  }

  /** Adds blocks to something already built, so that moving and removing take them along. */
  amend(obj: WorldObject, edits: Edit[], tx: Transaction): WorldObject {
    const at = (e: Edit) => key(e[0], e[1], e[2]);
    const fresh = new Set(edits.map(at));
    const known = new Set(obj.replaced.map(at));
    const replaced = [...obj.replaced];
    for (const [x, y, z, b] of edits) {
      const prev = this.get(x, y, z);
      if (this.set(x, y, z, b, tx) && !known.has(key(x, y, z))) replaced.push([x, y, z, prev]);
    }
    const next = { ...obj, replaced, cells: [...obj.cells.filter((c) => !fresh.has(at(c))), ...edits] };
    this.dropObject(obj, tx);
    this.addObject(next, tx);
    return next;
  }

  /** Put back what was there before, leaving any blocks players have changed since. */
  erase(obj: WorldObject, tx: Transaction): void {
    const want = new Map(obj.cells.map((c) => [key(c[0], c[1], c[2]), c[3]]));
    const from = tx.changes.length;
    for (let i = obj.replaced.length - 1; i >= 0; i--) {
      const [x, y, z, prev] = obj.replaced[i];
      if (same(want.get(key(x, y, z)), this.get(x, y, z))) this.set(x, y, z, prev, tx);
    }
    (tx.restored ??= []).push(...tx.changes.slice(from));
    this.dropObject(obj, tx);
  }

  /** The cells of an object that still look the way it left them. */
  intact(obj: WorldObject): Edit[] {
    return obj.cells.filter(([x, y, z, b]) => same(b, this.get(x, y, z)));
  }

  /** Move or copy an object so its centre lands on (x, z). */
  transplant(obj: WorldObject, x: number, z: number, by: string, tx: Transaction, keepOriginal: boolean): WorldObject {
    const cells = this.intact(obj);
    if (!keepOriginal) this.erase(obj, tx);
    const dx = x - obj.center[0];
    const dz = z - obj.center[1];
    const dy = this.ground(x, z) - obj.baseY;
    const moved = cells.map(([cx, cy, cz, b]): Edit => [cx + dx, cy + dy, cz + dz, b]);
    const recipe = obj.recipe && { ...obj.recipe, args: { ...obj.recipe.args, x: obj.recipe.args.x + dx, z: obj.recipe.args.z + dz } };
    return this.stamp(
      moved,
      { kind: obj.kind, name: obj.name, by, baseY: obj.baseY + dy, center: [x, z], recipe, natural: obj.natural },
      tx,
      keepOriginal ? this.newId() : obj.natural && obj.id.startsWith('tree@') ? this.newId() : obj.id,
    );
  }

  /** The object (built or natural tree) that owns the block at p. */
  objectAt(p: Vec3): WorldObject | undefined {
    if (this.get(...p) === B.air) return undefined;
    const id = this.cellIndex.get(key(...p));
    if (id) return this.objects.get(id);
    return this.treeAt(p);
  }

  /** Natural trees are found on demand and only registered if the helper changes them. */
  treeAt(p: Vec3): WorldObject | undefined {
    const tree = detectTree(this.get, p);
    if (!tree) return undefined;
    const owned = this.cellIndex.get(key(...tree.root));
    if (owned) return this.objects.get(owned);
    const [rx, ry, rz] = tree.root;
    const cells = tree.cells.filter(([x, y, z]) => !this.cellIndex.has(key(x, y, z)));
    return {
      id: `tree@${rx},${ry},${rz}`, kind: 'tree', name: 'tree', by: 'nature', natural: true,
      cells, replaced: cells.map(([x, y, z]): Edit => [x, y, z, B.air]), baseY: ry - 1, center: [rx, rz], ...bounds(cells),
    };
  }

  // ---- history ----

  commit(tx: Transaction): void {
    if (isEmpty(tx)) return;
    this.undoStack.push(tx);
    this.redoStack = this.redoStack.filter((t) => t.by !== tx.by);
    trimHistory(this.undoStack, this.redoStack);
    for (const name of this.lastBy.keys()) { if (this.lastBy.size <= CAPS.names) break; this.lastBy.delete(name); }
    this.dirty = true;
  }

  private replay(tx: Transaction, backwards: boolean): void {
    const changes = backwards ? [...tx.changes].reverse() : tx.changes;
    const carried = tx.carried ?? [];
    const lifted = lift(this, carried.map((pair) => pair[backwards ? 1 : 0]));
    for (const [x, y, z, prev, next] of changes) {
      const [from, to] = backwards ? [next, prev] : [prev, next];
      if (same(from, this.get(x, y, z))) this.set(x, y, z, to);
    }
    const pairOf = (at: Vec3) => carried.find((pair) => String(pair[backwards ? 1 : 0]) === String(at))!;
    const turned = lifted.map((l) => ({ ...l, block: turnBlock(l.block, (backwards ? -1 : 1) * (pairOf(l.at)[2] ?? 0)) }));
    putDown(this, turned, (at) => pairOf(at)[backwards ? 0 : 1]);
    for (const obj of backwards ? tx.added : tx.removed) this.unindex(obj.id);
    for (const obj of backwards ? tx.removed : tx.added) this.index(obj);
    if (tx.time) this.setTime(tx.time[backwards ? 0 : 1]);
    if (tx.weather) this.setWeather(tx.weather[backwards ? 0 : 1]);
  }

  /** Takes back a change that is not yet in the history. */
  revert(tx: Transaction): void { this.replay(tx, true); }

  /** The change step() would undo or redo. */
  peek(by: string, redo: boolean): Transaction | undefined {
    return (redo ? this.redoStack : this.undoStack).filter((t) => t.by === by).at(-1);
  }

  /** Undo (or redo) the newest helper change made for this player. */
  step(by: string, redo: boolean): Transaction | undefined {
    const from = redo ? this.redoStack : this.undoStack;
    const i = from.map((t) => t.by).lastIndexOf(by);
    if (i < 0) return undefined;
    const [tx] = from.splice(i, 1);
    this.replay(tx, !redo);
    (redo ? this.undoStack : this.redoStack).push(tx);
    trimHistory(this.undoStack, this.redoStack);
    this.dirty = true;
    return tx;
  }

  // ---- persistence ----

  save(dir: string): void {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'world.json');
    const data = {
      version: 1, seed: this.seed, generator: this.gen, time: this.time, weather: this.weather, nextObject: this.nextObject, lastObjectId: this.lastObjectId,
      lastBy: [...this.lastBy], edits: this.world.serializeEdits(), containers: this.containers, broken: [...this.broken], objects: [...this.objects.values()], undo: this.undoStack, redo: this.redoStack, game: this.collectExtra(),
    };
    writeFileSync(`${file}.tmp`, JSON.stringify(data), { flush: true });
    // The save before this one is kept, to go back to if a disk or a crash spoils the new one.
    if (existsSync(file)) copyFileSync(file, `${file}.bak`);
    renameSync(`${file}.tmp`, file);
    this.dirty = false;
  }

  static load(dir: string, defaultSeed: number): GameState {
    let raw: string;
    try {
      raw = readFileSync(join(dir, 'world.json'), 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return new GameState(defaultSeed);
    }
    const data = JSON.parse(raw); // a corrupt save should stop the server, not be silently overwritten
    // Saves from before there were versions keep the ground they were built on.
    const state = new GameState(data.seed, data.generator ?? 1);
    state.world.apply(data.edits);
    for (const [x, y, z, b] of data.edits) if (isFarm(b)) state.farm.add(key(x, y, z));
    state.setTime(data.time ?? 0.35);
    if (WEATHERS.includes(data.weather?.kind)) state.weather = data.weather;
    state.nextObject = data.nextObject ?? 1;
    state.lastObjectId = data.lastObjectId;
    state.lastBy = new Map(data.lastBy ?? []);
    for (const obj of data.objects ?? []) state.index(obj);
    state.undoStack = data.undo ?? [];
    state.redoStack = data.redo ?? [];
    state.containers = data.containers ?? {};
    state.broken = new Map(data.broken ?? []);
    state.extra = data.game;
    state.dirty = false;
    return state;
  }
}
