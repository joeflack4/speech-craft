import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAgent, RulesDecider } from '@speech-craft/effects';
import { B, FIND, buildPlace, catalogueFor, defaultSettings, findSpawn, freshVitals, itemDef, placesNear, type PlayerView, type ServerMessage, type TurnInput, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { StubAgent } from '../src/agent/stub-agent';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { findPlace, placeQuestion } from '../src/features/find';
import { pipTurn } from '../src/features/pip';
import { mayAppear } from '../src/features/creatures';
import { treasure } from '../src/features/places';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, newSlots } from '../src/inventory';
import { GameState } from '../src/state';

const SEED = 1337;
const [sx, sy, sz] = findSpawn(SEED);
const near = placesNear(SEED, 4, sx, sz, 400);
const camp = near.find((p) => p.id === 'first')!;
const [x, y, z] = buildPlace(SEED, camp).chests[0];
const chest: Vec3 = [x, y, z];

function world(state = new GameState(SEED), mode: 'survival' | 'creative' = 'survival') {
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [sx, sy, sz], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on: false } } });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [x + 0.5, y, z + 2.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  const open = () => game.interact(player, { block: chest });
  const inside = () => game.state.containers[`chest:${chest}`]?.slots.filter(Boolean) ?? [];
  const total = () => [...inside(), ...bagOf(game, player).filter(Boolean)].reduce((n, s) => n + s!.count, 0);
  const got = <T>(name: string) => sent.flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data as T] : []));
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  return { state, game, player, open, inside, total, got, run };
}
const due = treasure(SEED, 'camp', chest, newSlots(27).length).filter(Boolean);
const count = due.reduce((n, s) => n + s!.count, 0);

describe('treasure', () => {
  it('is modest, real, and the same for the same seed', () => {
    for (const kind of ['camp', 'ruins', 'mine', 'room', 'village'] as const) {
      for (let i = 0; i < 40; i++) {
        const stacks = treasure(i, kind, [i, 30, -i], 27).filter(Boolean);
        expect(stacks.length).toBeGreaterThanOrEqual(3);
        expect(stacks.length).toBeLessThanOrEqual(5);
        for (const s of stacks) {
          expect(itemDef(s!.item), s!.item).toBeDefined();
          expect(s!.count).toBeLessThanOrEqual(16);
          if (s!.item === 'diamond') expect(s!.count).toBeLessThanOrEqual(2);
        }
        expect(treasure(i, kind, [i, 30, -i], 27).filter(Boolean)).toEqual(stacks);
      }
    }
  });

  it('is put in when the chest is first opened, and never again', () => {
    const dir = mkdtempSync(join(tmpdir(), 'places-'));
    const w = world();
    expect(w.inside()).toEqual([]);
    w.open();
    expect(w.inside()).toEqual(due);
    w.open();
    expect(w.total()).toBe(count);
    // Emptied, shut, saved and opened again.
    const box = w.state.containers[`chest:${chest}`];
    box.slots.fill(null);
    w.open();
    expect(w.total()).toBe(0);
    w.state.save(dir);
    const again = world(GameState.load(dir, SEED));
    again.open();
    expect(again.inside()).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('comes along when an unopened chest is broken, and a new chest there holds nothing', () => {
    const w = world(new GameState(SEED), 'creative');
    expect(w.game.edit(w.player, [...chest, B.air])).toBe(true);
    const bag = bagOf(w.game, w.player).reduce((n, s) => n + (s?.count ?? 0), 0);
    expect(bag).toBe(count);
    w.game.edit(w.player, [...chest, B.chest]);
    w.open();
    expect(w.total()).toBe(count);
  });

  it('is there whichever way the chest faces', () => {
    for (const p of near.slice(0, 8)) {
      for (const at of buildPlace(SEED, p).chests) {
        const w = world();
        w.player.pos = [at[0] + 0.5, at[1], at[2] + 1.5];
        w.game.interact(w.player, { block: at });
        expect(w.state.containers[`chest:${at}`]?.slots.some(Boolean), p.kind).toBe(true);
      }
    }
  });

  it('is not made by moving, or by taking back what took the chest away', () => {
    const w = world();
    w.open();
    const held = w.total();
    w.state.set(...chest, B.air);
    w.state.set(...chest, B.chest);
    w.open();
    expect(w.total()).toBe(held);
  });

  it('is not given to chests players set down elsewhere', () => {
    const w = world();
    const at: Vec3 = [x, y + 6, z];
    w.state.set(...at, B.chest);
    w.player.pos = [x + 0.5, y + 6, z + 2];
    w.game.interact(w.player, { block: at });
    expect(w.state.containers[`chest:${at}`].slots.filter(Boolean)).toEqual([]);
  });

  it('is put in for creative players too', () => {
    const w = world(new GameState(SEED), 'creative');
    w.open();
    expect(w.inside()).toEqual(due);
  });
});

describe('coming by a place', () => {
  it('puts it on the map, once', () => {
    const w = world();
    w.run(3);
    expect(w.got<{ id: string }>('map:place').map((p) => p.id)).toEqual(['first']);
  });

  it('welcomes you to a village, where nothing frightening turns up', () => {
    const village = near.find((p) => p.kind === 'village')!;
    const w = world();
    w.game.changeSettings({ peaceful: false });
    w.state.setTime(0);
    w.player.pos = [village.x + 0.5, village.y + 1, village.z + 6];
    w.run(3);
    expect(w.got<string>('survival:hint').filter((t) => t.startsWith(`Welcome to ${village.name}`))).toHaveLength(1);
    for (let dx = -14; dx <= 14; dx += 2) expect(mayAppear(w.game, 'mossling', [village.x + dx + 0.5, village.y + 1, village.z - 14.5])).toBe(false);
  });
});

describe('asking Pip what there is to find', () => {
  const view = (at: Vec3): PlayerView => ({ pos: at, yaw: 0, pitch: -0.3, hit: null });
  const agents = () => [
    createAgent({ actions: catalogueFor(defaultSettings()), deciders: [new RulesDecider()], client: null, engine: null, execute: () => ({ ok: true }) }),
    new StubAgent({ name: 'Pip', description: '', scope: '' }),
  ];
  async function ask(which: number, text: string, w = world(new GameState(SEED), 'creative')) {
    const ctx = pipTurn(w.game, w.player, buildContext(w.state, view(w.player.pos), 'Ana'), text);
    const input: TurnInput = { text, speaker: 'Ana', sessionId: 's', history: [], context: { summary: ctx.summary, candidates: ctx.candidates } };
    const said = await agents()[which].handle(input);
    return executeCalls(w.state, said.calls, ctx, 'Ana').results;
  }

  it('knows the question however it is put, with no model', () => {
    const asked: [string, string][] = [
      ['is there anything to find here?', 'anything'], ['Pip, what can I explore?', 'anything'], ['anything to see around here', 'anything'],
      ['where is the nearest village?', 'village'], ['are there any ruins nearby?', 'ruins'], ["where's the nearest mine", 'mine'],
      ['is there treasure around here?', 'room'], ['find me a camp please', 'camp'],
    ];
    for (const [text, kind] of asked) expect(placeQuestion(text), text).toBe(kind);
    for (const text of ['build me a village', 'where am I?', 'find my nuzzlet', 'where is the treasure cave I built', 'is there a door in my house', 'move the camp fire', 'take me to the village']) {
      expect(placeQuestion(text), text).toBeNull();
    }
  });

  it('is an action of its own too', async () => {
    for (const text of ['is there anything to find here?', 'where is the nearest village?']) {
      const [result] = await ask(1, text);
      expect(result, text).toMatchObject({ action: 'find_place', ok: true });
      expect(result.message).toMatch(/There is .+ (right here|to the (north|south|east|west|north-east|north-west|south-east|south-west), about \d+ blocks away)/);
      if (text.includes('village')) expect(result.message).toContain('a village called');
    }
  });

  it.each([0, 1])('is not mistaken for building one (agent %i)', async (which) => {
    for (const text of ['build me a village', 'build a treasure cave here', 'where am I?']) {
      expect((await ask(which, text)).map((r) => r.action), text).not.toContain('find_place');
    }
  });

  it('names only what is near enough, and says so of an old land', () => {
    const w = world();
    for (const kind of ['village', 'ruins', 'camp', 'mine', 'room', 'anything']) {
      const { message } = findPlace(w.game, w.player, kind);
      const far = message.matchAll(/about (\d+) blocks/g);
      for (const [, blocks] of far) expect(Number(blocks)).toBeLessThanOrEqual(FIND.reach + 25);
    }
    w.player.pos = [1e5, 40, 1e5];
    expect(findPlace(w.game, w.player, 'anything').position === undefined).toBe(placesNear(SEED, 4, 1e5, 1e5, FIND.reach).length === 0);
    const old = world(new GameState(SEED, 3));
    expect(findPlace(old.game, old.player, 'village').message).toMatch(/older land/);
  });
});
