/**
 * Players that do anything a player can, at random, and a world that has to stay right (random-rules.ts).
 *
 *   npm run random-player                        20 worlds, a minute of play in each
 *   npm run random-player -- --seed 7            world 7 again, exactly as it was
 *   npm run random-player -- --seeds 200 --minutes 5
 *   --players 4, --show (every step as it happens), --stop (at the first world that breaks a rule)
 *
 * The real server runs in this process with pretend time and pretend wires (pretend.ts), so a minute of play takes about
 * a second, and the same seed plays the same game. The players walk with the browser game's own movement.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ANIMALS, B, BLOCKS, CREATURES, DEW, HOTBAR_SLOTS, MARKER_COLOURS, MARKER_ICONS, allItems, allMods, blockItem, bookRecipes, canCraft, digSeconds, facingFromYaw, isSolid, isWet, itemDef,
  placement, raycast, settingFields, smeltRecipe, fuelSeconds, type Stack, type Vec3, type ServerMessage,
} from '@speech-craft/shared';
import { Player as Body } from '../../client/src/player';
import { TICK } from '../../server/src/game';
import type { SurvivalRecord } from '../../server/src/inventory';
import type { Room } from '../../server/src/rooms';
import { SLICE } from '../../server/src/save-file';
import { startServer } from '../../server/src/server';
import type { GameState } from '../../server/src/state';
import { Worlds } from '../../server/src/worlds';
import { Bot } from './bot';
import { PretendClock, pretendWire, type Wire } from './pretend';
import { random } from './random';
import { Broken, change, count, dewWatch, disagreements, inside, soundNumbers, soundStacks, words, type Count, type Seen } from './random-rules';

export interface RandomOptions { seed: number; minutes?: number; players?: number; /** A folder whose saved world (world.json) they play in, in place of a new one. It is only read. */ from?: string; /** What the first players are called, such as one whose things that world keeps. */ names?: string[]; /** Every step a player takes. */ onAct?: (line: string) => void; /** Each beat of the world, for a film of it. */ onBeat?: (room: Room) => void }
export interface RandomReport { seed: number; ticks: number; acts: Record<string, number>; deaths: number; blocks: number; checks: number; /** Made while they played. */ saves: number }
export class RandomFailure extends Error {
  constructor(readonly seed: number, readonly tick: number, readonly cause: Error, readonly acts: readonly string[]) {
    super(`seed ${seed}, ${(tick * TICK).toFixed(1)} s in: ${cause.message}`);
  }
}

const BEAT = TICK * 1000;
/** How often everything is brought to a stop and compared, and how often it is saved and read back. */
const COMPARE = 15 * 10;
const SAVE = 15 * 30;

const KIT: [string, number][] = [
  ['log', 24], ['planks', 64], ['cobble', 64], ['dirt', 40], ['stick', 16], ['workbench', 1], ['furnace', 2], ['chest', 3], ['coal', 12], ['iron_ore', 9], ['wooden_pickaxe', 1],
  ['stone_pickaxe', 1], ['stone_axe', 1], ['stone_shovel', 1], ['stone_sword', 1], ['stone_hoe', 1], ['bow', 1], ['arrow', 20], ['bucket', 2], ['water_bucket', 1], ['boat', 1], ['fishing_rod', 1],
  ['map', 1], ['bread', 8], ['apple', 12], ['torch', 16], ['door', 2], ['ladder', 8], ['bed', 1], ['iron_helmet', 1], ['iron_chest', 1], ['cloth_legs', 1], ['shield', 1], ['stone_slab', 9], ['wheat_seeds', 8], ['sapling', 4],
];
/** Said to Pip, who has his offline rules. */
const ASKS = [
  'build me a house here', 'build a small tower', 'undo that', 'undo', 'redo', 'yes', 'no', 'make it bigger', 'remove it', 'make a pond', 'plant some wheat', 'make it night', 'make it day',
  'make it rain', 'clear the sky', 'move it over there', 'build a wall', 'craft some sticks', 'craft a chest', 'fight that creature', 'stop fighting', 'take this', 'give it back', 'turn it into stone',
  'build a bridge', 'how do I make a pickaxe?', 'is there anything to find here?', 'make a waterfall', 'come here', 'put a door on it',
];
const NAMES = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay'];

/** These only move things about: not one item more or less in the world. */
const MOVES = new Set(['cursor:act', 'containers:move', 'containers:quick', 'containers:close', 'survival:move', 'survival:quick', 'survival:select', 'survival:dig', 'armor:wear', 'armor:off', 'armor:block', 'pip:give', 'pip:take', 'tools:act', 'tools:draw', 'furniture:up', 'furniture:facing', 'furniture:agree', 'boats:move', 'boats:leave', 'map:mark', 'map:unmark', 'animals:hold', 'animals:name', 'animals:mode', 'animals:call']);
/** Now and then found with what is dug. */
const FOUND = new Set(['berries', 'apple', 'sapling']);

type Act = Generator<void, void, void>;

/** A save as one piece of text, made without a pause. */
export const wholeSave = (s: GameState): string => JSON.stringify({
  version: 1, seed: s.seed, generator: s.gen, time: s.time, weather: s.weather, nextObject: s.nextObject, lastObjectId: s.lastObjectId,
  lastBy: [...s.lastBy], edits: s.world.serializeEdits(), flow: [...s.world.flowCells()], stirred: [...s.stirred.keys()], hands: s.hands.save(), handSeq: s.hands.seq,
  containers: s.containers, broken: [...s.broken], objects: [...s.objects.values()], undo: s.undoStack, redo: s.redoStack, game: s.collectExtra(),
});

export async function randomPlay({ seed, minutes = 1, players: many = 3, from, names = [], onAct, onBeat }: RandomOptions): Promise<RandomReport> {
  const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-random-'));
  if (from) copyFileSync(join(from, 'world.json'), join(dataDir, 'world.json'));
  const realRandom = Math.random;
  const realError = console.error;
  const next = random(seed);
  // The server's own chance, apart from the players', so that one more roll there doesn't change what they do.
  Math.random = random(seed ^ 0x5eed);
  const clock = new PretendClock();
  // The world goes on after every piece of a save, so that a save lasts for many beats.
  const slice = SLICE.ms;
  SLICE.ms = 0;
  const whole = (n: number) => Math.floor(next() * n);
  const pick = <T>(list: readonly T[]): T => list[whole(list.length)];
  const chance = (p: number) => next() < p;

  const acts: string[] = [];
  const done: Record<string, number> = {};
  const report: RandomReport = { seed, ticks: 0, acts: done, deaths: 0, blocks: 0, checks: 0, saves: 0 };
  let tick = 0;
  let failed: Error | undefined;
  const fail = (err: Error) => { failed ??= err; };
  console.error = (...what: unknown[]) => fail(new Broken('The server has no errors', what.map((w) => (w instanceof Error ? w.stack ?? w.message : String(w))).join(' ')));

  const env = { EFFECTS_DECIDERS: 'rules', EFFECTS_REPLIES: 'templates' } as NodeJS.ProcessEnv;
  const start = () => startServer({ port: 0, dataDir, seed: 1 + (seed % 9973), env });
  let server!: Awaited<ReturnType<typeof start>>;
  let room!: Room;
  /** A turn of Node's own loop, for the promises of Pip's turn. */
  const settlePromises = () => new Promise<void>((r) => { setImmediate(r); });

  /** Every save made while they play must hold the world as it was at the moment it began, to the letter. */
  function watchSaves(): void {
    const { state } = room;
    const { saveAside } = state;
    state.saveAside = async function (dir) {
      const want = wholeSave(state);
      const times = await saveAside.call(state, dir);
      report.saves++;
      const got = readFileSync(join(dir, 'world.json'), 'utf8');
      if (got === want) return times;
      const at = Math.max(0, [...want].findIndex((c, i) => c !== got[i]) - 100);
      fail(new Broken('A save is one moment of the world', `it should say ${want.slice(at, at + 200)} and says ${got.slice(at, at + 200)}`));
      return times;
    };
  }

  /** Watches the server's own beat: a thing may only come or go for a reason. */
  function watchBeat(): void {
    const { rooms } = server;
    const beat = rooms.tick.bind(rooms);
    rooms.tick = () => {
      if (room.players.size === 0) { beat(); return; }
      const before = count(room.game);
      const furnaces = new Map(Object.entries(room.state.containers).filter(([k]) => k.startsWith('furnace:')).map(([k, box]) => [k, box.slots.map((s) => s && { ...s })]));
      const old = new Set(room.game.entities.filter((e) => e.state.item && !e.state.owner && e.age > 299).map((e) => String(e.state.item)));
      const loose = room.game.entities.filter((e) => e.state.item && !e.state.owner).length;
      const died: string[] = [];
      const dew = dewWatch(room.game);
      let hurt = false;
      const { broadcast } = room.game;
      room.game.broadcast = function (msg) {
        if (msg.type === 'entity_remove' && msg.died) died.push(...msg.ids);
        if (msg.type === 'player_damage' || msg.type === 'entity_damage' || msg.type === 'entity_remove') hurt = true;
        broadcast.call(this, msg);
      };
      // Whether a block changed: a plant or a lamp that lost its hold falls as a thing.
      let changed = false;
      const { set } = room.state;
      room.state.set = function (...edit) { const did = set.apply(this, edit); changed ||= did; return did; };
      beat();
      room.state.set = set;
      room.game.broadcast = broadcast;
      const delta = change(before, count(room.game));
      const add = (item: string, n: number) => { const now = (delta.get(item) ?? 0) + n; if (now) delta.set(item, now); else delta.delete(item); };
      // What the furnaces burned and baked.
      for (const [key, slots] of furnaces) {
        const now = room.state.containers[key]?.slots;
        if (!now) continue;
        slots.forEach((was, i) => {
          const is = now[i];
          if (was) add(was.item, was.count);
          if (is) add(is.item, -is.count);
        });
        const [ore, , out] = slots;
        const recipe = ore ? smeltRecipe(ore.item) : undefined;
        const used = (ore?.count ?? 0) - (now[0]?.count ?? 0);
        const baked = (now[2]?.count ?? 0) - (out?.count ?? 0);
        const burnt = (slots[1]?.count ?? 0) - (now[1]?.count ?? 0);
        if (used < 0 || used > 1 || baked !== used * (recipe?.output.count ?? 0) || burnt < 0 || burnt > 1) fail(new Broken('A furnace gives what it is given', `${key} went from ${JSON.stringify(slots)} to ${JSON.stringify(now)}`));
      }
      // Walking up to a Dewcup collects what it has gathered.
      const collected = dew();
      if (collected > 0) add(DEW, -collected);
      for (const [item, n] of [...delta]) {
        const def = itemDef(item);
        // Lay too long, or made way for something newer.
        if (n < 0 && (old.has(item) || loose >= 99)) delta.delete(item);
        // Worn out by a blow taken or given: a tool, a shield, armor or Pip's.
        else if (n < 0 && hurt && (def?.tool || def?.armor || def?.uses)) delta.delete(item);
        // Loot, a gift, or a plant or lamp that lost its hold.
        else if (n > 0 && (died.length || hurt || changed)) delta.delete(item);
      }
      if (delta.size) fail(new Broken('Nothing comes from nowhere or gets lost', `${words(delta)} in a beat of the world, with nobody doing anything`));
    };
  }

  /** Watches one message being handled. */
  function watch(who: Actor, text: string, hand: () => void): void {
    const { game } = room;
    const player = room.players.get(who.bot.id);
    const msg = JSON.parse(text) as Record<string, any>;
    const before = count(game);
    const survival = game.settings.mode === 'survival';
    const cell = msg.type === 'edit' ? [msg.x, msg.y, msg.z] as Vec3 : undefined;
    const was = cell ? game.getBlock(...cell) : 0;
    const record = player && survival ? game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} })).players[`@${player.name.toLowerCase()}`] : undefined;
    const loose = game.entities.filter((e) => e.state.item && !e.state.owner).length;
    // A chest in an old camp or ruin is filled when somebody first lays a hand on it.
    const treasure = () => game.data<{ opened: string[] }>('places', () => ({ opened: [] })).opened.length;
    const found = treasure();
    hand();
    if (failed || treasure() !== found) return;
    // An empty world is let go once it is saved. Whoever comes in next opens it afresh.
    room = server.rooms.get('main') ?? room;
    const delta = change(before, count(room.game));
    if (!delta.size) return;
    const wrong = (why: string) => fail(new Broken('Nothing is copied or lost', `${who.name}'s ${text.slice(0, 200)} made it ${words(delta)}${why}`));
    // A full ground lets the oldest go.
    if (loose >= 99) return;
    const name = msg.type === 'feature' ? String(msg.name) : String(msg.type);
    if (['hello', 'state', 'chat', 'character', 'respawn', 'attack', 'friendly-fire:hit'].includes(name) || MOVES.has(name)) {
      if (name === 'attack' || name === 'friendly-fire:hit') for (const [item, n] of delta) if (n > 0 || itemDef(item)?.tool || itemDef(item)?.armor || itemDef(item)?.uses) delta.delete(item);
      if (delta.size) wrong('');
      return;
    }
    const total = [...delta.values()].reduce((a, b) => a + b, 0);
    if (name === 'survival:craft') {
      const recipe = bookRecipes(game.settings).find((r) => r.id === msg.data.id);
      const times = recipe ? -(delta.get(Object.keys(recipe.inputs)[0]) ?? 0) / Object.values(recipe.inputs)[0] : 0;
      const want: Count = new Map(Object.entries(recipe?.inputs ?? {}).map(([item, n]) => [item, -n * times]));
      if (recipe) want.set(recipe.output.item, (want.get(recipe.output.item) ?? 0) + recipe.output.count * times);
      if (!(times >= 1) || change(want, delta).size) wrong(', which is not what the recipe says');
      return;
    }
    if (name === 'survival:eat') { if (total !== -1 || delta.size !== 1 || !itemDef([...delta.keys()][0])?.food) wrong(''); return; }
    if (cell) {
      if (!survival) { wrong(' in creative'); return; }
      if (msg.block === B.air) {
        const drops = BLOCKS[was]?.dig?.drops?.map((d) => d.item) ?? [blockItem(was)];
        // What stood on it or hung from it comes along.
        const got = [...delta].filter(([, n]) => n > 0);
        if (was === B.air && got.length) wrong(' from digging air');
        if (total > 12) wrong(' from one block');
        for (const [item, n] of got) if (drops.includes(item) && n > Math.max(1, ...(BLOCKS[was]?.dig?.drops?.map((d) => d.count) ?? [1])) + 1 && !FOUND.has(item)) wrong(', more than the block gives');
        for (const [item, n] of delta) if (n < 0 && !itemDef(item)?.tool) wrong(' by digging');
      } else {
        for (const [item, n] of delta) if (n > 0 ? item !== 'bucket' && total > 0 : n !== -1) wrong(' by placing');
      }
      return;
    }
    // Pip builds from the bag, a boat goes into the water, seeds are found by tilling: not counted, only looked at in `soundStacks`.
    if (name === 'interact' && record && [...delta.values()].some((n) => n < -1)) wrong('');
  }

  class Actor {
    bot!: Bot;
    wire?: Wire;
    body!: Body;
    seen!: Seen;
    act?: Act;
    readonly session: string;
    keys = new Set<string>();
    slot = 0;
    /** What the server says is open, and whether they sit or lie. */
    view: any = null;
    resting = false;
    stuckFor = 0;
    downFor = 0;
    waitFor = 0;

    constructor(readonly name: string, i: number) { this.session = `random-player-${i}`; }
    get here(): boolean { return !!this.wire && !this.bot.closed && !!this.bot.welcome; }
    get bag(): (Stack | null)[] { return this.seen.bag ?? []; }
    get survival(): boolean { return (this.seen.settings as any)?.mode === 'survival'; }
    get dead(): boolean { return !!(this.seen.vitals as any)?.dead; }
    get = (x: number, y: number, z: number): number => this.bot.world.getBlock(x, y, z);

    note(what: string): void {
      const line = `${(tick * TICK).toFixed(1).padStart(6)} s  ${this.name}  ${what}`;
      acts.push(line);
      if (acts.length > 4000) acts.shift();
      onAct?.(line);
      const kind = what.split(' ')[0];
      done[kind] = (done[kind] ?? 0) + 1;
    }
    tell(name: string, data: unknown = {}): void { this.bot.send({ type: 'feature', name, data }); }

    join(): void {
      const late = 5 + whole(120);
      this.wire = pretendWire(() => late + next() * 30, (text, hand) => watch(this, text, hand));
      server.connect(this.wire.server, { owner: true });
      this.act = undefined;
      this.view = null;
      this.resting = false;
      const seen = (this.seen = {} as Seen);
      const bot = (this.bot = Bot.over(this.wire.page, { name: this.name, session: this.session, optimistic: true, keep: false }));
      seen.bot = bot;
      bot.onMessage = (msg) => this.hear(msg);
    }

    private hear(msg: ServerMessage): void {
      const { seen, bot } = this;
      switch (msg.type) {
        case 'welcome': {
          const at = msg.resumed && this.body ? this.body.pos : [...msg.spawn] as Vec3;
          this.body = new Body(bot.world);
          this.body.pos = [...at];
          bot.pos = [...at];
          seen.vitals = msg.vitals; seen.settings = msg.settings;
          break;
        }
        case 'teleport': this.body.pos = [...msg.pos]; this.body.vel = [0, 0, 0]; break;
        case 'vitals': seen.vitals = structuredClone(msg.vitals); break;
        case 'settings': seen.settings = msg.settings; this.body.flying &&= !this.survival; break;
        case 'player_damage': if (msg.id === bot.id && msg.push) this.body.push(msg.push); break;
        case 'player_death': if (msg.id === bot.id) { report.deaths++; this.note('dies'); } break;
        case 'feature': {
          const data = msg.data as any;
          if (msg.name === 'survival:bag') seen.bag = structuredClone(data.slots);
          else if (msg.name === 'cursor:held') seen.hand = structuredClone(data);
          else if (msg.name === 'containers:view') this.view = data;
          else if (msg.name === 'furniture:pose' && data.id === bot.id) this.resting = !!data.kind;
        }
      }
    }

    /** One fifteenth of a second. */
    beat(): void {
      if (!this.wire || this.bot.closed) { if (this.waitFor-- <= 0) { this.note('comes back'); this.join(); } return; }
      if (!this.bot.welcome) return;
      if (this.dead) {
        this.act = undefined; this.keys.clear(); this.view = null;
        if (++this.downFor > 20) { this.downFor = 0; this.note('tries again'); this.bot.send({ type: 'respawn' }); }
        return;
      }
      this.downFor = 0;
      if (this.survival) this.body.flying = false;
      if (!this.act || this.act.next().done) this.act = this.choose();
      if (!this.wire || this.bot.closed || !this.bot.welcome) return;
      if (!this.resting) { this.body.update(TICK / 2, this.keys); this.body.update(TICK / 2, this.keys); }
      if (!this.body.pos.every(Number.isFinite)) fail(new Broken('Every number is a number', `${this.name} is at ${this.body.pos}`));
      this.bot.moveTo([...this.body.pos], this.body.yaw, this.body.pitch);
      this.stuckFor = !this.resting && inside(this.bot) ? this.stuckFor + 1 : 0;
      if (this.stuckFor > 45) fail(new Broken('Nobody is stuck', `${this.name} has been inside a block for 3 s, at ${this.body.pos}`));
      if (tick % 15 === 0 && !this.resting) this.mayLeave();
    }

    /** Beside a way out, a body that heads for it gets there: tried on a stand-in, so that nothing in the game changes. */
    private mayLeave(): void {
      const [x, y, z] = this.body.pos.map(Math.floor) as Vec3;
      const wet = isWet(this.get(x, y, z)) && this.get(x, y, z) === B.water;
      if (!wet && !(this.body.onGround && isSolid(this.get(x, y - 1, z)))) return;
      let top = y;
      while (wet && this.get(x, top + 1, z) === B.water) top++;
      if (wet && top > y) return;
      // Plain ground all round, or this simple look at it would be wrong.
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 3; dy++) {
        const b = this.get(x + dx, y + dy, z + dz);
        if (b !== B.air && b !== B.water && !(isSolid(b) && !BLOCKS[b].shape)) return;
      }
      const clear = (cx: number, cy: number, cz: number) => this.get(cx, cy, cz) === B.air;
      if (!clear(x, y + 1, z) || !clear(x, y + 2, z) || (wet && !clear(x, y + 3, z))) return;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        // From water: the bank is level with its top, or one higher. From land: the same height, or one up.
        const feet = [wet ? y + 1 : y, wet ? y + 2 : y + 1].find((h) => isSolid(this.get(x + dx, h - 1, z + dz)) && clear(x + dx, h, z + dz) && clear(x + dx, h + 1, z + dz));
        if (feet === undefined || (feet === y + 2 && !clear(x + dx, y + 3, z + dz))) continue;
        const twin = new Body(this.bot.world);
        twin.pos = [x + 0.5, this.body.pos[1], z + 0.5];
        twin.yaw = Math.atan2(-dx, -dz);
        let out = false;
        for (let i = 0; i < 90 && !out; i++) {
          twin.update(1 / 30, new Set(['KeyW', 'Space']));
          out = Math.floor(twin.pos[0]) === x + dx && Math.floor(twin.pos[2]) === z + dz && twin.pos[1] >= feet - 0.01;
        }
        report.checks++;
        if (!out) fail(new Broken('Nobody is stuck', `from ${[x, y, z]}${wet ? ', in water,' : ''} nobody gets to ${[x + dx, feet, z + dz]} right beside it: after 3 s of trying they are at ${twin.pos.map((n) => n.toFixed(2))}`));
      }
    }

    // ---- what they may do ----

    private hit() { return raycast(this.bot.world, this.body.eye, this.body.direction, 6, false); }
    private look(at: Vec3): void {
      const [ex, ey, ez] = this.body.eye;
      const d = [at[0] - ex, at[1] - ey, at[2] - ez];
      this.body.yaw = Math.atan2(-d[0], -d[2]);
      this.body.pitch = Math.max(-1.55, Math.min(1.55, Math.atan2(d[1], Math.hypot(d[0], d[2]))));
    }
    private hold(match: (s: Stack) => boolean): boolean {
      const fits = this.bag.slice(0, HOTBAR_SLOTS).flatMap((s, i) => (s && match(s) ? [i] : []));
      if (!fits.length) return false;
      this.slot = pick(fits);
      this.tell('survival:select', { slot: this.slot });
      return true;
    }
    /** Brings something from the back of the bag to the front first, as a player does. */
    private fetch(match: (s: Stack) => boolean): boolean {
      if (this.hold(match)) return true;
      const i = this.bag.findIndex((s) => s && match(s));
      if (i < 0) return false;
      const to = whole(HOTBAR_SLOTS);
      this.tell('survival:move', { from: { area: 'bag', index: i }, to: { area: 'bag', index: to } });
      return false;
    }

    private choose(): Act {
      this.keys.clear();
      const list: [number, () => Act][] = [
        [14, () => this.wander()], [16, () => this.dig()], [14, () => this.place()], [6, () => this.craft()], [12, () => this.tidy()], [9, () => this.useStation()],
        [3, () => this.eat()], [3, () => this.toss()], [8, () => this.fight()], [3, () => this.useThing()], [3, () => this.oddJob()], [2, () => this.askPip()], [1, () => this.chat()],
        [1.2, () => this.settings()], [1.5, () => this.goAway()], [0.6, () => this.becomeAnother()], [1.5, () => this.wear()], [2.5, () => this.callTrouble()],
      ];
      let roll = next() * list.reduce((n, [w]) => n + w, 0);
      return (list.find(([w]) => (roll -= w) < 0) ?? list[0])[1]();
    }

    private *wander(): Act {
      this.body.yaw = next() * Math.PI * 2;
      const keys = ['KeyW', ...(chance(0.4) ? ['Space'] : []), ...(chance(0.3) ? ['ShiftLeft'] : []), ...(chance(0.2) ? [pick(['KeyA', 'KeyD'])] : [])];
      if (!this.survival && chance(0.15)) this.body.flying = !this.body.flying;
      this.note(`walks ${keys.join('+')}${this.body.flying ? ', flying' : ''}`);
      this.keys = new Set(keys);
      for (let i = 10 + whole(60); i > 0; i--) {
        if (chance(0.03)) this.body.yaw += (next() - 0.5) * 2;
        yield;
      }
      this.keys.clear();
    }

    private *dig(): Act {
      // Somewhere they can reach: down, ahead, up or a block somebody placed.
      this.body.yaw = next() * Math.PI * 2;
      this.body.pitch = pick([-1.5, -1, -0.6, -0.2, 0.2, 0.9]);
      if (chance(0.5)) this.hold((s) => !!itemDef(s.item)?.tool);
      for (let n = 1 + whole(4); n > 0; n--) {
        yield;
        const hit = this.hit();
        if (!hit || hit.block[1] <= 1) return;
        const block = this.get(...hit.block);
        if (this.survival) {
          const stack = this.bag[this.slot];
          const need = digSeconds(block, stack ? itemDef(stack.item) : undefined);
          if (!(need < 8)) return;
          this.note(`digs ${BLOCKS[block]?.key} at ${hit.block}`);
          this.tell('survival:dig', { block: hit.block, slot: this.slot });
          for (let i = Math.ceil(need / TICK); i > 0; i--) yield;
        } else this.note(`breaks ${BLOCKS[block]?.key} at ${hit.block}`);
        this.bot.break(...hit.block);
      }
    }

    private *place(): Act {
      this.body.yaw = next() * Math.PI * 2;
      this.body.pitch = pick([-1.2, -0.9, -0.6, -0.3, 0]);
      const inBag = (s: Stack) => itemDef(s.item)?.block !== undefined;
      if (this.survival && !(chance(0.5) ? this.hold(inBag) : this.fetch(inBag))) return;
      const free = this.survival ? undefined : pick(allItems().filter((i) => i.block !== undefined && (!i.mod || (this.seen.settings as any).mods[i.mod]))).block!;
      for (let n = 1 + whole(5); n > 0; n--) {
        yield;
        const stack = this.bag[this.slot];
        const block = free ?? (stack ? itemDef(stack.item)?.block : undefined);
        const hit = this.hit();
        if (block === undefined || !hit) return;
        const edits = placement(this.get, block, facingFromYaw(this.body.yaw), hit);
        if (typeof edits === 'string' || this.body.blockedBy(edits)) { this.body.yaw += 0.7; continue; }
        this.note(`places ${BLOCKS[block]?.key} at ${edits[0].slice(0, 3)}`);
        this.bot.edit(...edits[0]);
        this.body.yaw += (next() - 0.5) * 0.6;
      }
    }

    private *craft(): Act {
      if (!this.survival) return;
      const have: Record<string, number> = {};
      for (const s of this.bag) if (s) have[s.item] = (have[s.item] ?? 0) + s.count;
      const recipes = bookRecipes((this.seen.settings as any)).filter((r) => canCraft(r, have) && r.place !== 'furnace' && (!r.place || r.place === this.view?.kind));
      const recipe = recipes.length && chance(0.95) ? pick(recipes) : pick(bookRecipes(this.seen.settings as any));
      this.note(`crafts ${recipe.id}`);
      this.tell('survival:craft', { id: recipe.id, ...(chance(0.15) ? { all: true } : {}) });
      yield;
    }

    /** Any move there is with the mouse in a window of slots. */
    private slotAct(): Record<string, unknown> {
      const areas: [string, number][] = [['bag', this.bag.length || 36], ['armor', 4], ['pip', 6], ...(this.view?.slots ? [['box', this.view.slots.length] as [string, number], ['box', this.view.slots.length] as [string, number], ['box', this.view.slots.length] as [string, number]] : [])];
      const spot = () => { const [area, size] = chance(0.6) ? areas[chance(0.5) && areas.length > 3 ? 3 : 0] : pick(areas); return { area, index: whole(size) }; };
      // Mostly where something is.
      const full = () => { const i = this.bag.flatMap((s, n) => (s ? [n] : [])); return i.length && chance(0.6) ? { area: 'bag', index: pick(i) } : spot(); };
      const button = chance(0.35) ? 2 : 0;
      const what = pick(['click', 'click', 'click', 'click', 'shift', 'shift', 'swap', 'drag', 'gather', 'drop', 'outside']);
      if (what === 'click' || what === 'gather') return { do: what, button, ...full() };
      if (what === 'shift') return { do: what, ...full() };
      if (what === 'swap') return { do: what, ...full(), hotbar: whole(HOTBAR_SLOTS) };
      if (what === 'drag') return { do: what, button, slots: Array.from({ length: 1 + whole(8) }, spot) };
      if (what === 'drop') return { do: what, ...full(), all: chance(0.3) };
      return { do: 'outside', button };
    }

    private *tidy(): Act {
      if (!this.survival && !this.view) return;
      for (let n = 3 + whole(12); n > 0; n--) {
        const act = this.slotAct();
        this.note(`moves ${JSON.stringify(act)}`);
        this.tell('cursor:act', act);
        if (chance(0.3)) yield;
      }
      if (chance(0.7)) this.tell('cursor:act', { do: 'close' });
      yield;
    }

    private near(match: (b: number) => boolean, r = 4): Vec3[] {
      const [x, y, z] = this.body.pos.map(Math.floor);
      const found: Vec3[] = [];
      for (let dx = -r; dx <= r; dx++) for (let dy = -2; dy <= 3; dy++) for (let dz = -r; dz <= r; dz++) if (match(this.get(x + dx, y + dy, z + dz))) found.push([x + dx, y + dy, z + dz]);
      return found;
    }

    private *useStation(): Act {
      const at = this.near((b) => /^(chest|furnace|furnace_lit|workbench)/.test(BLOCKS[b]?.key ?? ''));
      if (!at.length) {
        // None yet: put one down, close by.
        const key = pick(['chest', 'furnace', 'workbench', 'chest']);
        if (this.survival && !this.fetch((s) => s.item === key)) { yield; return; }
        this.body.pitch = -0.8;
        const hit = this.hit();
        const edits = hit && placement(this.get, B[key as keyof typeof B], facingFromYaw(this.body.yaw), hit);
        if (!edits || typeof edits === 'string' || this.body.blockedBy(edits)) return;
        this.note(`places ${key} at ${edits[0].slice(0, 3)}`);
        this.bot.edit(...edits[0]);
        for (let i = 0; i < 8; i++) yield;
        return;
      }
      const block = pick(at);
      this.note(`opens ${BLOCKS[this.get(...block)].key} at ${block}`);
      this.look(block.map((n) => n + 0.5) as Vec3);
      this.bot.send({ type: 'interact', block });
      for (let i = 0; i < 8; i++) yield;
      if (this.view?.kind === 'furnace') {
        const put = (match: (item: string) => boolean) => { const i = this.bag.findIndex((s) => s && match(s.item)); if (i >= 0) this.tell('cursor:act', { do: 'shift', area: 'bag', index: i }); };
        put((item) => !!smeltRecipe(item));
        put((item) => fuelSeconds(item) > 0);
      }
      yield* this.tidy();
      if (this.view?.kind === 'workbench') yield* this.craft();
      if (chance(0.4)) for (let i = whole(60); i > 0; i--) yield;
      // Broken with whatever is in it.
      if (chance(0.15)) {
        const stack = this.bag[this.slot];
        const seconds = this.survival ? digSeconds(this.get(...block), stack ? itemDef(stack.item) : undefined) : 0;
        this.note(`digs ${BLOCKS[this.get(...block)].key} at ${block}`);
        this.tell('survival:dig', { block, slot: this.slot });
        for (let i = Math.ceil(seconds / TICK); i > 0; i--) yield;
        this.bot.break(...block);
      }
      if (chance(0.8)) { this.tell('containers:close'); this.view = null; }
    }

    private *eat(): Act {
      if (this.survival && this.fetch((s) => !!itemDef(s.item)?.food)) { this.note('eats'); this.tell('survival:eat', { slot: this.slot }); }
      yield;
    }
    private *toss(): Act {
      if (!this.survival) return;
      const slot = whole(HOTBAR_SLOTS);
      this.note(`throws down slot ${slot}`);
      this.tell('cursor:act', { do: 'toss', slot, all: chance(0.2) });
      yield;
    }

    private *fight(): Act {
      // Now and then another player, whether that does harm or not.
      const other = [...this.bot.players].find(([, p]) => Math.hypot(...p.pos.map((v, i) => v - this.body.pos[i])) < 10);
      if (other && chance(0.3)) {
        this.note(`hits ${other[1].name}`);
        this.hold((s) => !!itemDef(s.item)?.tool);
        this.keys = new Set(['KeyW']);
        for (let i = 0; i < 30 && this.bot.players.has(other[0]); i++) {
          this.look(this.bot.players.get(other[0])!.pos);
          if (i % 8 === 7) this.tell('friendly-fire:hit', { id: other[0] });
          yield;
        }
        this.keys.clear();
        return;
      }
      const near = [...this.bot.entities].filter(([, e]) => e.kind !== 'dropped_item' && Math.hypot(...e.pos.map((v, i) => v - this.body.pos[i])) < 14);
      if (!near.length) return;
      const [id, e] = pick(near);
      this.hold((s) => itemDef(s.item)?.tool?.kind === 'sword');
      this.note(`${chance(0.75) ? 'fights' : 'uses'} ${e.kind}`);
      const use = acts.at(-1)!.includes('uses');
      this.keys = new Set(['KeyW', ...(chance(0.3) ? ['Space'] : [])]);
      for (let i = 0; i < 60 && this.bot.entities.has(id); i++) {
        this.look(this.bot.entities.get(id)!.pos);
        if (i % 8 === 7) { if (use) this.bot.send({ type: 'interact', id }); else this.bot.attack(id); }
        yield;
      }
      this.keys.clear();
      if (chance(0.5)) this.tell('boats:leave');
    }

    private *useThing(): Act {
      const at = this.near((b) => !!BLOCKS[b]?.furniture || /door|gate|bed/.test(BLOCKS[b]?.key ?? ''));
      if (!at.length) return;
      const block = pick(at);
      this.note(`uses ${BLOCKS[this.get(...block)].key} at ${block}`);
      this.bot.send({ type: 'interact', block });
      for (let i = whole(60); i > 0; i--) yield;
      if (this.resting) this.tell('furniture:up');
      yield;
    }

    private *oddJob(): Act {
      const [ground, water] = [this.near((b) => b === B.grass || b === B.dirt, 3), this.near((b) => b === B.water)];
      const jobs: [string, () => unknown][] = [];
      const holds = (id: string | RegExp) => this.survival && this.hold((s) => (typeof id === 'string' ? s.item === id : id.test(s.item)));
      if (ground.length) jobs.push(['tills', () => holds(/_hoe/) && this.tell('farming:till', { block: pick(ground) })]);
      if (water.length) jobs.push(['scoops', () => (!this.survival || holds('bucket')) && this.tell('water:scoop', { block: pick(water) })], ['boats', () => this.tell('boats:place', { block: pick(water) })], ['fishes', () => holds('fishing_rod') && this.tell('fishing:cast', { block: pick(water) })]);
      if (this.survival) jobs.push(['shoots', () => holds('bow') && this.tell('tools:draw')], ['marks', () => this.tell('map:mark', { x: this.body.pos[0], z: this.body.pos[2], label: 'Here', colour: whole(MARKER_COLOURS.length), icon: pick(MARKER_ICONS) })]);
      if (!jobs.length) return;
      const [name, run] = pick(jobs);
      this.note(name);
      run();
      for (let i = 10 + whole(name === 'fishes' ? 150 : 20); i > 0; i--) yield;
      if (name === 'shoots') this.tell('tools:shoot', { yaw: this.body.yaw, pitch: this.body.pitch });
      if (name === 'fishes') this.tell('fishing:pull');
    }

    private *askPip(): Act {
      const text = pick(ASKS);
      this.note(`asks "${text}"`);
      this.body.pitch = -0.4;
      const hit = this.hit();
      this.bot.send({ type: 'agent_request', text, view: { pos: this.bot.pos, yaw: this.body.yaw, pitch: this.body.pitch, hit: hit && { block: hit.block, adjacent: hit.adjacent } } });
      for (let i = 0; i < 30; i++) yield;
      if (chance(0.6)) this.tell('preview:answer', { answer: chance(0.7) ? 'yes' : 'no' });
    }
    private *chat(): Act { this.note('chats'); this.bot.chat(pick(['hello', 'look at this', 'over here!', 'ok'])); yield; }

    private *settings(): Act {
      const settings = this.seen.settings as any;
      let patch: Record<string, unknown>;
      const roll = next();
      // Mostly survival, where there is the most to go wrong.
      if (roll < 0.25) patch = { mode: settings.mode === 'creative' || chance(0.4) ? 'survival' : 'creative' };
      else if (roll < 0.45) patch = { peaceful: chance(0.3) };
      else if (roll < 0.65) patch = { mods: { [pick(allMods()).id]: chance(0.6) } };
      else {
        const feature = pick(['survival', 'tools', 'water', 'creatures', 'raid', 'weather', 'animals', 'garden', 'villagers', 'friendly-fire'].filter((f) => settingFields(f).length));
        const field = pick(settingFields(feature));
        const value = field.type === 'toggle' ? chance(0.5) : field.type === 'choice' ? pick(field.options).id : field.min + Math.round((next() * (field.max - field.min)) / field.step) * field.step;
        patch = { features: { [feature]: { [field.key]: value } } };
      }
      this.note(`sets ${JSON.stringify(patch)}`);
      this.bot.send({ type: 'settings', patch: patch as any });
      yield;
    }

    private *goAway(): Act {
      const cut = chance(0.5);
      this.waitFor = chance(0.7) ? whole(60) : 300 + whole(300);
      this.note(cut ? 'is cut off' : 'leaves');
      if (cut) this.wire!.page.terminate(); else this.wire!.page.close(1000);
      yield;
    }
    private *becomeAnother(): Act {
      const name = chance(0.5) ? this.name : `${this.name} two`;
      this.note(`becomes ${name}`);
      this.bot.send({ type: 'character', name, look: '' });
      for (let i = 0; i < 30; i++) yield;
    }
    private *wear(): Act {
      if (!this.survival) return;
      const i = this.bag.findIndex((s) => s && itemDef(s.item)?.armor);
      this.note('dresses');
      if (i >= 0 && chance(0.6)) this.tell('armor:wear', { from: i }); else this.tell('armor:off', { slot: whole(4) });
      if (chance(0.4)) this.tell(chance(0.5) ? 'pip:give' : 'pip:take', chance(0.5) ? { from: whole(this.bag.length || 1) } : { slot: whole(6) });
      yield;
    }
    private *callTrouble(): Act {
      const kind = pick([...CREATURES.map((c) => c.kind), ...CREATURES.map((c) => c.kind), ...ANIMALS.map((a) => a.kind), 'raid', 'raid']);
      this.note(`calls ${kind}`);
      if (ANIMALS.some((a) => a.kind === kind)) this.tell('animals:call', { kind });
      else if (kind === 'raid') this.tell('raid:start', { unpeace: true }); else this.tell('creatures:spawn', { kind, led: chance(0.3) });
      yield;
    }
  }

  const cast = Array.from({ length: many }, (_, i) => new Actor(names[i] ?? NAMES[i], i));

  /** Everything on its way arrives, with the world standing still, and every page must then show the same world. */
  async function compare(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      for (const a of cast) a.wire?.toServer();
      await settlePromises();
      clock.forward(BEAT);
      for (const a of cast) a.wire?.toPage();
      if (room.working === 0 && cast.every((a) => !a.wire?.toServer())) break;
    }
    const off = () => cast.filter((a) => a.here).flatMap((a) => disagreements(room, a.seen));
    let wrong = off();
    // Pip's big builds are shown part by part, over four seconds.
    for (let i = 0; i < 70 && wrong.length; i++) {
      for (const a of cast) a.wire?.toServer();
      await settlePromises();
      clock.forward(BEAT);
      for (const a of cast) a.wire?.toPage();
      wrong = off();
    }
    report.checks++;
    if (wrong.length) throw new Broken('Every page shows the same world', `${wrong.length} differences. ${wrong.slice(0, 4).join('; ')}`);
  }

  /** What is saved comes back the same. */
  async function reload(): Promise<void> {
    // One that is still being written has older things in it.
    await server.rooms.save(room);
    room.state.dirty = true;
    await server.rooms.save(room);
    const worlds = new Worlds(dataDir, 1);
    const again = worlds.open(room.id);
    const tidy = (state: typeof room.state) => {
      const extra = structuredClone(state.collectExtra()) as any;
      return JSON.parse(JSON.stringify({
        seed: state.seed, gen: state.gen, edits: state.world.serializeEdits().map(String).sort(), flow: [...state.world.flowCells()].map(String).sort(), objects: [...state.objects.values()].map((o) => o.id).sort(),
        containers: state.containers, hands: state.hands.save(), broken: [...state.broken].sort(), undo: state.undoStack.length, redo: state.redoStack.length, weather: state.weather, farm: [...state.farm].sort(), extra,
      }));
    };
    const [a, b] = [tidy(room.state), tidy(again)];
    report.checks++;
    for (const key of Object.keys(a)) if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) throw new Broken('A save loads the same', `${key} was ${JSON.stringify(a[key])?.slice(0, 400)} and came back as ${JSON.stringify(b[key])?.slice(0, 400)}`);
  }

  /** The server stops, saves and starts again. Nobody loses anything. */
  async function restart(): Promise<void> {
    acts.push(`${(tick * TICK).toFixed(1).padStart(6)} s  the server restarts`);
    done.restarts = (done.restarts ?? 0) + 1;
    // What was on its way is done first.
    for (const a of cast) a.wire?.toServer();
    await settlePromises();
    const before = count(room.game);
    for (const a of cast) if (a.here) a.wire!.page.terminate();
    const closing = server.close();
    clock.forward(400);
    await closing;
    const kept = change(before, count(room.game));
    if (kept.size) throw new Broken('Nothing is copied or lost', `stopping the server made it ${words(kept)}`);
    await open();
    const after = change(before, count(room.game));
    if (after.size) throw new Broken('A save loads the same', `after a restart there is ${words(after)}`);
    for (const a of cast) a.waitFor = whole(20);
  }

  async function open(): Promise<void> {
    server = await start();
    room = server.rooms.open('main')!;
    watchBeat();
    watchSaves();
  }

  try {
    await open();
    const { game } = room;
    // A saved world is played as it was saved.
    if (!from) {
      game.changeSettings({ mode: 'survival', peaceful: chance(0.3), features: { survival: { keepBag: chance(0.4) } } });
      room.state.setTime(next());
    }
    const { players } = game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} }));
    for (const a of cast) {
      const bag: (Stack | null)[] = Array.from({ length: 36 }, () => null);
      // A different part of the kit for each, in any order.
      for (const [item, n] of KIT) if (chance(0.6) && itemDef(item)) { const free = bag.flatMap((s, i) => (s ? [] : [i])); bag[pick(free)] = { item, count: Math.min(n, itemDef(item)!.stack) }; }
      // Whoever the world knows already keeps what they had.
      players[`@${a.name.toLowerCase()}`] ??= { bag };
      a.join();
    }
    for (const ticks = Math.round((minutes * 60) / TICK); tick < ticks && !failed; tick++) {
      for (const a of cast) { a.beat(); a.wire?.move(); }
      await settlePromises();
      clock.forward(BEAT);
      for (const a of cast) a.wire?.move();
      onBeat?.(room);
      soundStacks(room.game);
      if (tick % 5 === 0) soundNumbers(room);
      if (tick % COMPARE === COMPARE - 1 && !failed) await compare();
      if (tick % SAVE === SAVE - 1 && !failed) await reload();
      if (tick % (15 * 60) === 15 * 40 && chance(0.5) && !failed) await restart();
      report.ticks = tick + 1;
    }
    if (failed) throw failed;
    report.blocks = room.state.world.editCount;
    return report;
  } catch (err) {
    throw new RandomFailure(seed, tick, (failed ?? err) as Error, acts);
  } finally {
    // Quietly, whatever state it is in.
    console.error = () => {};
    for (const a of cast) a.wire?.page.terminate();
    const closing = server?.close();
    clock.forward(400);
    await closing?.catch(() => {});
    clock.end();
    SLICE.ms = slice;
    Math.random = realRandom;
    console.error = realError;
    rmSync(dataDir, { recursive: true, force: true });
  }
}

/** What to show for a world that went wrong: the rule, the last things done, and how to see it again. */
export function story(f: RandomFailure, minutes: number, players: number, last = 25): string {
  return [
    `BROKEN  ${f.message}`,
    ...(f.cause instanceof Broken ? [] : [f.cause.stack ?? '']),
    '', `What was done just before:`, ...f.acts.slice(-last).map((l) => `  ${l}`),
    '', `Again: npm run random-player -- --seed ${f.seed} --minutes ${minutes} --players ${players}`,
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const number = (name: string, usual: number) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : usual);
  const [minutes, players] = [number('--minutes', 1), number('--players', 3)];
  const first = number('--seed', 1);
  const seeds = number('--seeds', args.includes('--seed') ? 1 : 20);
  let bad = 0;
  const totals: Record<string, number> = {};
  const started = performance.now();
  for (let seed = first; seed < first + seeds; seed++) {
    try {
      const r = await randomPlay({ seed, minutes, players, onAct: args.includes('--show') ? console.log : undefined });
      for (const [k, n] of Object.entries(r.acts)) totals[k] = (totals[k] ?? 0) + n;
      console.log(`seed ${seed}: held. ${Object.values(r.acts).reduce((a, b) => a + b, 0)} acts, ${r.deaths} deaths, ${r.blocks} blocks changed, ${r.checks} checks, ${r.saves} saves in play`);
    } catch (err) {
      if (!(err instanceof RandomFailure)) throw err;
      bad++;
      console.log(`\n${story(err, minutes, players)}\n`);
      const out = resolve(import.meta.dirname, '..', '..', '..', 'playtest', 'out', 'random-player');
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, `seed-${seed}.txt`), `${story(err, minutes, players, Infinity)}\n`);
      if (args.includes('--stop')) break;
    }
  }
  console.log(`\n${seeds} worlds, ${minutes} min of play each with ${players} players, in ${((performance.now() - started) / 1000).toFixed(1)} s: ${bad ? `${bad} broke a rule` : 'every rule held'}.`);
  console.log(`Done: ${Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  process.exit(bad ? 1 : 0);
}
