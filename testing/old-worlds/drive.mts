/**
 * Plays in ONE RELEASE'S OWN server and saves a small world (testing/old-worlds/make.mjs runs this inside an export of
 * that release). Everything from the game is imported from that export, never from this checkout, and each step happens
 * only where that release has the thing. It speaks the game's messages over a real socket, with pretend time.
 *
 * The one thing no message can do is fill a survival bag, so the bag is written into the release's own save between two
 * runs of its server, which then loads it.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { PretendClock } from '../../packages/bot/src/pretend';

type Vec = [number, number, number];
interface Stack { item: string; count: number; used?: number }

const [root, out, release] = process.argv.slice(2);
const load = (path: string) => import(pathToFileURL(join(root, 'packages', path)).href);
const shared: any = await load('shared/src/index.ts');
const { startServer } = await load('server/src/server.ts');
const hooks: any = await load('server/src/hooks.ts').catch(() => undefined);
const { B, BLOCKS } = shared;

/** Whether this release takes a message of that name. */
const has = (message: string): boolean => !!hooks?.clientMessages.has(message);
const survival = has('survival:craft');
const item = (id: string): any => shared.itemDef?.(id);
/** The bed's item, which has had other names. */
const BED: string = shared.allItems?.().find((i: any) => i.block !== undefined && /^bed($|_(?!head))/.test(BLOCKS[i.block].key))?.id ?? 'bed';
const keyOf = (block: number): string => BLOCKS[block].key;

const realTimeout = globalThis.setTimeout;
const realPause = (ms: number) => new Promise<void>((r) => realTimeout(r, ms));
const clock = new PretendClock();
const NAME = 'Tess';
const PLAYER = `@${NAME.toLowerCase()}`;
const env = { ...process.env, AGENT: 'stub' };

let server: any;
let ws: WebSocket;
/** What the page has been told. */
let welcome: any;
let spawn: Vec = [0, 0, 0];
let pos: Vec = [0, 0, 0];
let yaw = 0;
let bag: (Stack | null)[] = [];
const messages: any[] = [];
const cells = new Map<string, number>();
const entities = new Map<string, { id: string; kind: string; pos: Vec; state: any }>();
let barriers = 0;

async function until(what: string, ready: () => unknown, ms = 20_000): Promise<void> {
  const stop = performance.now() + ms;
  while (!ready()) {
    if (performance.now() > stop) throw new Error(`${release}: waited for ${what}. Last: ${JSON.stringify(messages.slice(-6)).slice(0, 1500)}`);
    await realPause(1);
  }
}
const send = (msg: Record<string, unknown>) => ws.send(JSON.stringify(msg));
const tell = (name: string, data: unknown = {}) => send({ type: 'feature', name, data });
/** An edit far outside reach is refused and echoed, so everything sent before it has been dealt with. */
async function barrier(): Promise<void> {
  const x = 900_000 + barriers++;
  send({ type: 'edit', x, y: 20, z: 0, block: 0 });
  await until('the barrier', () => messages.some((m) => m.type === 'edits' && m.edits[0]?.[0] === x));
}
/** Lets the world run. */
async function pass(seconds: number): Promise<void> {
  for (let left = seconds; left > 0; left -= 0.5) {
    clock.forward(Math.min(0.5, left) * 1000);
    await barrier();
  }
}

function hear(msg: any): void {
  messages.push(msg);
  if (messages.length > 3000) messages.splice(0, 1000);
  const see = (list: any[] = []) => { for (const e of list) entities.set(e.id, { ...e }); };
  if (msg.type === 'welcome') { welcome = msg; spawn = [...msg.spawn] as Vec; see(msg.entities); for (const [x, y, z, b] of msg.edits) cells.set(`${x},${y},${z}`, b); }
  if (msg.type === 'edits') for (const [x, y, z, b] of msg.edits) cells.set(`${x},${y},${z}`, b);
  if (msg.type === 'entity_spawn') see(msg.entities);
  if (msg.type === 'entity_update') for (const c of msg.changes) Object.assign(entities.get(c.id) ?? {}, Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)));
  if (msg.type === 'entity_remove') for (const id of msg.ids) entities.delete(id);
  if (msg.type === 'teleport') pos = [...msg.pos] as Vec;
  if (msg.type === 'feature' && msg.name === 'survival:bag') bag = msg.data.slots;
}

const dataDir = join(out, 'data');
const saveFile = join(dataDir, 'world.json');

async function open(): Promise<void> {
  server = await startServer({ port: 0, host: '127.0.0.1', dataDir, seed: 4242, env });
  welcome = undefined;
  entities.clear();
  ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  ws.on('message', (data) => hear(JSON.parse(String(data))));
  await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
  send({ type: 'hello', name: NAME, session: 'old-world-maker' });
  await until('the welcome', () => welcome);
  pos = [...spawn];
  await barrier();
}
async function close(): Promise<void> {
  ws.close();
  await until('the goodbye', () => ws.readyState === ws.CLOSED);
  clock.forward(500);
  await realPause(100);
  const closing = server.close();
  clock.forward(500);
  await closing;
}

/** Stands somewhere, looking along `yaw` (0 is towards -z, PI towards +z). */
async function stand(to: Vec, facing = yaw): Promise<void> {
  pos = to; yaw = facing;
  send({ type: 'state', pos, yaw, pitch: -0.5 });
  clock.forward(100);
  await barrier();
}

/** The ground under the spawn point: the floor of the yard. */
let floor = 0;
const home = (): Vec => [Math.floor(spawn[0]), floor, Math.floor(spawn[2])];
/** A place in the yard: blocks east of the spawn, blocks above its floor, blocks south. */
const at = (dx: number, dy: number, dz: number): Vec => { const [x, y, z] = home(); return [x + dx, y + dy, z + dz]; };
const blockAt = (cell: Vec): number | undefined => cells.get(cell.join());

async function edit(cell: Vec, block: number): Promise<void> {
  const [x, y, z] = cell;
  // A budget of edits refills with time, and the server must have taken one before the next moment.
  clock.forward(100);
  send({ type: 'edit', x, y, z, block });
  await barrier();
}

/** The name of every cell the script wants to find again. */
const marked: Vec[] = [];

/** Brings an item to the first square of the bag, or one asked for, and takes it in hand. */
async function hold(id: string, square = 0): Promise<void> {
  let i = bag.findIndex((s) => s?.item === id);
  assert.ok(i >= 0, `no ${id} in the bag`);
  if (i !== square) { tell('survival:move', { from: { area: 'bag', index: i }, to: { area: 'bag', index: square } }); i = square; }
  tell('survival:select', { slot: i });
  await barrier();
}
async function place(id: string, cell: Vec, block: number = item(id).block): Promise<void> {
  await hold(id);
  await edit(cell, block);
  await barrier();
  assert.equal(blockAt(cell), block, `${id} was not put down at ${cell}: ${keyOf(blockAt(cell) ?? 0)}`);
  marked.push(cell);
}

/** A yard to build in, made by a creative player: grass with air above and a small pool. */
async function yard(): Promise<void> {
  floor = Math.floor(spawn[1]) - 1;
  await stand(at(0, 1, 0), Math.PI);
  for (let dz = 0; dz <= 7; dz++) {
    for (let dx = -5; dx <= 5; dx++) {
      for (let dy = 4; dy >= 1; dy--) await edit(at(dx, dy, dz), B.air);
      await edit(at(dx, -1, dz), B.dirt);
      await edit(at(dx, 0, dz), B.grass);
    }
    await barrier();
  }
  if (B.water !== undefined) for (let dx = -4; dx <= -2; dx++) for (let dz = 4; dz <= 6; dz++) await edit(at(dx, 0, dz), B.water);
  await barrier();
  // Something built by hand, which every release can save.
  for (const [dy, block] of [[1, B.planks], [2, B.glass], [3, B.brick ?? B.log]] as [number, number][]) {
    await edit(at(5, dy, 7), block);
    marked.push(at(5, dy, 7));
  }
  await barrier();
}

async function askPip(text: string): Promise<void> {
  const from = messages.length;
  // Away from the yard, towards -z.
  await stand(at(0, 1, 0), 0);
  send({ type: 'agent_request', text, view: { pos, yaw: 0, pitch: -0.4, hit: null } });
  const done = () => messages.slice(from).find((m) => m.type === 'agent_event' && m.stage === 'result');
  for (let i = 0; i < 100 && !done(); i++) await pass(0.5);
  assert.ok(done()?.results?.some((r: any) => r.ok), `Pip did not do "${text}": ${JSON.stringify(done()?.reply)}`);
}

/** What a survival player starts with, of whatever this release has. */
function kit(): (Stack | null)[] {
  const pip: string[] = (shared.PIP_SLOTS ?? []).flatMap((slot: string) => {
    const found = shared.allItems().find((i: any) => shared.pipCarries(slot, i.id));
    return found ? [found.id] : [];
  });
  const wanted: [string, number][] = [
    ['chest', 3], ['furnace', 2], ['workbench', 1], ['cobble', 40], ['planks', 30], ['log', 12], ['coal', 10], ['iron_ore', 8], ['sand', 40], ['torch', 12], ['apple', 9], ['bread', 5], ['berries', 9], ['stick', 7],
    ['stone_hoe', 1], ['stone_pickaxe', 1], ['stone_sword', 1], [BED, 1], ['map', 1], ['boat', 1], ['iron_helmet', 1], ['iron_chest', 1], ['flower', 6], ['wheat_seeds', 2],
    ...(shared.CROPS ?? []).map((c: any): [string, number] => [shared.seedsOf(c.id), 4]),
    ...(shared.PLANTS ?? []).slice(0, 3).map((p: any): [string, number] => [p.item, 2]),
    ...pip.map((id): [string, number] => [id, 1]),
  ];
  const slots: (Stack | null)[] = Array.from({ length: shared.BAG_SLOTS }, () => null);
  let i = 0;
  const seen = new Set<string>();
  for (const [id, n] of wanted) {
    if (!item(id) || seen.has(id) || i >= slots.length) continue;
    seen.add(id);
    slots[i++] = { item: id, count: Math.min(n, item(id).stack ?? 64) };
  }
  return slots;
}

const count = (id: string) => bag.reduce((n, s) => n + (s?.item === id ? s.count : 0), 0);
const openBox = async (cell: Vec) => { send({ type: 'interact', block: cell }); await barrier(); };
async function intoBox(id: string, index: number): Promise<void> {
  const i = bag.findIndex((s) => s?.item === id);
  if (i < 0) return;
  tell('containers:move', { from: { area: 'bag', index: i }, to: { area: 'box', index } });
  await barrier();
}

async function survive(): Promise<void> {
  // Chests side by side, the first with things in it.
  await stand(at(0, 1, 1), Math.PI);
  await place('chest', at(-1, 1, 3));
  await place('chest', at(0, 1, 3));
  await place('workbench', at(2, 1, 3));
  await place('furnace', at(3, 1, 3));
  await openBox(at(-1, 1, 3));
  await intoBox('cobble', 0);
  await intoBox('apple', 4);
  await intoBox('stick', 26);
  tell('containers:close');
  await openBox(at(0, 1, 3));
  await intoBox('planks', 30);
  await intoBox('torch', 8);
  tell('containers:close');
  await openBox(at(3, 1, 3));
  await intoBox(['sand', 'cobble', 'iron_ore', 'log'].find((id) => count(id) && shared.smeltRecipe(id))!, 0);
  await intoBox('coal', 1);
  tell('containers:close');
  assert.equal(count('cobble'), 0, 'the chest did not take the cobble');

  if (has('armor:wear')) {
    for (const id of ['iron_helmet', 'iron_chest']) {
      const i = bag.findIndex((s) => s?.item === id);
      assert.ok(i >= 0, `no ${id}`);
      tell('armor:wear', { from: i });
      await barrier();
      assert.equal(count(id), 0, `${id} was not put on`);
    }
  }

  if (has('farming:till')) {
    const crops: any[] = shared.CROPS;
    const sow = async (crop: any, cell: Vec) => {
      await hold('stone_hoe');
      tell('farming:till', { block: cell });
      await barrier();
      await place(shared.seedsOf(crop.id), [cell[0], cell[1] + 1, cell[2]]);
    };
    await stand(at(2, 1, 3), Math.PI);
    // Sown in three goes, so that they are saved at different stages.
    for (let i = 0; i < 2; i++) await sow(crops[i % crops.length], at(1 + i, 0, 5));
    await pass(75);
    for (let i = 0; i < 2; i++) await sow(crops[(i + 2) % crops.length], at(1 + i, 0, 6));
    await pass(35);
    for (let i = 0; i < 2; i++) await sow(crops[(i + 4) % crops.length], at(3 + i, 0, 5));
  }

  if (shared.PLANTS && welcome.settings?.mods?.garden !== false) {
    await stand(at(-3, 1, 1), Math.PI);
    for (const [i, p] of shared.PLANTS.slice(0, 3).entries()) {
      await place(p.item, at(-4 + i, 1, 2), p.block);
    }
  }

  if (has('furniture:facing')) {
    await stand(at(4, 1, 2), Math.PI);
    tell('furniture:facing', { facing: 's' });
    await place(BED, at(4, 1, 3));
    send({ type: 'interact', block: at(4, 1, 3) });
    await barrier();
  }

  if (has('boats:place')) {
    await stand(at(-3, 1, 3), Math.PI);
    tell('boats:place', { block: at(-3, 0, 5) });
    await barrier();
    assert.ok([...entities.values()].some((e) => e.kind.includes('boat')), 'no boat on the pool');
  }

  if (has('pip:give')) {
    for (const slot of shared.PIP_SLOTS) {
      const i = bag.findIndex((s) => s?.count === 1 && shared.pipCarries(slot, s.item));
      if (i >= 0) tell('pip:give', { from: i });
      await barrier();
    }
  }
  if (has('pip:options')) tell('pip:options', { fights: true, shown: true, look: 'friend' });

  // Something left in the bag that shows its wear and its place.
  if (count('stone_hoe')) await hold('stone_hoe', 8);
}

/** A friend who has been named, and an animal that is nobody's. */
async function animals(): Promise<void> {
  if (!has('animals:call')) return;
  const pet: any = shared.ANIMALS.find((a: any) => a.tame);
  await stand(at(0, 1, 1), Math.PI);
  const before = new Set(entities.keys());
  tell('animals:call', { kind: pet.kind });
  await barrier();
  const called = [...entities.values()].find((e) => !before.has(e.id) && e.kind === pet.kind);
  assert.ok(called, `no ${pet.kind} came`);
  const food = pet.foods.find((f: string) => bag.some((s) => s?.item === f));
  assert.ok(food, `nothing to feed a ${pet.kind} with: ${pet.foods}`);
  await hold(food);
  for (let i = 0; i < 12 && !entities.get(called.id)?.state.owner; i++) {
    const [x, y, z] = entities.get(called.id)!.pos;
    await stand([x + 1, y, z], Math.PI / 2);
    send({ type: 'interact', id: called.id });
    await pass(1);
  }
  assert.ok(entities.get(called.id)?.state.owner, `the ${pet.kind} did not make friends`);
  tell('animals:name', { id: called.id, name: 'Biscuit' });
  tell('animals:mode', { id: called.id, mode: 'stay' });
  await barrier();
  await stand(at(0, 1, 1), Math.PI);
  tell('animals:call', { kind: shared.ANIMALS.find((a: any) => !a.tame).kind });
  await barrier();
}

/** A walk round, so that the map has land on it. */
async function explore(): Promise<void> {
  if (!has('boats:place')) return; // The map came with the boats.
  const y = floor + 1;
  const [x, , z] = home();
  const way: [number, number][] = [[0, -1], [1, -1], [1, 1], [-1, 1], [-1, -1], [0, -1], [0, 0]];
  let [px, pz] = [x, z];
  for (const [dx, dz] of way) {
    const [tx, tz] = [x + dx * 80, z + dz * 80];
    const steps = Math.max(1, Math.ceil(Math.hypot(tx - px, tz - pz) / 16));
    for (let i = 1; i <= steps; i++) {
      await stand([px + ((tx - px) * i) / steps + 0.5, y, pz + ((tz - pz) * i) / steps + 0.5]);
      await pass(0.5);
    }
    [px, pz] = [tx, tz];
  }
  if (has('map:mark')) {
    tell('map:mark', { x: x + 3, z: z + 4, label: 'Home', colour: 1, icon: 'house' });
    tell('map:mark', { x: x + 60, z: z - 40, label: 'Far field', colour: 3, icon: 'tree' });
    await barrier();
  }
}

/** What must still be there when this world is opened again, read from the file the release wrote. */
function expected(): Record<string, unknown> {
  const save = JSON.parse(readFileSync(saveFile, 'utf8'));
  const last = new Map<string, number>(save.edits.map(([x, y, z, b]: number[]) => [`${x},${y},${z}`, b]));
  const data = save.game?.data ?? {};
  const stacks = (slots: (Stack | null)[] | undefined) => (slots ?? []).flatMap((s, i) => (s ? [{ slot: i, ...s }] : []));
  const record = data.survival?.players?.[PLAYER];
  const map = data.map?.players?.[PLAYER];
  const chunks: string[] = map?.seen ?? Object.entries(map?.land ?? {}).flatMap(([region, rows]) => {
    const found: string[] = [];
    shared.chunksIn(region, rows, (cx: number, cz: number) => found.push(`${cx},${cz}`));
    return found;
  });
  const things = (save.game?.entities ?? []).filter((e: any) => e.kind !== 'dropped_item');
  return {
    release,
    player: NAME,
    seed: save.seed,
    ...(save.game?.settings ? { mode: save.game.settings.mode, mods: save.game.settings.mods } : {}),
    blocks: marked.map((cell) => [...cell, keyOf(last.get(cell.join()) ?? 0)]),
    edits: save.edits.length,
    objects: (save.objects ?? []).map((o: any) => ({ name: o.name, cells: o.cells.length })),
    containers: Object.fromEntries(Object.entries(save.containers ?? {}).map(([key, box]: [string, any]) => [key, stacks(box.slots)])),
    ...(record ? { bag: stacks(record.bag), worn: stacks(record.worn), pip: stacks(record.pip?.slots) } : {}),
    ...(data.furniture?.beds?.[NAME.toLowerCase()] ? { bed: data.furniture.beds[NAME.toLowerCase()] } : {}),
    ...(map ? { map: { chunks, markers: (map.markers ?? []).map((m: any) => ({ x: m.x, z: m.z, label: m.label, icon: m.icon })) } } : {}),
    things: things.map((e: any) => ({ kind: e.kind, ...(e.state?.owner ? { owner: e.state.owner } : {}), ...(e.state?.name ? { name: e.state.name } : {}) })).sort((a: any, b: any) => a.kind.localeCompare(b.kind)),
  };
}

await open();
await yard();
await askPip('build a small tower here');
if (survival) {
  // No creatures to knock it about while it is built.
  send({ type: 'settings', patch: { mode: 'survival', peaceful: true, mods: { garden: true } } });
  await barrier();
  await close();
  const save = JSON.parse(readFileSync(saveFile, 'utf8'));
  const survivalData = ((save.game.data.survival ??= { players: {} }) as { players: Record<string, object> });
  survivalData.players[PLAYER] = { bag: kit() };
  writeFileSync(saveFile, JSON.stringify(save));
  await open();
  assert.equal(welcome.settings.mode, 'survival');
  await stand(at(0, 1, 1), Math.PI);
  await survive();
  await animals();
  await explore();
  // Long enough for the furnace to have baked some of what it was given.
  await stand(at(0, 1, 1), Math.PI);
  await pass(25);
}
await close();

const want: any = expected();
if (survival) {
  assert.ok(Object.values(want.containers).filter((c: any) => c.length).length >= 3, 'chests and a furnace with things in them');
  assert.ok(want.bag.length > 3, 'a bag with things in it');
  if (has('armor:wear')) assert.equal(want.worn.length, 2, 'armor worn');
  if (has('farming:till')) assert.ok(new Set(want.blocks.map((b: any) => b[3]).filter((k: string) => /goldtuft|moonroot|puffgourd|twirlbean|wheat|bean|gourd|tuft|root/.test(k))).size >= 3, 'a farm');
  if (has('furniture:facing')) assert.ok(want.bed, 'a bed of their own');
  if (has('pip:give')) assert.ok(want.pip.length, 'things on Pip');
  if (has('animals:call')) assert.ok(want.things.some((t: any) => t.name === 'Biscuit'), 'a pet');
  if (has('boats:place')) assert.ok(want.map?.chunks.length > 50, 'an explored map');
  if (has('map:mark')) assert.equal(want.map.markers.length, 2, 'map markers');
}
assert.ok(want.objects.length, 'something Pip built');
writeFileSync(join(out, 'expected.json'), `${JSON.stringify(want)}\n`);
clock.end();
process.exit(0);
