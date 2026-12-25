/** The saved worlds: one folder each under DATA_DIR/worlds. The first world, "main", sits in DATA_DIR itself, as it did before there were others. */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEW_WORLD_WATER, cleanText, defaultSettings, patchSettings, type GameMode, type WorldInfo } from '@speech-craft/shared';
import { GameState } from './state';

export const MAIN_WORLD = 'main';
export const MAX_WORLDS = 100;
const MAX_WORLD_NAME = 30;
/** Ids become folder names, so nothing else is accepted. */
const ID = /^(main|w-[0-9a-f]{8})$/;

interface Saved { name: string; created: number; lastPlayed: number }

export class Worlds {
  constructor(private readonly dataDir: string, private readonly mainSeed: number) {}

  private dir(id: string): string {
    if (!ID.test(id)) throw new Error('Not a world id');
    return id === MAIN_WORLD ? this.dataDir : join(this.dataDir, 'worlds', id);
  }

  private read(id: string): Saved | undefined {
    try {
      const saved = JSON.parse(readFileSync(join(this.dir(id), 'info.json'), 'utf8'));
      return { name: String(saved.name || 'World'), created: Number(saved.created) || 0, lastPlayed: Number(saved.lastPlayed) || 0 };
    } catch {
      return id === MAIN_WORLD ? { name: 'My world', created: 0, lastPlayed: 0 } : undefined;
    }
  }

  private write(id: string, saved: Saved): void {
    const file = join(this.dir(id), 'info.json');
    mkdirSync(this.dir(id), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(saved));
    renameSync(`${file}.tmp`, file);
  }

  get(id: string): WorldInfo | undefined {
    const saved = ID.test(id) ? this.read(id) : undefined;
    return saved && { id, name: saved.name, lastPlayed: saved.lastPlayed };
  }

  /** The one played last comes first. */
  list(): WorldInfo[] {
    let ids: string[] = [];
    try { ids = readdirSync(join(this.dataDir, 'worlds')); } catch { /* none made yet */ }
    return [MAIN_WORLD, ...ids].flatMap((id) => this.get(id) ?? []).sort((a, b) => b.lastPlayed - a.lastPlayed);
  }

  /** Makes a world with its own landscape and saves it at once. */
  create(name: string, seed = randomBytes(4).readUInt32LE() >>> 1, mode: GameMode = 'creative', keepBag = true): WorldInfo {
    const taken = new Set(this.list().map((w) => w.name));
    if (taken.size >= MAX_WORLDS) throw new Error('Too many worlds');
    const base = cleanText(name, MAX_WORLD_NAME) || 'New world';
    let unique = base;
    for (let i = 2; taken.has(unique); i++) unique = `${base} ${i}`;
    const id = `w-${randomBytes(4).toString('hex')}`;
    const now = Date.now();
    const state = new GameState(seed);
    const settings = patchSettings(defaultSettings(), NEW_WORLD_WATER);
    state.extra = { settings: mode === 'creative' ? settings : patchSettings(settings, { mode, features: { survival: { keepBag } } }) };
    state.save(this.dir(id));
    this.write(id, { name: unique, created: now, lastPlayed: now });
    return this.get(id)!;
  }

  open(id: string): GameState {
    return GameState.load(this.dir(id), this.mainSeed);
  }

  save(id: string, state: GameState): void {
    state.save(this.dir(id));
  }

  played(id: string): void {
    const saved = this.read(id);
    if (saved) this.write(id, { ...saved, lastPlayed: Date.now() });
  }
}
