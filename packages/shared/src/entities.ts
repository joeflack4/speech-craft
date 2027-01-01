/** Creatures, plants and other things that live in the world but aren't blocks. The server owns them; clients draw them. */
import type { Vec3 } from './types';

export type Faction = 'hostile' | 'friendly' | 'neutral';
/** Small values a kind keeps on each entity, sent to clients for drawing, such as { angry: true }. */
export type EntityState = Record<string, string | number | boolean>;

export interface EntityView {
  id: string;
  kind: string;
  /** Middle of the feet. */
  pos: Vec3;
  vel: Vec3;
  /** 0 faces -z, like players. */
  yaw: number;
  hp: number;
  maxHp: number;
  faction: Faction;
  state: EntityState;
}

/** What changed since the last update. */
export type EntityChange = { id: string } & Partial<Pick<EntityView, 'pos' | 'vel' | 'yaw' | 'hp' | 'maxHp' | 'faction' | 'state'>>;

export interface EntityKind {
  kind: string;
  name: string;
  /** Size of the collision box, in blocks. */
  width: number;
  height: number;
  hp: number;
  /** Walking speed in blocks a second. Players walk at 4.5. 0 stays put. */
  speed: number;
  faction: Faction;
  /** Kept when the world is saved, for things like plants. Creatures that come and go leave this out. */
  saved?: boolean;
  /** Not pushed by hits, for things rooted in the ground. */
  rooted?: boolean;
  /** Moved by its own behaviour, wherever it is: no gravity, walking or knockback, and it can't be hit. For projectiles. */
  flies?: boolean;
  /** Flies, but can still be pointed at, hit and used, such as a boat. */
  pick?: boolean;
  /** Moved like something that flies, but it stands on the ground, so it casts a shadow. */
  grounded?: boolean;
  /** Lies on the ground to be picked up: moved by its own behaviour, can't be hit, and isn't counted as a creature. */
  item?: boolean;
  /** Stands in a plant block: never moves, players reach it through the block, and it has a limit of its own. */
  planted?: boolean;
  /** Nothing hurts it: blows and shots do no harm. */
  safe?: boolean;
  /** The mod it belongs to. While that is off it can't be hurt. */
  mod?: string;
}

const kinds = new Map<string, EntityKind>();

export function registerEntityKind(kind: EntityKind): EntityKind {
  if (kinds.has(kind.kind)) throw new Error(`Entity kind "${kind.kind}" is registered twice`);
  kinds.set(kind.kind, kind);
  return kind;
}
export const entityKind = (kind: string): EntityKind | undefined => kinds.get(kind);
export const entityKinds = (): EntityKind[] => [...kinds.values()];

type Boxed = Pick<EntityView, 'kind' | 'pos'> & { state?: EntityState };
/** Times its kind's size, for a bigger one such as a pack's leader. */
export const entitySize = (entity: { state?: EntityState }): number => Number(entity.state?.size) || 1;

/** Distance along `dir` (a unit vector) to an entity's box, or null if the ray misses it. */
export function rayToEntity(entity: Boxed, origin: Vec3, dir: Vec3): number | null {
  const kind = kinds.get(entity.kind);
  if (!kind) return null;
  const size = entitySize(entity);
  const half = (kind.width * size) / 2;
  const min = [entity.pos[0] - half, entity.pos[1], entity.pos[2] - half];
  const max = [entity.pos[0] + half, entity.pos[1] + kind.height * size, entity.pos[2] + half];
  let near = 0;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-9) {
      if (origin[i] < min[i] || origin[i] > max[i]) return null;
      continue;
    }
    const a = (min[i] - origin[i]) / dir[i];
    const b = (max[i] - origin[i]) / dir[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}

/** Shortest distance from a point to an entity's box. */
export function distanceToEntity(entity: Boxed, p: Vec3): number {
  const kind = kinds.get(entity.kind);
  const size = entitySize(entity);
  const half = ((kind?.width ?? 1) * size) / 2;
  const [x, y, z] = entity.pos;
  const past = (v: number, lo: number, hi: number) => Math.max(lo - v, 0, v - hi);
  return Math.hypot(past(p[0], x - half, x + half), past(p[1], y, y + (kind?.height ?? 1) * size), past(p[2], z - half, z + half));
}

/** How far a player can hit or use an entity. */
export const REACH = 4.5;
export const EYE_HEIGHT = 1.62;

export const MAX_HP = 20;
export interface Vitals {
  hp: number;
  maxHp: number;
  /** 0 to 20, or null while nothing uses hunger. */
  hunger: number | null;
  dead: boolean;
}
export const freshVitals = (): Vitals => ({ hp: MAX_HP, maxHp: MAX_HP, hunger: null, dead: false });
