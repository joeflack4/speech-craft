/** Saving while the game goes on: one moment of the world, the older save until the new one is whole, and the newest one last. */
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { afterEach, describe, expect, it } from 'vitest';
import { B, World, freshVitals, isFlow, type ServerMessage } from '@speech-craft/shared';
import { wholeSave } from '../../bot/src/random-player';
import '../src/features';
import { Game, type GamePlayer } from '../src/game';
import { HeldMap } from '../src/held-map';
import { Pulse, type PulseReport } from '../src/pulse';
import { SLICE, jsonPieces, runs, Parts, Text } from '../src/save-file';
import { GameState } from '../src/state';
import { beside, cleanUp, ends, join_, start } from './bots-kit';

const { ms } = SLICE;
afterEach(async () => { SLICE.ms = ms; await cleanUp(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-saving-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const saved = (dir: string) => readFileSync(join(dir, 'world.json'), 'utf8');
const turn = () => new Promise((resolve) => { setImmediate(resolve); });

describe('the text of a save', () => {
  it('is what it always was, in pieces', () => {
    const odd = { a: undefined, b: [undefined, 1, null], c: [{ d: undefined }, null, { e: [[]] }], f: {}, g: [], 'h"': 'i\n"', j: NaN, k: 1.5, l: Array.from({ length: 2500 }, (_, i) => [i, `${i}`]) };
    expect([...jsonPieces(odd)].join('')).toBe(JSON.stringify(odd));
    const parts = { x: new Parts(() => [[], [1, 2], [], [3]]), y: new Text('{"z":1}'), none: new Parts(() => []) };
    expect([...jsonPieces(parts)].join('')).toBe('{"x":[1,2,3],"y":{"z":1},"none":[]}');
    expect([...runs([1, 2, 3], 2)]).toEqual([[1, 2], [3]]);
  });

  it.each(readdirSync(join(import.meta.dirname, 'old-worlds'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name))('is the same for the world of %s, at once and aside', async (release) => {
    const state = GameState.load(join(import.meta.dirname, 'old-worlds', release), 1);
    const time = state.time;
    Object.defineProperty(state, 'time', { get: () => time });
    const want = wholeSave(state);
    const [one, two] = [folder(), folder()];
    state.save(one);
    await state.saveAside(two);
    expect(saved(one) === want).toBe(true);
    expect(saved(two) === want).toBe(true);
  });
});

describe('what is held still', () => {
  it('a map keeps what it had, and has what came after', () => {
    const map = new HeldMap(new Map([['a', 1], ['b', 2], ['c', 3]]));
    const held = map.hold();
    map.set('b', 20); map.delete('c'); map.set('d', 4); map.set('e', 5); map.delete('e');
    expect([...held]).toEqual([['a', 1], ['b', 2], ['c', 3]]);
    const now = [['a', 1], ['b', 20], ['d', 4]];
    expect([...map]).toEqual(now);
    expect([map.get('b'), map.has('c'), map.has('d'), map.has('e')]).toEqual([20, false, true, false]);
    map.release();
    expect([...map]).toEqual(now);
  });

  it('a world too, with its water', () => {
    const world = new World(1);
    const y = world.groundY(0, 0) + 9;
    const wet = Array.from({ length: 256 }, (_, b) => b).find(isFlow)!;
    world.setBlock(0, y, 0, B.brick);
    world.setBlock(40, y, 0, B.brick);
    expect(world.setFlow(1, y, 0, wet) && world.setFlow(2, y, 0, wet)).toBe(true);
    const before = [world.serializeEdits(), [...world.flowCells()]];
    const held = world.hold();
    world.setBlock(0, y, 0, B.stone);
    world.setBlock(0, y + 1, 0, B.stone);
    world.setBlock(80, y, 0, B.stone);
    // A block in one of the flows, and the other dries.
    world.setBlock(1, y, 0, B.stone);
    world.setFlow(2, y, 0, B.air);
    expect(before.map((l) => l.length)).toEqual([2, 2]);
    expect([[...held.edits()].flat(), [...held.flows()].flat()]).toEqual(before);
    held.release();
    expect([world.editCount, world.serializeEdits().length, world.flowTotal, [...world.flowCells()].length]).toEqual([5, 5, 0, 0]);
    expect([0, 1, 2, 40].map((x) => world.getBlock(x, y, 0))).toEqual([B.stone, B.stone, B.air, B.brick]);
  });
});

describe('a save while the world goes on', () => {
  it('has a thing in the chest or in the bag, never in both or neither', async () => {
    SLICE.ms = 0;
    const dir = folder();
    const state = new GameState(5);
    const bag: { item: string | null } = { item: null };
    const chest = { slots: [{ item: 'gem', count: 1 }] as ({ item: string; count: number } | null)[] };
    state.containers = { 'chest:0,50,0': chest as never };
    state.collectExtra = () => ({ data: { bag } });
    for (let round = 0; round < 6; round++) {
      let going = true;
      const save = state.saveAside(dir).finally(() => { going = false; });
      for (let i = 0; going; i++) {
        if (bag.item) { bag.item = null; chest.slots[0] = { item: 'gem', count: 1 }; } else { bag.item = 'gem'; chest.slots[0] = null; }
        // And a block stands in the world just when there is a mark for it.
        state.byPlayer = true;
        state.set(i % 7, 50, 0, state.get(i % 7, 50, 0) === B.brick ? B.air : B.brick);
        await turn();
      }
      await save;
      const data = JSON.parse(saved(dir));
      expect([data.containers['chest:0,50,0'].slots[0]?.item, data.game.data.bag.item].filter(Boolean)).toEqual(['gem']);
      expect(data.edits.filter((e: number[]) => e[3] === B.brick).map((e: number[]) => e.slice(0, 3).join()).sort()).toEqual(data.hands.map((h: unknown[]) => h[0]).sort());
    }
  });

  it('that fails leaves the last good one, and is made again', async () => {
    const dir = folder();
    const state = new GameState(5);
    state.set(0, 50, 0, B.brick);
    state.save(dir);
    const good = saved(dir);
    state.set(1, 50, 0, B.brick);
    mkdirSync(join(dir, 'world.json.tmp'));
    await expect(state.saveAside(dir)).rejects.toThrow();
    expect([saved(dir) === good, state.dirty]).toEqual([true, true]);
    rmdirSync(join(dir, 'world.json.tmp'));
    await state.saveAside(dir);
    expect(JSON.parse(saved(dir)).edits).toHaveLength(2);
    expect(JSON.parse(readFileSync(join(dir, 'world.json.bak'), 'utf8')).edits).toHaveLength(1);
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('is never overtaken: another is refused until it is done', async () => {
    const dir = folder();
    const state = new GameState(5);
    const first = state.saveAside(dir);
    expect(() => state.save(dir)).toThrow(/still being written/);
    await expect(state.saveAside(dir)).rejects.toThrow(/still being written/);
    await first;
    state.save(dir);
  });

  it('a program that is stopped at any moment leaves a whole world', async () => {
    const dir = folder();
    const program = join(dir, 'saver.cjs');
    await build({
      stdin: {
        resolveDir: import.meta.dirname, loader: 'ts',
        contents: `import { GameState } from '../src/state';
          const state = new GameState(5);
          const [dir, aside] = [process.argv[2], process.argv[3] === 'aside'];
          (async () => { for (let n = 1; ; n++) {
            // Every block of a round is of one kind.
            for (let i = 0; i < 20000; i++) state.set(i % 100, 50 + Math.floor(i / 10000), Math.floor(i / 100) % 100, 1 + n % 5);
            state.nextObject = n;
            if (aside) await state.saveAside(dir); else state.save(dir);
            if (n === 2) process.send('going');
            await new Promise((r) => setImmediate(r));
          } })();`,
      },
      bundle: true, platform: 'node', target: 'node22', format: 'cjs', outfile: program, logLevel: 'warning',
    });
    for (let i = 0; i < 10; i++) {
      const data = join(dir, `world-${i}`);
      const child = fork(program, [data, i % 2 ? 'now' : 'aside'], { execArgv: [] });
      await new Promise((resolve) => child.once('message', resolve));
      await new Promise((resolve) => setTimeout(resolve, i * 7));
      const ended = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGKILL');
      await ended;
      for (const name of ['world.json', 'world.json.bak']) {
        const { edits, nextObject } = JSON.parse(readFileSync(join(data, name), 'utf8'));
        expect(edits).toHaveLength(20000);
        expect(new Set(edits.map((e: number[]) => e[3]))).toEqual(new Set([1 + nextObject % 5]));
      }
    }
  }, 60_000);
});

describe('the server', () => {
  it('writes the newest world when it closes, after one that is still being written', async () => {
    SLICE.ms = 0;
    const { server, dataDir, port } = await start();
    const ann = await join_(port, { name: 'Ann' });
    ann.moveTo(ann.welcome.spawn, 0);
    const [first, second] = [beside(ann, 2, 2, 0), beside(ann, 2, 3, 0)];
    ann.edit(...first, B.brick);
    await ann.next('edits');
    const { state } = server.rooms.get('main')!;
    void server.saveAll();
    ann.edit(...second, B.brick);
    await ann.next('edits');
    void server.saveAll();
    state.setTime(0.77);
    await server.close();
    const back = GameState.load(dataDir, 1);
    expect([back.get(...first), back.get(...second)]).toEqual([B.brick, B.brick]);
    expect(back.time).toBeCloseTo(0.77, 2);
  });

  it('keeps the time of day and the weather of a world where nothing was built', async () => {
    const { server, dataDir, port } = await start();
    const ann = await join_(port, { name: 'Ann' });
    const { state } = server.rooms.get('main')!;
    // As if they had walked about for a while: neither counts as a change to the world.
    state.setTime(0.6);
    state.weather = { kind: 'rain', left: 100 };
    state.dirty = false;
    ann.ws.close();
    await expect.poll(() => existsSync(join(dataDir, 'world.json'))).toBe(true);
    const back = GameState.load(dataDir, 1);
    expect(back.time).toBeCloseTo(0.6, 2);
    expect(back.weather.kind).toBe('rain');
    expect(back.weather.left).toBeGreaterThan(90);
  });

  it('a world can be deleted while it is being written, and does not come back', async () => {
    const { server, dataDir, port } = await start();
    const url = `http://127.0.0.1:${port}/api/worlds`;
    const { id } = (await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"Two"}' })).json()) as { id: string };
    // Somebody is elsewhere, so that the save is not made in one go.
    await join_(port, { name: 'Ben' });
    const ann = await join_(port, { name: 'Ann', world: id });
    const { state } = server.rooms.get(id)!;
    const { saveAside } = state;
    // A slow disk.
    const begun = new Promise<void>((resolve) => { state.saveAside = async (dir) => { resolve(); await new Promise((r) => setTimeout(r, 300)); return saveAside.call(state, dir); }; });
    ann.ws.close();
    await begun;
    const answers = await Promise.all([1, 2].map(async () => (await fetch(`${url}/${id}`, { method: 'DELETE' })).status));
    expect(answers.sort()).toEqual([200, 404]);
    await server.saveAll();
    expect(readdirSync(join(dataDir, 'worlds'))).toEqual([]);
    expect(JSON.parse(saved(join(dataDir, 'deleted-worlds', id))).seed).toBeTypeOf('number');
  });

  it('tells its owner how late the beat is and how long saves take', async () => {
    const { server, port } = await start();
    const ann = await join_(port, { name: 'Ann' });
    server.rooms.get('main')!.state.dirty = true;
    await server.saveAll();
    await expect.poll(() => server.pulse.report().beatLateMs.count).toBeGreaterThan(3);
    const told = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json() as PulseReport;
    expect(told.beatLateMs.count).toBeGreaterThan(3);
    expect(told.saveHeldMs).toMatchObject({ count: 1 });
    expect(told.saveMs.worst).toBeGreaterThanOrEqual(told.saveHeldMs.worst);
    ann.ws.close();
  });
});

it('the pulse counts lateness, not the time a world was empty', () => {
  let now = 0;
  const pulse = new Pulse(67, () => now);
  const beat = (at: number, work = 0, idle = false) => { now = at; pulse.beat(() => { now += work; }, idle); };
  beat(0); beat(67, 5); beat(154); beat(5000, 0, true); beat(9000); beat(9067);
  expect(pulse.report().beatLateMs).toEqual({ count: 3, usual: 0, p99: 20, worst: 20 });
  expect(pulse.report().beatWorkMs.worst).toBe(5);
  pulse.clear();
  expect(pulse.report().beatLateMs).toEqual({ count: 0, usual: 0, p99: 0, worst: 0 });
});

it('one who comes back after a cut is told that the rain is over', () => {
  const player: GamePlayer = { id: 'p1', name: 'Ann', pos: [0.5, 80, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const sent: ServerMessage[] = [];
  const game = new Game(new GameState(1337), [0.5, 80, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: () => {}, flushEdits: () => {} });
  game.joined(player);
  player.gone = true;
  sent.length = 0;
  game.joined(player);
  expect(sent).toContainEqual({ type: 'feature', name: 'weather:now', data: { kind: 'clear' } });
});
