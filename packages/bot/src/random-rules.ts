/** What must hold in a world whatever its players do. The random player (random-player.ts) checks these all the time. */
import { DROPPED_ITEM, bodyBumps, itemDef, plant, type Stack } from '@speech-craft/shared';
import { TICK, type Game } from '../../server/src/game';
import type { SurvivalRecord } from '../../server/src/inventory';
import type { Room } from '../../server/src/rooms';
import type { Bot } from './bot';

export class Broken extends Error {
  constructor(readonly rule: string, readonly what: string) { super(`${rule}: ${what}`); }
}

const records = (game: Game) => Object.entries(game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} })).players);

/** Every stack there is, and where. */
export function* stacks(game: Game): Generator<[string, Stack]> {
  const all = function* (where: string, slots: readonly (Stack | null)[] | undefined): Generator<[string, Stack]> {
    for (const [i, s] of (slots ?? []).entries()) if (s) yield [`${where} ${i}`, s];
  };
  for (const [name, r] of records(game)) {
    yield* all(`${name} bag`, r.bag);
    yield* all(`${name} worn`, r.worn);
    yield* all(`${name}'s Pip`, r.pip?.slots);
    if (r.cursor) yield [`${name} hand`, r.cursor];
  }
  for (const [at, box] of Object.entries(game.state.containers)) yield* all(at, box.slots);
  for (const e of game.entities) if (e.kind === DROPPED_ITEM) yield [`ground ${e.id}`, e.state as unknown as Stack];
}

/** How many of each thing there are in the whole world: bags, hands, chests and the ground. */
export type Count = Map<string, number>;
export function count(game: Game): Count {
  const total: Count = new Map();
  for (const [, s] of stacks(game)) total.set(s.item, (total.get(s.item) ?? 0) + s.count);
  return total;
}
/** What there is more (+) or less (-) of. */
export function change(before: Count, after: Count): Count {
  const out: Count = new Map();
  for (const item of new Set([...before.keys(), ...after.keys()])) {
    const n = (after.get(item) ?? 0) - (before.get(item) ?? 0);
    if (n) out.set(item, n);
  }
  return out;
}
export const words = (c: Count): string => [...c].map(([item, n]) => `${n > 0 ? '+' : ''}${n} ${item}`).join(', ') || 'nothing';

/**
 * Call before a beat of the world, and what it returns after: how many drops of glimmerdew went from the plants into
 * things. A Dewcup may make a drop and have it collected in the same beat. In creative it goes to a purse, not a thing.
 */
export function dewWatch(game: Game): () => number {
  const inPlants = () => game.entities.reduce((n, e) => n + (typeof e.state.dew === 'number' ? e.state.dew : 0), 0);
  const wait = (memory: Record<string, any>): number => memory.garden?.wait ?? 0;
  const before = inPlants();
  // Those that make a drop this beat, unless they are asleep: their wait starts over when they do.
  const due = game.entities.filter((e) => {
    const p = plant(e.kind);
    return p?.role === 'makes' && ((e.state.dew as number) ?? 0) < p.holds! && wait(e.memory) + TICK >= p.rest!;
  });
  return () => (game.settings.mode === 'survival' ? before + due.filter((e) => wait(e.memory) === 0).length - inPlants() : 0);
}

/** No stack is empty, broken, too big or of something unknown. */
export function soundStacks(game: Game): void {
  for (const [where, s] of stacks(game)) {
    const def = itemDef(s.item);
    if (!def || !Number.isInteger(s.count) || s.count < 1 || s.count > def.stack || (s.used !== undefined && !(s.used >= 0))) throw new Broken('Every stack is sound', `${where} holds ${JSON.stringify(s)}`);
  }
}

/** No number anywhere is NaN or endless: a save would turn it into null. */
export function soundNumbers(room: Room): void {
  const look = (v: unknown, path: string, deep: number): void => {
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Broken('Every number is a number', `${path} is ${v}`); return; }
    if (!v || typeof v !== 'object' || deep > 8) return;
    for (const [key, inner] of Object.entries(v)) look(inner, `${path}.${key}`, deep + 1);
  };
  for (const p of room.players.values()) {
    look({ pos: p.pos, yaw: p.yaw, pitch: p.pitch, vitals: p.vitals }, p.name, 0);
    if (p.vitals.hp < 0 || p.vitals.hp > p.vitals.maxHp || (p.vitals.hunger !== null && (p.vitals.hunger < 0 || p.vitals.hunger > 20))) throw new Broken('Hearts and hunger stay in range', `${p.name} has ${JSON.stringify(p.vitals)}`);
    if (p.vitals.dead !== p.vitals.hp <= 0) throw new Broken('Out of hearts is out of the game', `${p.name} has ${JSON.stringify(p.vitals)}`);
  }
  for (const e of room.game.entities) look({ pos: e.pos, vel: e.vel, yaw: e.yaw, hp: e.hp, state: e.state }, `${e.kind} ${e.id}`, 0);
  look(room.game.settings, 'settings', 0);
  look(room.state.containers, 'containers', 0);
  look(room.state.time, 'time', 0);
}

/** A page, and what it was told besides the blocks, which the bot keeps. */
export interface Seen { bot: Bot; bag?: (Stack | null)[]; hand?: Stack | null; vitals?: unknown; settings?: unknown }

/** Where a player's page and the server disagree. Empty when they are the same. */
export function disagreements(room: Room, seen: Seen): string[] {
  const { bot } = seen;
  const { state, game } = room;
  const out: string[] = [];
  const differ = (what: string, page: unknown, server: unknown) => { if (JSON.stringify(page) !== JSON.stringify(server)) out.push(`${what}: ${bot.name}'s page has ${JSON.stringify(page)?.slice(0, 300)}, the server ${JSON.stringify(server)?.slice(0, 300)}`); };
  const cells = new Set(bot.changed);
  for (const list of [state.world.serializeEdits(), state.world.flowCells()]) for (const [x, y, z] of list) cells.add(`${x},${y},${z}`);
  for (const at of cells) {
    const [x, y, z] = at.split(',').map(Number);
    const [mine, theirs] = [bot.world.getBlock(x, y, z), state.wet(x, y, z)];
    if (mine !== theirs) differ(`the block at ${at}`, mine, theirs);
  }
  const player = room.players.get(bot.id);
  if (!player) return [...out, `${bot.name} is not in the world`];
  const here = new Map(game.entities.map((e) => [e.id, e]));
  differ('who is there', [...bot.players.keys()].sort(), [...room.players.keys()].filter((id) => id !== bot.id).sort());
  differ('creatures and things', [...bot.entities.keys()].sort(), [...here.keys()].sort());
  const round = (v: readonly number[]) => v.map((n) => Math.round(n * 100) / 100);
  for (const [id, e] of bot.entities) {
    const real = here.get(id);
    if (real) differ(`${e.kind} ${id}`, [round(e.pos), e.hp, e.state], [round(real.pos), real.hp, real.state]);
  }
  differ('the settings', seen.settings, game.settings);
  // Hunger is only told in whole points.
  const whole = (v: any) => v && { ...v, hunger: v.hunger === null ? null : Math.ceil(v.hunger) };
  differ('hearts and hunger', whole(seen.vitals), whole(player.vitals));
  if (game.settings.mode === 'survival') {
    const record = records(game).find(([name]) => name === `@${player.name.toLowerCase()}`)?.[1];
    differ('the bag', seen.bag, record?.bag);
    differ('what is in hand', seen.hand ?? null, record?.cursor ?? null);
  }
  return out;
}

/** Whether a body is inside something solid. */
export const inside = (bot: Bot): boolean => !!bodyBumps((x, y, z) => bot.world.getBlock(x, y, z), bot.pos, 0.58, 1.78);
