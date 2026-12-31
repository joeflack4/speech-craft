import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { B, freshVitals, type ActionCall, type PlayerView, type ServerMessage, type Stack, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { boxAt, boxKey, containersIn } from '../src/containers';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { GameState } from '../src/state';

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** A flat floor with two players on it. */
function world(mode: 'survival' | 'creative' = 'survival', state?: GameState) {
  if (!state) {
    state = new GameState(1337);
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) state.set(x, FLOOR, z, B.grass);
    state.drainEdits();
  }
  const s = state;
  const sent: Record<string, ServerMessage[]> = { p1: [], p2: [] };
  const players = ['Ana', 'Ben'].map((name, i): GamePlayer => ({ id: `p${i + 1}`, name, pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() }));
  const game = new Game(s, stand, { players: () => players, send: (p, m) => sent[p.id].push(m), broadcast: (m) => { for (const l of Object.values(sent)) l.push(m); }, flushEdits: () => {} });
  game.changeSettings({ mode });
  for (const p of players) game.joined(p);
  const [ana, ben] = players;
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const tell = (who: GamePlayer, what: string, data?: unknown) => game.message(who, what, data);
  const move = (who: GamePlayer, from: [string, number], to: [string, number], half = false) =>
    tell(who, 'containers:move', { from: { area: from[0], index: from[1] }, to: { area: to[0], index: to[1] }, half });
  const quick = (who: GamePlayer, area: string, index: number) => tell(who, 'containers:quick', { from: { area, index } });
  const open = (who: GamePlayer, at: Vec3) => game.interact(who, { block: at });
  const data = (who: GamePlayer, name: string): any => (sent[who.id].filter((m) => m.type === 'feature' && m.name === name).at(-1) as any)?.data;
  const view = (who: GamePlayer) => data(who, 'containers:view');
  const bag = (who = ana) => bagOf(game, who);
  const give = (item: string, count = 1, who = ana) => { expect(addItem(bag(who), { item, count })).toBeNull(); };
  /** Everything in bags, chests and furnaces. */
  const total = () => countItems([...players.flatMap((p) => bag(p)), ...Object.values(s.containers).flatMap((b) => b.slots)]);
  const chest = (at: Vec3, ...items: Stack[]) => { s.set(...at, B.chest); items.forEach((item, i) => { boxAt(s, 'chest', at).slots[i] = { ...item }; }); return at; };
  return { state: s, game, ana, ben, sent, run, tell, move, quick, open, view, data, bag, give, total, chest };
}

const AT: Vec3 = [2, FLOOR + 1, 0];
const dirt = (count: number): Stack => ({ item: 'dirt', count });

describe('one chest, two players', () => {
  it('marks the later news of a window, which must not open it again', () => {
    const { chest, open, give, move, view, ana } = world();
    chest(AT);
    give('dirt', 10);
    open(ana, AT);
    expect(view(ana).later).toBeUndefined();
    move(ana, ['bag', 0], ['box', 5]);
    expect(view(ana).later).toBe(true);
    open(ana, AT);
    expect(view(ana).later).toBeUndefined();
  });

  it('shows both the same, and every change to both', () => {
    const { chest, open, give, move, quick, view, ana, ben, total } = world();
    chest(AT);
    give('dirt', 10);
    open(ana, AT);
    open(ben, AT);
    expect(view(ben).slots).toHaveLength(27);
    move(ana, ['bag', 0], ['box', 5]);
    expect(view(ben).slots[5]).toEqual(dirt(10));
    quick(ben, 'box', 5);
    quick(ana, 'box', 5);
    expect([view(ana).slots[5], view(ana).bag[0]]).toEqual([null, null]);
    expect(view(ben).bag[0]).toEqual(dirt(10));
    expect(total()).toEqual({ dirt: 10 });
  });

  it('joins two side by side, and refuses a third', () => {
    const { state, game, chest, open, view, give, tell, ana } = world('creative');
    chest(AT, dirt(1));
    chest([3, FLOOR + 1, 0], dirt(2));
    open(ana, [3, FLOOR + 1, 0]);
    expect(view(ana).slots).toHaveLength(54);
    expect([view(ana).slots[0], view(ana).slots[27]]).toEqual([dirt(1), dirt(2)]);
    for (const at of [[1, FLOOR + 1, 0], [4, FLOOR + 1, 0], [3, FLOOR + 1, 1]] as Vec3[]) {
      expect(game.edit(ana, [...at, B.chest])).toBe(false);
      expect(state.get(...at)).toBe(B.air);
    }
    expect(game.edit(ana, [5, FLOOR + 1, 0, B.chest])).toBe(true);
    give('dirt');
    tell(ana, 'containers:close');
  });

  it('closes for someone who walks away or dies, and when the chest goes', () => {
    const { game, chest, open, view, run, move, give, total, ana, ben } = world();
    chest(AT, dirt(3));
    open(ana, AT);
    ana.pos = [15, FLOOR + 1, 0];
    run(0.1);
    expect(view(ana)).toBeNull();
    move(ana, ['box', 0], ['bag', 0]);
    expect(total()).toEqual({ dirt: 3 });
    expect(boxAt(game.state, 'chest', AT).slots[0]).toEqual(dirt(3));
    open(ana, AT);
    expect(view(ana)).toBeNull();
    open(ben, AT);
    game.damagePlayer(ben, 99, 'a test');
    expect(view(ben)).toBeNull();
    game.respawn(ben);
    open(ben, AT);
    game.state.set(...AT, B.air);
    run(0.1);
    expect(view(ben)).toBeNull();
    give('dirt');
  });

  it('keeps the totals through hundreds of random moves and bad messages', () => {
    const { state, chest, open, move, quick, tell, total, give, run, ana, ben } = world();
    chest(AT);
    chest([3, FLOOR + 1, 0]);
    const oven: Vec3 = [-2, FLOOR + 1, 0];
    state.set(...oven, B.furnace);
    for (const who of [ana, ben]) {
      give('dirt', 100, who);
      give('cobble', 70, who);
      give('wooden_pickaxe', 1, who);
      give('stick', 9, who);
    }
    const before = total();
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    open(ana, AT);
    open(ben, AT);
    for (let i = 0; i < 600; i++) {
      const who = random(2) ? ana : ben;
      if (i === 300) open(ben, oven);
      const area = () => (random(2) ? 'bag' : 'box');
      const index = () => random(random(3) ? 12 : 70) - 1;
      if (random(3)) move(who, [area(), index()], [area(), index()], !random(3));
      else quick(who, area(), index());
    }
    // The furnace is not ticking, so nothing has been used up.
    expect(total()).toEqual(before);
    const bad = [undefined, null, 5, 'x', [], {}, { from: null }, { from: { area: 'box', index: '0' }, to: { area: 'bag', index: 0 } },
      { from: { area: '__proto__', index: 0 }, to: { area: 'box', index: 0 } }, { from: { area: 'box', index: 1.5 }, to: { area: 'bag', index: 1e9 } }];
    for (const data of bad) for (const name of ['containers:move', 'containers:quick', 'containers:close', 'survival:craft']) { open(ana, AT); tell(ana, name, data); }
    ana.pos = [0.5, FLOOR + 1, 0.5];
    expect(total()).toEqual(before);
    run(0.1);
  });
});

describe('breaking', () => {
  const dig = (w: ReturnType<typeof world>, who = w.ana) => w.game.edit(who, [...AT, B.air]);

  it('puts what is inside into the bag, or leaves the chest standing', () => {
    const w = world('creative');
    w.chest(AT, dirt(5), { item: 'iron', count: 2 });
    w.open(w.ben, AT);
    w.bag().fill({ item: 'brick', count: 64 });
    expect(dig(w)).toBe(false);
    expect([w.state.get(...AT), w.total().dirt]).toEqual([B.chest, 5]);
    w.bag()[0] = null;
    w.bag()[1] = null;
    expect(dig(w)).toBe(true);
    expect(countItems(w.bag())).toMatchObject({ dirt: 5, iron: 2 });
    expect(w.view(w.ben)).toBeNull();
    expect(Object.keys(w.state.containers)).toEqual([]);
  });

  it('in survival also gives the block, and needs room for it', () => {
    const w = world();
    w.chest(AT, dirt(5));
    w.tell(w.ana, 'survival:dig', { block: AT, slot: 0 });
    w.bag().fill({ item: 'brick', count: 64 });
    w.bag()[0] = null;
    const realNow = Date.now;
    const then = realNow() + 60_000;
    Date.now = () => then;
    try {
      expect(dig(w), 'room for the dirt but not the chest too').toBe(false);
      w.bag()[1] = null;
      w.tell(w.ana, 'survival:dig', { block: AT, slot: 0 });
      Date.now = () => then + 60_000;
      expect(dig(w)).toBe(true);
    } finally { Date.now = realNow; }
    expect(countItems(w.bag())).toMatchObject({ dirt: 5, chest: 1 });
  });
});

describe('the furnace', () => {
  const oven: Vec3 = AT;
  function lit(mode: 'survival' | 'creative' = 'survival') {
    const w = world(mode);
    w.state.set(...oven, B.furnace);
    w.give('sand', 5);
    w.give('planks', 4);
    w.open(w.ana, oven);
    w.quick(w.ana, 'bag', 0);
    w.quick(w.ana, 'bag', 1);
    return w;
  }

  it('bakes while closed, using fuel only as needed', () => {
    const w = lit();
    expect(w.view(w.ana).slots).toEqual([{ item: 'sand', count: 5 }, { item: 'planks', count: 4 }, null]);
    w.tell(w.ana, 'containers:close');
    w.run(1);
    expect(w.state.get(...oven)).toBe(B.furnace_lit);
    w.run(60);
    expect(w.state.get(...oven)).toBe(B.furnace);
    w.open(w.ben, oven);
    // Five glass take 40 seconds, which is four planks of 12, and one is left over in the fire.
    expect(w.view(w.ben).slots).toEqual([null, null, { item: 'glass', count: 5 }]);
  });

  it('only takes what it can use, and gives each piece out once', () => {
    const w = lit();
    w.run(8.1);
    w.open(w.ben, oven);
    w.give('brick', 3);
    w.move(w.ana, ['bag', 0], ['box', 2]);
    w.move(w.ana, ['bag', 0], ['box', 0]);
    w.move(w.ana, ['bag', 0], ['box', 1]);
    expect(countItems(w.bag()).brick).toBe(3);
    // Swapping a different thing with what came out is refused.
    w.move(w.ana, ['box', 2], ['bag', 0]);
    expect(w.view(w.ben).slots[2]).toEqual({ item: 'glass', count: 1 });
    w.quick(w.ben, 'box', 2);
    w.quick(w.ana, 'box', 2);
    expect(countItems(w.bag(w.ben)).glass).toBe(1);
    expect(countItems(w.bag()).glass).toBeUndefined();
  });

  it('is saved halfway, and carries on where it was', () => {
    const w = lit();
    w.run(12);
    const dir = mkdtempSync(join(tmpdir(), 'sc-oven-'));
    dirs.push(dir);
    w.state.save(dir);
    const back = world('survival', GameState.load(dir, 1));
    const box = back.state.containers[boxKey('furnace', oven)];
    expect(box.slots[2]).toEqual({ item: 'glass', count: 1 });
    expect(box.progress).toBeCloseTo(4, 1);
    back.run(4.1);
    expect(box.slots[2]).toEqual({ item: 'glass', count: 2 });
  });
});

describe('the workbench', () => {
  it('unlocks its recipes only while open and in reach', () => {
    const w = world();
    w.state.set(...AT, B.workbench);
    w.give('planks', 20);
    w.tell(w.ana, 'survival:craft', { id: 'stations:chest' });
    w.open(w.ana, AT);
    expect(w.view(w.ana)).toMatchObject({ kind: 'workbench' });
    w.tell(w.ana, 'survival:craft', { id: 'stations:chest', all: true });
    expect(w.total()).toEqual({ planks: 4, chest: 2 });
    w.tell(w.ben, 'survival:craft', { id: 'stations:chest' });
    w.tell(w.ana, 'survival:craft', { id: 'stations:glass' });
    w.ana.pos = [20, FLOOR + 1, 0];
    w.give('planks', 4);
    w.tell(w.ana, 'survival:craft', { id: 'stations:chest' });
    expect(w.total()).toEqual({ planks: 8, chest: 2 });
    expect(w.data(w.ana, 'survival:bag').seen).toEqual(expect.arrayContaining(['planks', 'chest']));
  });
});

describe('Pip and containers', () => {
  function pip(mode: 'survival' | 'creative' = 'creative') {
    const w = world(mode);
    const look = (x: number, z: number): PlayerView => ({ pos: [...stand], yaw: 0, pitch: -0.3, hit: { block: [x, FLOOR, z], adjacent: [x, FLOOR + 1, z] } });
    const say = (action: string, params: Record<string, string | number> = {}, at: [number, number] = [0, -12]) => {
      const ctx = buildContext(w.state, look(...at), 'Ana');
      const here = ctx.candidates.find((c) => c.refType === 'place' && c.focused)!.id;
      const object = ctx.candidates.find((c) => c.refType === 'object' && !c.label.includes('tree'))?.id ?? '';
      const full = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v === 'here' ? here : v === 'it' ? object : v]));
      const call: ActionCall = { action, params: full };
      return executeCalls(w.state, [call], ctx, 'Ana', w.game.settings.mode === 'survival' ? w.bag() : undefined).results[0];
    };
    expect(say('build_structure', { structure: 'house', material: 'wood', size: 2, at: 'here' }).ok).toBe(true);
    const house = () => [...w.state.objects.values()][0];
    /** A free spot on the floor inside. */
    const inside = () => {
      const h = house();
      return h.cells.filter(([x, y, z, b]) => b === B.air && y === h.baseY + 1 && x === h.center[0] && z === h.center[1]).map(([x, y, z]): Vec3 => [x, y, z])[0];
    };
    const spot = inside();
    w.chest(spot, dirt(7));
    const chests = () => {
      const found: Vec3[] = [];
      for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) for (let y = FLOOR; y < FLOOR + 14; y++) if (w.state.get(x, y, z) === B.chest) found.push([x, y, z]);
      return found;
    };
    /** There is exactly one chest, it has the seven dirt, and nothing else holds any. */
    const safe = () => {
      const [at, ...more] = chests();
      expect(more).toEqual([]);
      expect(Object.keys(w.state.containers)).toEqual([boxKey('chest', at)]);
      expect(boxAt(w.state, 'chest', at).slots[0]).toEqual(dirt(7));
      return at;
    };
    expect(containersIn(w.state, house())).toEqual([spot]);
    return { ...w, say, house, spot, safe, chests };
  }

  it('takes the chest along when it moves the house, and back again by undo and redo', () => {
    const { say, safe, spot } = pip();
    expect(say('move_object', { target: 'it', to: 'here' }, [14, -12]).ok).toBe(true);
    const there = safe();
    expect(there).not.toEqual(spot);
    expect(say('undo_last').ok).toBe(true);
    expect(safe()).toEqual(spot);
    expect(say('redo_last').ok).toBe(true);
    expect(safe()).toEqual(there);
  });

  it('does not copy what is inside', () => {
    const { say, safe, state } = pip();
    expect(say('copy_object', { target: 'it', to: 'here' }, [14, -12]).ok).toBe(true);
    safe();
    expect(state.objects.size).toBe(2);
    say('undo_last');
    safe();
  });

  it.each([
    ['remove_object', { target: 'it' }],
    ['resize_object', { target: 'it', change: 'bigger' }],
    ['resize_object', { target: 'it', change: 'smaller' }],
    ['undo_last', {}],
  ] as const)('will not %s while there are things inside, and says why', (action, params) => {
    const { say, safe, spot, house, state } = pip();
    const before = JSON.stringify(state.world.serializeEdits());
    const result = say(action, params);
    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain('chest');
    expect(safe()).toEqual(spot);
    expect(JSON.stringify(state.world.serializeEdits())).toBe(before);
    expect(house()).toBeDefined();
    // Empty, it may.
    boxAt(state, 'chest', spot).slots[0] = null;
    expect(say(action, params).ok).toBe(true);
  });

  it('will not clear or build over a full chest', () => {
    const { say, safe, chest, state } = pip();
    const out: Vec3 = [12, FLOOR + 1, -12];
    state.containers = {};
    state.set(...containersIn(state, [...state.objects.values()][0])[0], B.air);
    chest(out, dirt(7));
    expect(say('clear_area', { shape: 'cube', size: 3, at: 'here' }, [12, -12])).toMatchObject({ ok: false });
    expect(say('fill_area', { shape: 'cube', material: 'brick', size: 3, at: 'here' }, [12, -12]).message ?? '').toBeTruthy();
    expect(safe()).toEqual(out);
  });

  it('redoes a removal only when empty', () => {
    const { say, safe, state, spot, chest } = pip();
    boxAt(state, 'chest', spot).slots[0] = null;
    state.set(...spot, B.air);
    state.containers = {};
    expect(say('remove_object', { target: 'it' }).ok).toBe(true);
    expect(say('undo_last').ok).toBe(true);
    chest(spot, dirt(7));
    expect(say('redo_last')).toMatchObject({ ok: false });
    expect(safe()).toEqual(spot);
  });

  it('keeps the chest through a new door, and the undo of it', () => {
    const { say, safe, state, spot, house } = pip();
    for (const [x, y, z, b] of house().cells) if (state.get(x, y, z) === b && state.get(x, y, z) !== B.air && String([x, z]) !== String([spot[0], spot[2]])) {
      const s = state.get(x, y, z);
      if (s >= 100) state.set(x, y, z, B.air);
    }
    const added = say('add_door', { target: 'it' });
    safe();
    if (added.ok) {
      expect(say('undo_last').ok).toBe(true);
      safe();
      expect(say('redo_last').ok).toBe(true);
      safe();
    }
    expect(say('move_object', { target: 'it', to: 'here' }, [14, -12]).ok).toBe(true);
    safe();
  });

  it('moves a chest for free in survival, and a furnace keeps baking there', () => {
    const { say, safe, state, spot, game, bag, house } = pip();
    game.changeSettings({ mode: 'survival' });
    const oven: Vec3 = [spot[0] + 1, spot[1], spot[2]];
    state.set(...oven, B.furnace);
    boxAt(state, 'furnace', oven).slots[0] = { item: 'sand', count: 2 };
    boxAt(state, 'furnace', oven).slots[1] = { item: 'coal', count: 1 };
    game.tick();
    expect(say('move_object', { target: 'it', to: 'here' }, [14, -12]).ok).toBe(true);
    expect(countItems(bag())).toEqual({});
    const [, moved] = containersIn(state, house()).sort((a, b) => a[0] - b[0]);
    expect(state.get(...moved)).toBe(B.furnace_lit);
    for (let i = 0; i < 18 * 15; i++) game.tick();
    expect(state.containers[boxKey('furnace', moved)].slots[2]).toEqual({ item: 'glass', count: 2 });
    delete state.containers[boxKey('furnace', moved)];
    state.set(...moved, B.air);
    expect(say('undo_last').ok).toBe(true);
    expect(safe()).toEqual(spot);
  });

  it('keeps the chest and its undo through a restart', () => {
    const w = pip();
    w.say('move_object', { target: 'it', to: 'here' }, [14, -12]);
    const dir = mkdtempSync(join(tmpdir(), 'sc-chest-'));
    dirs.push(dir);
    w.state.save(dir);
    const state = GameState.load(dir, 1);
    expect(state.step('Ana', false)).toBeDefined();
    expect(state.containers[boxKey('chest', w.spot)].slots[0]).toEqual(dirt(7));
  });
});
