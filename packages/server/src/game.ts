/** The living part of one open world: entities, health, settings and events. Features act through this class. */
import {
  B, EYE_HEIGHT, REACH, defaultSettings, flowPush, isWet, distanceToEntity, entityKind, featureSettings, freshVitals, isCrop, isPlant, modOn, patchSettings, raycast,
  type Edit, type EntityChange, type EntityKind, type EntityState, type EntityView, type Faction, type PlayerInfo, type ServerMessage,
  type SettingValue, type Vec3, type Vitals, type World, type WorldEvent, type WorldSettings,
} from '@speech-craft/shared';
import { behaviours, clientMessages, hostMessages, systems, type HurtBy, type System } from './hooks';
import { moveBody, type Body } from './physics';
import type { GameState, WorldObject } from './state';

export const TICK = 1 / 15;
export const MAX_ENTITIES = 150;
/** Entities further than this from every player stand still. */
export const ACTIVE_RANGE = 48;
const ATTACK_DAMAGE = 2;
const ATTACK_WAIT = 0.35;
/** After a hit, a player can't be hurt again for this long, so a crowd is not instantly deadly. */
const SAFE_AFTER_HIT = 0.5;
export const SAFE_AFTER_RESPAWN = 3;

export interface GamePlayer extends PlayerInfo {
  vitals: Vitals;
  /** Came in with an invite code. */
  guest: boolean;
  /** In a browser on another computer. */
  away?: boolean;
  /** Their connection dropped and their place is kept for a moment. Nothing hurts them meanwhile. Still set while `playerJoined` runs for their return, so that it only tells them things. */
  gone?: boolean;
}
/** On the computer that hosts the game. Only they have the Developer menu. */
export const isHost = (player: GamePlayer): boolean => !player.guest && !player.away;

export interface Entity extends EntityView, Body {
  readonly def: EntityKind;
  /** Horizontal speed it is trying for. Cleared every tick, so set it in each one. */
  walk: [number, number];
  /** Left over from being hit; fades away. */
  push: [number, number];
  /** Seconds since it appeared, counting only while active. */
  age: number;
  /** Times its walking speed for this tick, set by a system to slow it. */
  slow?: number;
  /** Anything a behaviour wants to remember. Not sent or saved. */
  memory: Record<string, any>;
}

/** How the game reaches the players. The server supplies it. */
export interface Link {
  players(): Iterable<GamePlayer>;
  send(player: GamePlayer, msg: ServerMessage): void;
  broadcast(msg: ServerMessage): void;
  /** Sends the block changes made since the last call. */
  flushEdits(): void;
}

interface SavedGame { settings?: unknown; data?: Record<string, unknown>; entities?: Pick<EntityView, 'kind' | 'pos' | 'yaw' | 'hp' | 'maxHp' | 'faction' | 'state'>[] }

const round = (n: number) => Math.round(n * 100) / 100;
const roundVec = (v: Vec3): Vec3 => [round(v[0]), round(v[1]), round(v[2])];
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export class Game {
  settings: WorldSettings;
  /** Seconds this world has been running since it was opened. */
  clock = 0;
  private readonly all = new Map<string, Entity>();
  private nextId = 1;
  private readonly sent = new Map<string, string>();
  private readonly events = new Map<string, { payload: Record<string, unknown>; at: number }>();
  private readonly saved: Record<string, unknown>;
  private readonly temporary = new Map<string, unknown>();
  private readonly lastAttack = new WeakMap<GamePlayer, number>();
  private readonly safeUntil = new WeakMap<GamePlayer, number>();
  private readonly lastHurt = new WeakMap<GamePlayer, number>();
  private readonly complaints = new Set<string>();

  constructor(readonly state: GameState, readonly spawnPoint: Vec3, private readonly link: Link) {
    const saved = (state.extra ?? {}) as SavedGame;
    this.settings = patchSettings(defaultSettings(), saved.settings);
    this.saved = saved.data ?? {};
    for (const e of saved.entities ?? []) {
      const made = this.spawn(e.kind, e.pos, { yaw: e.yaw, state: e.state, faction: e.faction, maxHp: e.maxHp });
      if (made) made.hp = e.hp;
    }
    state.dirty = false;
    // Read when the world is saved.
    state.collectExtra = () => ({
      settings: this.settings, data: this.saved,
      entities: [...this.all.values()].filter((e) => e.def.saved).map(({ kind, pos, yaw, hp, maxHp, faction, state: s }) => ({ kind, pos, yaw, hp, maxHp, faction, state: s })),
    } satisfies SavedGame);
    this.each((s) => s.start?.(this));
  }

  // ---- players ----

  get players(): GamePlayer[] { return [...this.link.players()]; }
  get alive(): GamePlayer[] { return this.players.filter((p) => !p.vitals.dead); }
  send(player: GamePlayer, msg: ServerMessage): void { this.link.send(player, msg); }
  broadcast(msg: ServerMessage): void { this.link.broadcast(msg); }
  /** Sends a feature's own message to one player, or to everyone. */
  tell(name: string, data: unknown, player?: GamePlayer): void {
    if (player) this.send(player, { type: 'feature', name, data });
    else this.broadcast({ type: 'feature', name, data });
  }

  joined(player: GamePlayer): void { this.each((s) => s.playerJoined?.(this, player)); }
  left(player: GamePlayer): void { this.each((s) => s.playerLeft?.(this, player)); }

  /** Extra parts of the welcome message. */
  welcome(player: GamePlayer): { settings: WorldSettings; entities: EntityView[]; vitals: Vitals; events: WorldEvent[] } {
    return {
      settings: this.settings, entities: this.entities.map(view), vitals: player.vitals,
      events: [...this.events].map(([name, e]) => ({ name, payload: e.payload, elapsed: this.clock - e.at })),
    };
  }

  /** Hurts a player. `from` shoves them away from that point. Returns whether it did anything. */
  damagePlayer(player: GamePlayer, amount: number, cause: string, from?: Vec3): boolean {
    if (player.gone || player.vitals.dead || !(amount > 0) || this.clock < (this.safeUntil.get(player) ?? -1)) return false;
    let real = amount;
    this.each((s) => { real = s.playerHurt?.(this, player, real, cause, from) ?? real; });
    if (!(real > 0)) return false;
    this.safeUntil.set(player, this.clock + SAFE_AFTER_HIT);
    this.lastHurt.set(player, this.clock);
    const { vitals } = player;
    vitals.hp = Math.max(0, vitals.hp - real);
    let push: Vec3 | undefined;
    if (from) {
      const d = flat(player.pos, from) || 1;
      push = roundVec([((player.pos[0] - from[0]) / d) * 7, 4, ((player.pos[2] - from[2]) / d) * 7]);
    }
    this.broadcast({ type: 'player_damage', id: player.id, amount: real, cause, push });
    if (vitals.hp <= 0) {
      vitals.dead = true;
      this.broadcast({ type: 'player_death', id: player.id, name: player.name, cause });
      this.each((s) => s.playerDied?.(this, player, cause));
    }
    this.sendVitals(player);
    return true;
  }

  healPlayer(player: GamePlayer, amount: number): void {
    const { vitals } = player;
    if (vitals.dead || !(amount > 0) || vitals.hp >= vitals.maxHp) return;
    vitals.hp = Math.min(vitals.maxHp, vitals.hp + amount);
    this.sendVitals(player);
  }

  /** Call after changing `player.vitals` directly, such as hunger. */
  sendVitals(player: GamePlayer): void { this.send(player, { type: 'vitals', vitals: player.vitals }); }

  /** Seconds since a player was last hurt. */
  sinceHurt(player: GamePlayer): number { return this.clock - (this.lastHurt.get(player) ?? -Infinity); }

  respawn(player: GamePlayer): void {
    if (!player.vitals.dead) return;
    const { hunger } = player.vitals;
    player.vitals = { ...freshVitals(), hunger: hunger === null ? null : 20 };
    this.safeUntil.set(player, this.clock + SAFE_AFTER_RESPAWN);
    this.lastHurt.delete(player);
    player.pos = [...this.spawnPoint];
    this.each((s) => s.playerRespawned?.(this, player));
    this.sendVitals(player);
    this.send(player, { type: 'teleport', pos: player.pos });
    this.broadcast({ type: 'player_respawn', id: player.id });
  }

  // ---- entities ----

  get entities(): Entity[] { return [...this.all.values()]; }
  entity(id: string): Entity | undefined { return this.all.get(id); }

  /** Adds an entity, or returns undefined when the world is full of them or the kind is unknown. */
  spawn(kind: string, pos: Vec3, options: { yaw?: number; state?: EntityState; faction?: Faction; maxHp?: number } = {}): Entity | undefined {
    const def = entityKind(kind);
    // Items on the ground and planted things have limits of their own.
    const moves = (d: EntityKind) => !d.item && !d.planted;
    if (!def || (moves(def) && this.entities.filter((e) => moves(e.def)).length >= MAX_ENTITIES)) return undefined;
    const maxHp = options.maxHp ?? def.hp;
    const entity: Entity = {
      id: `e${this.nextId++}`, kind, def, pos: [...pos], vel: [0, 0, 0], yaw: options.yaw ?? 0, hp: maxHp, maxHp,
      faction: options.faction ?? def.faction, state: { ...options.state }, onGround: false, blocked: false, walk: [0, 0], push: [0, 0], age: 0, memory: {},
    };
    this.all.set(entity.id, entity);
    if (def.saved) this.markDirty();
    this.sent.set(entity.id, JSON.stringify(view(entity)));
    this.broadcast({ type: 'entity_spawn', entities: [view(entity)] });
    return entity;
  }

  despawn(entity: Entity, died = false): void {
    if (!this.all.delete(entity.id)) return;
    this.sent.delete(entity.id);
    if (entity.def.saved) this.markDirty();
    this.broadcast({ type: 'entity_remove', ids: [entity.id], died });
  }

  /** Hurts an entity. `from` pushes it away from that point. */
  damageEntity(entity: Entity, amount: number, by: HurtBy = {}, from?: Vec3): void {
    if (!this.all.has(entity.id) || entity.def.flies || entity.def.item || entity.def.safe || entity.hp <= 0 || !(amount > 0) || this.spared(entity, by)) return;
    // Players never hurt what is planted, and nothing does while its mod is off.
    if (entity.def.planted && (by.player || (entity.def.mod && !this.mod(entity.def.mod)))) return;
    const behaviour = behaviours.get(entity.kind);
    this.guard(entity.kind, () => { amount = behaviour?.takes?.(entity, this, amount) ?? amount; });
    entity.hp = Math.max(0, entity.hp - amount);
    if (entity.def.saved) this.markDirty();
    if (from && !entity.def.rooted) {
      const d = flat(entity.pos, from) || 1;
      entity.push = [((entity.pos[0] - from[0]) / d) * 7, ((entity.pos[2] - from[2]) / d) * 7];
      if (entity.onGround) entity.vel[1] = 5;
    }
    this.broadcast({ type: 'entity_damage', id: entity.id, amount, hp: entity.hp });
    this.guard(entity.kind, () => behaviour?.hurt?.(entity, this, amount, by));
    if (entity.hp > 0) return;
    this.guard(entity.kind, () => behaviour?.died?.(entity, this, by));
    this.each((s) => s.entityDied?.(this, entity, by));
    this.despawn(entity, true);
  }

  /** Whether this blow or shot would do it no harm, by its kind's own rule. */
  spared(entity: Entity, by: HurtBy): boolean { return !!behaviours.get(entity.kind)?.spared?.(entity, by); }

  // ---- finding and moving ----

  nearestPlayer(pos: Vec3, range = Infinity): GamePlayer | undefined { return nearest(this.alive, pos, range); }

  nearestEntity(pos: Vec3, faction: Faction, range = Infinity, match: (e: Entity) => boolean = () => true): Entity | undefined {
    return nearest(this.entities.filter((e) => !e.def.item && e.faction === faction && match(e)), pos, range);
  }

  /** The closest thing Pip built, measured to its edge. Hand-placed blocks aren't registered as structures. */
  nearestStructure(pos: Vec3, range = Infinity): WorldObject | undefined {
    let best: WorldObject | undefined;
    let least = range;
    for (const o of this.state.objects.values()) {
      if (o.natural) continue;
      const d = Math.hypot(...pos.map((v, i) => Math.max(o.min[i] - v, 0, v - o.max[i] - 1)));
      if (d <= least) { least = d; best = o; }
    }
    return best;
  }

  /** True if no solid or leafy block is in the way. */
  canSee(from: Vec3, to: Vec3): boolean {
    // Plants are too small to hide behind.
    const world = { getBlock: (x: number, y: number, z: number) => { const id = this.getBlock(x, y, z); return isPlant(id) || isCrop(id) ? B.air : id; } } as World;
    const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const length = Math.hypot(...d);
    if (length < 0.01) return true;
    const hit = raycast(world, from, d, length, false);
    // A hit in the last cell is the target's own spot.
    return !hit || hit.block.every((v, i) => v === Math.floor(to[i]));
  }
  eyes(e: Entity | GamePlayer): Vec3 { return [e.pos[0], e.pos[1] + ('def' in e ? e.def.height * 0.8 : EYE_HEIGHT), e.pos[2]]; }

  /** Walks toward a point this tick, turning to face it. Goes round simple walls by feel; there is no real path finding. */
  moveToward(entity: Entity, to: Vec3, speed = entity.def.speed): void {
    const direct = Math.atan2(to[2] - entity.pos[2], to[0] - entity.pos[0]);
    if (flat(entity.pos, to) < 0.05) return;
    const m = entity.memory;
    if (entity.blocked && !(m.detour > entity.age)) {
      m.side = m.detour && entity.age - m.detour < 0.5 ? -(m.side ?? 1) : Math.random() < 0.5 ? 1 : -1;
      m.detour = entity.age + 0.8;
    }
    const angle = direct + (m.detour > entity.age ? m.side * 1.2 : 0);
    entity.walk = [Math.cos(angle) * speed, Math.sin(angle) * speed];
    entity.yaw = Math.atan2(-entity.walk[0], -entity.walk[1]);
  }

  moveAway(entity: Entity, from: Vec3, speed = entity.def.speed): void {
    this.moveToward(entity, [2 * entity.pos[0] - from[0] + 0.01, entity.pos[1], 2 * entity.pos[2] - from[2]], speed);
  }

  face(entity: Entity, to: Vec3): void { entity.yaw = Math.atan2(entity.pos[0] - to[0], entity.pos[2] - to[2]); }

  jump(entity: Entity, speed = 8.8): void { if (entity.onGround) entity.vel[1] = speed; }

  // ---- blocks ----

  getBlock(x: number, y: number, z: number): number { return this.state.wet(x, y, z); }
  /** Changes a block for everyone. Sent at the end of the tick. */
  setBlock(x: number, y: number, z: number, block: number): boolean { return y > 1 && this.state.set(x, y, z, block); }

  // ---- settings, data and events ----

  mod(id: string): boolean { return modOn(this.settings, id); }
  options<T extends Record<string, SettingValue>>(feature: string): T { return featureSettings<T>(this.settings, feature); }

  changeSettings(patch: unknown): void {
    const before = this.settings;
    const next = patchSettings(before, patch);
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    this.settings = next;
    this.markDirty();
    this.broadcast({ type: 'settings', settings: next });
    this.each((s) => s.settingsChanged?.(this, before));
  }

  /** A feature's own object, saved with the world. Change it in place, then call markDirty. Plain JSON only. */
  data<T extends object>(feature: string, fresh: () => T): T {
    return (Object.hasOwn(this.saved, feature) ? this.saved[feature] : (this.saved[feature] = fresh())) as T;
  }
  /** The same, but forgotten when the world closes. */
  scratch<T extends object>(feature: string, fresh: () => T): T {
    if (!this.temporary.has(feature)) this.temporary.set(feature, fresh());
    return this.temporary.get(feature) as T;
  }
  markDirty(): void { this.state.dirty = true; }

  startEvent(name: string, payload: Record<string, unknown> = {}): void {
    this.events.set(name, { payload, at: this.clock });
    this.broadcast({ type: 'world_event', name, active: true, payload, elapsed: 0 });
  }
  stopEvent(name: string, payload: Record<string, unknown> = {}): void {
    const event = this.events.get(name);
    if (!event) return;
    this.events.delete(name);
    this.broadcast({ type: 'world_event', name, active: false, payload, elapsed: this.clock - event.at });
  }
  /** Seconds since an event started, or undefined if it isn't on. */
  eventAge(name: string): number | undefined {
    const event = this.events.get(name);
    return event && this.clock - event.at;
  }

  // ---- called by the server ----

  attack(player: GamePlayer, id: string): void {
    const entity = this.all.get(id);
    if (!entity || entity.def.flies || entity.def.item || entity.def.planted || !this.ready(player)) return;
    if (!this.inReach(player, entity)) return;
    // Nothing is hurt, worn or joined in with; it only hears of it.
    if (entity.def.safe || this.spared(entity, { player })) {
      this.lastAttack.set(player, this.clock);
      this.guard(entity.kind, () => behaviours.get(entity.kind)?.hurt?.(entity, this, 0, { player }));
      return;
    }
    this.damageEntity(entity, this.swing(player, entity), { player }, player.pos);
  }

  /** Whether a player can swing again yet. */
  ready(player: GamePlayer): boolean { return !player.vitals.dead && this.clock - (this.lastAttack.get(player) ?? -1) >= ATTACK_WAIT; }

  /** A swing that lands: how hard it is, with what is in hand. `entity` is left out for a blow on another player. */
  swing(player: GamePlayer, entity?: Entity): number {
    this.lastAttack.set(player, this.clock);
    let amount = ATTACK_DAMAGE;
    this.each((s) => { amount = s.playerAttacks?.(this, player, entity, amount) ?? amount; });
    return amount;
  }

  interact(player: GamePlayer, target: { id?: string; block?: Vec3 }): void {
    if (player.vitals.dead) return;
    const entity = target.id ? this.all.get(target.id) : undefined;
    if (entity && this.inReach(player, entity)) this.guard(entity.kind, () => behaviours.get(entity.kind)?.interact?.(entity, this, player));
    const { block } = target;
    if (block && Math.hypot(...this.eyes(player).map((v, i) => v - block[i] - 0.5)) <= 8) this.byHand(() => this.each((s) => s.useBlock?.(this, player, block)));
  }

  message(player: GamePlayer, name: string, data: unknown): void {
    if (hostMessages.has(name) && !isHost(player)) return;
    this.guard(name, () => clientMessages.get(name)?.(this, player, data));
    this.link.flushEdits();
  }

  /** A change by hand: false if a feature or being out of health forbids it. */
  edit(player: GamePlayer, edit: Edit): boolean {
    if (player.vitals.dead) return false;
    let allowed = true;
    this.each((s) => { if (s.allowEdit?.(this, player, edit) === false) allowed = false; });
    if (!allowed) return false;
    const previous = this.getBlock(edit[0], edit[1], edit[2]);
    this.byHand(() => { if (this.state.set(...edit)) this.each((s) => s.edited?.(this, player, edit, previous)); });
    return true;
  }

  /** What changes meanwhile is the player's own doing, and is noted as placed by hand. */
  private byHand(run: () => void): void {
    this.state.byPlayer = true;
    try { run(); } finally { this.state.byPlayer = false; }
  }

  tick(dt = TICK): void {
    this.clock += dt;
    this.each((s) => s.tick?.(this, dt));
    const players = this.players;
    // Slow healing in creative. Survival decides about healing itself.
    if (this.settings.mode === 'creative' && Math.floor(this.clock / 2) !== Math.floor((this.clock - dt) / 2)) {
      for (const player of players) if (this.sinceHurt(player) > 5) this.healPlayer(player, 1);
    }
    for (const entity of this.entities) {
      if (!this.all.has(entity.id) || (!entity.def.flies && !players.some((p) => flat(p.pos, entity.pos) <= ACTIVE_RANGE))) continue;
      entity.age += dt;
      entity.walk = [0, 0];
      this.guard(entity.kind, () => behaviours.get(entity.kind)?.tick?.(entity, this, dt));
      if (!this.all.has(entity.id) || entity.def.flies || entity.def.item || entity.def.planted) continue;
      const inWater = isWet(this.getBlock(Math.floor(entity.pos[0]), Math.floor(entity.pos[1] + 0.2), Math.floor(entity.pos[2])));
      for (const i of [0, 1] as const) {
        entity.vel[i * 2] = entity.walk[i] * (inWater ? 0.6 : 1) * (entity.slow ?? 1) + entity.push[i];
        entity.push[i] = Math.abs(entity.push[i]) < 0.1 ? 0 : entity.push[i] * Math.exp(-6 * dt);
      }
      entity.slow = undefined;
      moveBody(this.state.wet, entity, entity.def.width, entity.def.height, dt, entity.def.rooted ? undefined : flowPush(this.state.wet, entity.pos));
      if (entity.pos[1] < -10) this.despawn(entity);
    }
    this.sendChanges();
    this.link.flushEdits();
  }

  private inReach(player: GamePlayer, entity: Entity): boolean {
    // A little extra, because what the player saw is a moment old.
    return distanceToEntity(entity, this.eyes(player)) <= REACH + 1;
  }

  private sendChanges(): void {
    const changes: EntityChange[] = [];
    for (const entity of this.all.values()) {
      const now = view(entity);
      const text = JSON.stringify(now);
      const before = this.sent.get(entity.id);
      if (text === before) continue;
      this.sent.set(entity.id, text);
      const old = JSON.parse(before!) as EntityView;
      const change: Record<string, unknown> = { id: entity.id };
      for (const key of ['pos', 'vel', 'yaw', 'hp', 'maxHp', 'faction', 'state'] as const) if (JSON.stringify(now[key]) !== JSON.stringify(old[key])) change[key] = now[key];
      changes.push(change as EntityChange);
    }
    if (changes.length) this.broadcast({ type: 'entity_update', changes });
  }

  private each(run: (system: System) => void): void { for (const s of systems) this.guard(s.id, () => run(s)); }

  /** One broken feature must not stop the world. Each problem is logged once. */
  private guard(who: string, run: () => void): void {
    try { run(); } catch (err) {
      const what = `${who}: ${(err as Error)?.message}`;
      if (!this.complaints.has(what)) { this.complaints.add(what); console.error(`feature ${who} failed:`, err); }
    }
  }
}

function view({ id, kind, pos, vel, yaw, hp, maxHp, faction, state }: Entity): EntityView {
  return { id, kind, pos: roundVec(pos), vel: roundVec(vel), yaw: round(yaw), hp, maxHp, faction, state: { ...state } };
}

function nearest<T extends { pos: Vec3 }>(list: T[], pos: Vec3, range: number): T | undefined {
  let best: T | undefined;
  let least = range;
  for (const item of list) {
    const d = Math.hypot(item.pos[0] - pos[0], item.pos[1] - pos[1], item.pos[2] - pos[2]);
    if (d <= least) { least = d; best = item; }
  }
  return best;
}
