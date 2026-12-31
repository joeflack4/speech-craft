/** The saved worlds: one folder each under DATA_DIR/worlds. The first world, "main", sits in DATA_DIR itself, as it did before there were others. */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEW_WORLD_WATER, cleanText, defaultSettings, patchSettings, type DeletedWorld, type GameMode, type WorldInfo } from '@speech-craft/shared';
import type { SaveTimes } from './save-file';
import { GameState } from './state';

export const MAIN_WORLD = 'main';
export const MAX_WORLDS = 100;
/** How many one browser can have at a host, and how many of its deleted ones are kept. */
export const MAX_OWN_WORLDS = 5;
const MAX_WORLD_NAME = 30;
/** Ids become folder names, so nothing else is accepted. */
export const WORLD_ID = /^(main|w-[0-9a-f]{8})$/;

/** A deleted world's folder waits here until it is brought back or removed for good. */
const DELETED = 'deleted-worlds';
/** What makes up the first world, among the other things in the data folder. */
const MAIN_FILES = ['world.json', 'world.json.bak', 'world.json.tmp', 'world.json.bak.tmp'];

/** `deleted` marks where the first world was; `deletedAt` is for one that is waiting. */
interface Saved { name: string; created: number; lastPlayed: number; deleted?: boolean; deletedAt?: number; maker?: string; by?: string }

/** A world as the server knows it: `maker` is a mark of who made it, never sent to a page. */
export interface KeptWorld extends WorldInfo { maker?: string }

export class Worlds {
  /** `mainName`: what the first world is called until somebody names it. */
  constructor(private readonly dataDir: string, private readonly mainSeed: number, private readonly mainName = 'My world') {}

  private dir(id: string): string {
    if (!WORLD_ID.test(id)) throw new Error('Not a world id');
    return id === MAIN_WORLD ? this.dataDir : join(this.dataDir, 'worlds', id);
  }

  private trash(id: string): string {
    if (!WORLD_ID.test(id)) throw new Error('Not a world id');
    return join(this.dataDir, DELETED, id);
  }

  private load(dir: string): Saved {
    const saved = JSON.parse(readFileSync(join(dir, 'info.json'), 'utf8'));
    return {
      name: String(saved.name || 'World'), created: Number(saved.created) || 0, lastPlayed: Number(saved.lastPlayed) || 0, deleted: saved.deleted === true, deletedAt: Number(saved.deletedAt) || 0,
      ...(typeof saved.maker === 'string' ? { maker: saved.maker } : {}), ...(typeof saved.by === 'string' ? { by: saved.by } : {}),
    };
  }

  private read(id: string): Saved | undefined {
    try {
      const saved = this.load(this.dir(id));
      // At a host the first world came with the game. One saved under the old stand-in name takes the new one.
      if (id === MAIN_WORLD && !saved.maker && saved.name === 'My world') saved.name = this.mainName;
      return saved.deleted ? undefined : saved;
    } catch {
      return id === MAIN_WORLD ? { name: this.mainName, created: 0, lastPlayed: 0 } : undefined;
    }
  }

  private write(id: string, saved: Partial<Saved>, dir = this.dir(id)): void {
    const file = join(dir, 'info.json');
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(saved));
    renameSync(`${file}.tmp`, file);
  }

  /** The name, cleaned, with a number after it if another world has it already. */
  private unique(name: string, but?: string): string {
    const taken = new Set(this.list().filter((w) => w.id !== but).map((w) => w.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    return unique;
  }

  get(id: string): KeptWorld | undefined {
    const saved = WORLD_ID.test(id) ? this.read(id) : undefined;
    return saved && { id, name: saved.name, lastPlayed: saved.lastPlayed, ...(saved.maker ? { maker: saved.maker } : {}), ...(saved.by ? { by: saved.by } : {}) };
  }

  /** The one played last comes first. */
  list(): KeptWorld[] {
    let ids: string[] = [];
    try { ids = readdirSync(join(this.dataDir, 'worlds')); } catch { /* none made yet */ }
    return [MAIN_WORLD, ...ids].flatMap((id) => this.get(id) ?? []).sort((a, b) => b.lastPlayed - a.lastPlayed);
  }

  /** Makes a world with its own landscape and saves it at once. */
  create(name: string, seed = randomBytes(4).readUInt32LE() >>> 1, mode: GameMode = 'creative', keepBag = true, maker?: { mark: string; name: string }): KeptWorld {
    if (this.list().length >= MAX_WORLDS) throw new Error('Too many worlds');
    const unique = this.unique(cleanText(name, MAX_WORLD_NAME) || 'New world');
    const id = `w-${randomBytes(4).toString('hex')}`;
    const now = Date.now();
    const state = new GameState(seed);
    const settings = patchSettings(defaultSettings(), NEW_WORLD_WATER);
    state.extra = { settings: mode === 'creative' ? settings : patchSettings(settings, { mode, features: { survival: { keepBag } } }) };
    state.save(this.dir(id));
    this.write(id, { name: unique, created: now, lastPlayed: now, ...(maker ? { maker: maker.mark, by: cleanText(maker.name, 24) || undefined } : {}) });
    return this.get(id)!;
  }

  /** Undefined for an id that isn't a world's, or a name with nothing in it. The folder keeps its name. */
  rename(id: string, name: string): KeptWorld | undefined {
    const saved = this.get(id) && this.read(id);
    const clean = cleanText(name, MAX_WORLD_NAME);
    if (!saved || !clean) return undefined;
    this.write(id, { ...saved, name: this.unique(clean, id) });
    return this.get(id);
  }

  /** The ones waiting to be brought back, the latest first. `maker` is not for a page. */
  deleted(): (DeletedWorld & { maker?: string })[] {
    let ids: string[] = [];
    try { ids = readdirSync(join(this.dataDir, DELETED)); } catch { /* none yet */ }
    return ids.filter((id) => WORLD_ID.test(id)).flatMap((id) => {
      try {
        const { name, deletedAt = 0, maker } = this.load(this.trash(id));
        return [{ id, name, deletedAt, ...(maker ? { maker } : {}) }];
      } catch { return []; }
    }).sort((a, b) => b.deletedAt - a.deletedAt);
  }

  /** Moves a world out of the list, to where `restore` finds it. */
  remove(id: string): void {
    const saved = this.read(id)!;
    const gone = this.trash(id);
    const waiting = { ...saved, deletedAt: Date.now() };
    if (id !== MAIN_WORLD) {
      mkdirSync(join(this.dataDir, DELETED), { recursive: true });
      this.write(id, waiting);
      renameSync(this.dir(id), gone);
      return;
    }
    this.write(id, waiting, gone);
    this.moveMain(this.dataDir, gone);
    this.write(id, { ...saved, deleted: true });
  }

  /** `id` must be one that `deleted` lists. */
  restore(id: string): KeptWorld {
    const from = this.trash(id);
    const { name, created, lastPlayed, maker, by } = this.load(from);
    const saved = { name: this.unique(name), created, lastPlayed, ...(maker ? { maker } : {}), ...(by ? { by } : {}) };
    if (id === MAIN_WORLD) {
      this.moveMain(from, this.dataDir);
      this.write(id, saved);
      rmSync(from, { recursive: true, force: true });
    } else {
      mkdirSync(join(this.dataDir, 'worlds'), { recursive: true });
      renameSync(from, this.dir(id));
      this.write(id, saved);
    }
    return this.get(id)!;
  }

  /** Removes a deleted world for good. `id` must be one that `deleted` lists. */
  destroy(id: string): void {
    rmSync(this.trash(id), { recursive: true, force: true });
  }

  private moveMain(from: string, to: string): void {
    for (const file of MAIN_FILES) if (existsSync(join(from, file))) renameSync(join(from, file), join(to, file));
  }

  open(id: string): GameState {
    return GameState.load(this.dir(id), this.mainSeed);
  }

  /** Writes it now, while everything else waits. */
  save(id: string, state: GameState): SaveTimes {
    return state.save(this.dir(id));
  }

  /** Writes it as it is now, while the game goes on. */
  saveAside(id: string, state: GameState): Promise<SaveTimes> {
    return state.saveAside(this.dir(id));
  }

  played(id: string): void {
    const saved = this.read(id);
    if (saved) this.write(id, { ...saved, lastPlayed: Date.now() });
  }
}
