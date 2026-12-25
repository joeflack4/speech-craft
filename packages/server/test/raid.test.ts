import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B, BLOCKS, CREATURES, GARDEN, PLANTS, RAID_BADGE, RAID_MAX_BROKEN, RAID_MAX_TOTAL, creature, freshVitals, heightAt, shapeId, waveKinds, waveSizes,
  type ActionCall, type Edit, type PlayerView, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { boxAt } from '../src/containers';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { chooseTarget, dice, setTarget } from '../src/features/creatures';
import { plantAt } from '../src/features/garden';
import { drops } from '../src/dropped-items';
import { breakable, repair, startRaid, stopRaid } from '../src/features/raid';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, addItem, countItems } from '../src/inventory';
import { breakBlock, mend } from '../src/raid-damage';
import { GameState, newTransaction } from '../src/state';

/** Above all the land near the start, so that what is on it counts as built. */
const F = 46;
const UP = F + 1;
const stand: Vec3 = [0.5, UP, 0.5];
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
beforeEach(() => {
  let seed = 11;
  dice.roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
});

/** A flat floor in the sky that counts as land: only what is put above it counts as placed. */
function world({ mode = 'survival' as 'survival' | 'creative', state = undefined as GameState | undefined, peaceful = false, names = ['Ana'], open = false } = {}) {
  if (!state) {
    state = new GameState(1337);
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) state.set(x, F, z, B.stone);
    state.drainEdits();
  }
  const s = state;
  const placed = s.world.placed.bind(s.world);
  vi.spyOn(s.world, 'placed').mockImplementation((x, y, z) => y > F && placed(x, y, z));
  const sent: ServerMessage[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(s, stand, { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  const join = (name: string, pos: Vec3 = stand) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  if (!open) game.changeSettings({ mode, peaceful });
  const list = names.map((n) => join(n));
  const [ana] = list;
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds * 15); i++) { game.tick(); each?.(); } };
  const raiders = () => game.entities.filter((e) => creature(e.kind));
  const data = (name: string): any => (sent.filter((m) => m.type === 'feature' && m.name === name).at(-1) as any)?.data;
  const options = (values: Record<string, number | boolean>) => game.changeSettings({ features: { raid: values } });
  /** Raiders are beaten as soon as they come. */
  const fight = () => { for (const e of raiders()) game.damageEntity(e, 999, { player: ana }); };
  const bag = (who = ana) => bagOf(game, who);
  const give = (item: string, count: number) => expect(addItem(bag(), { item, count })).toBeNull();
  const have = () => ({ ...countItems(bag()) });
  const wall = (z = -8, height = 2, block: number = B.planks) => {
    const cells: Vec3[] = [];
    for (let x = -3; x <= 3; x++) for (let y = UP; y < UP + height; y++) { s.set(x, y, z, block); cells.push([x, y, z]); }
    return cells;
  };
  const say = (action: string, params: Record<string, string | number> = {}, at: [number, number] = [0, -12]) => {
    const view: PlayerView = { pos: [...stand], yaw: 0, pitch: -0.3, hit: { block: [at[0], F, at[1]], adjacent: [at[0], UP, at[1]] } };
    const ctx = buildContext(s, view, 'Ana');
    const here = ctx.candidates.find((c) => c.refType === 'place' && c.focused)!.id;
    const object = ctx.candidates.find((c) => c.refType === 'object' && !c.label.includes('tree'))?.id ?? '';
    const full: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(params)) full[k] = v === 'here' ? here : v === 'it' ? object : v;
    const call: ActionCall = { action, params: full };
    return executeCalls(s, [call], ctx, 'Ana', game.settings.mode === 'survival' ? bag() : undefined).results[0];
  };
  /** A house from Pip, paid for in survival. */
  const house = () => {
    if (game.settings.mode === 'survival') for (const [item, n] of [['planks', 300], ['log', 128], ['glass', 60], ['lamp', 10], ['brick', 200], ['cobble', 200], ['door', 5]] as const) give(item, n);
    expect(say('build_structure', { structure: 'house', at: 'here', size: 3, material: 'wood' }).message).toMatch(/^I built/);
    return s.objects.get(s.lastBy.get('Ana')!)!;
  };
  /** Every block in the area above the floor. */
  const snapshot = () => {
    const out: string[] = [];
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) for (let y = F; y < 63; y++) if (s.get(x, y, z)) out.push(`${x},${y},${z},${s.get(x, y, z)}`);
    return out;
  };
  return { state: s, game, players, ana, join, sent, run, raiders, data, options, fight, bag, give, have, wall, say, house, snapshot };
}
/** Breaks what a raid could of these cells, as raiders do. */
const smash = (w: ReturnType<typeof world>, cells: readonly (readonly number[])[]) => {
  let n = 0;
  for (const [x, y, z] of cells) if (breakable(w.game, [x, y, z]) && breakBlock(w.state, [x, y, z])) n++;
  return n;
};

describe('starting and ending', () => {
  it('has the floor above the land, so the tests mean something', () => {
    for (let x = -40; x <= 40; x += 4) for (let z = -40; z <= 40; z += 4) expect(heightAt(1337, x, z)).toBeLessThan(F);
  });

  it('is off until started, sends waves from a distance, and stops', () => {
    const w = world();
    w.run(20);
    expect(w.raiders()).toEqual([]);
    expect(startRaid(w.game)).toBe(true);
    expect(startRaid(w.game)).toBe(false);
    expect(w.sent.find((m) => m.type === 'world_event')).toMatchObject({ name: 'raid', active: true, payload: { seconds: 180 } });
    expect(w.data('raid:status')).toMatchObject({ left: 12, wave: 0, waves: 3 });
    w.run(4);
    expect(w.raiders()).toEqual([]);
    w.run(1.7);
    expect(w.raiders().length).toBe(waveSizes({ raiders: 12, extra: 50, waves: 3 }, 1)[0]);
    for (const e of w.raiders()) expect(Math.hypot(e.pos[0] - 0.5, e.pos[2] - 0.5)).toBeGreaterThanOrEqual(14);
    w.game.message(w.ana, 'raid:stop', null);
    expect(w.raiders()).toEqual([]);
    expect(w.game.eventAge('raid')).toBeUndefined();
    expect(w.data('raid:result')).toMatchObject({ outcome: 'stopped', chased: 0 });
    expect(w.have()).toEqual({});
  });

  it('ends when the time runs out', () => {
    const w = world();
    w.options({ seconds: 30 });
    startRaid(w.game);
    w.run(29);
    expect(w.game.eventAge('raid')).toBeDefined();
    w.run(2);
    expect(w.data('raid:result')).toMatchObject({ outcome: 'time' });
    expect(w.raiders()).toEqual([]);
  });

  it('is won when every wave is beaten, with one badge in survival and no drops', () => {
    const w = world();
    startRaid(w.game);
    w.run(20, w.fight);
    expect(w.data('raid:result')).toMatchObject({ outcome: 'won', chased: 12, total: 12, reward: true });
    expect(w.have()).toEqual({ [RAID_BADGE]: 1 });
    expect(w.game.entities).toEqual([]);
    const creative = world({ mode: 'creative' });
    startRaid(creative.game);
    creative.run(20, creative.fight);
    expect(creative.data('raid:result')).toMatchObject({ outcome: 'won', reward: false });
    expect(creative.have()).toEqual({});
  });

  it('needs Peaceful off, and can switch it off just for the raid', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const w = world({ mode, peaceful: true });
      w.game.message(w.ana, 'raid:start', {});
      expect(w.game.eventAge('raid')).toBeUndefined();
      expect(w.data('raid:hint')).toMatch(/Peaceful/);
      w.game.message(w.ana, 'raid:start', { unpeace: 'yes' });
      expect(w.game.eventAge('raid')).toBeUndefined();
      w.game.message(w.ana, 'raid:start', { unpeace: true });
      expect([w.game.eventAge('raid'), w.game.settings.peaceful]).toEqual([0, false]);
      w.run(8);
      expect(w.raiders().length).toBeGreaterThan(0);
      stopRaid(w.game);
      expect(w.game.settings.peaceful).toBe(true);
    }
  });

  it('stops if Peaceful is switched on or the mode changes', () => {
    for (const patch of [{ peaceful: true }, { mode: 'creative' }] as const) {
      const w = world();
      startRaid(w.game);
      w.run(8);
      w.game.changeSettings(patch);
      expect([w.game.eventAge('raid'), w.raiders().length, w.game.settings.peaceful]).toEqual([undefined, 0, true]);
    }
  });

  it('tells someone who joins halfway, and grows with the players', () => {
    const w = world();
    startRaid(w.game);
    w.run(10);
    const ben = w.join('Ben', [3.5, UP, 0.5]);
    expect(w.game.welcome(ben).events).toMatchObject([{ name: 'raid', elapsed: expect.closeTo(10, 0) }]);
    expect(w.data('raid:status')).toMatchObject({ waves: 3, wave: 1 });
    expect(w.data('raid:status').left).toBeGreaterThan(12);
    const two = world({ names: ['Ana', 'Ben'] });
    startRaid(two.game);
    expect(two.data('raid:status').left).toBe(18);
    two.run(20, two.fight);
    expect(two.data('raid:result')).toMatchObject({ outcome: 'won', total: 18 });
    for (const p of two.players) expect(countItems(two.bag(p))[RAID_BADGE]).toBe(1);
  });

  it('keeps within its limits', () => {
    expect(waveSizes({ raiders: 40, extra: 100, waves: 5 }, 16).reduce((a, b) => a + b)).toBe(RAID_MAX_TOTAL);
    expect(waveSizes({ raiders: 3, extra: 0, waves: 5 }, 1)).toEqual([1, 1, 1]);
    const strength = (kinds: string[]) => kinds.reduce((n, k) => n + CREATURES.find((c) => c.kind === k)!.strength, 0);
    for (const n of [1, 4, 12]) for (const s of [50, 100, 200]) expect(waveKinds(n, 1, 3, s)).toHaveLength(n);
    expect(strength(waveKinds(8, 2, 3, 200))).toBeGreaterThan(strength(waveKinds(8, 0, 3, 50)));
    const w = world();
    w.options({ raiders: 40, waves: 1, atOnce: 5 });
    startRaid(w.game);
    w.run(10);
    expect(w.raiders()).toHaveLength(5);
  });

  it('ends if everyone leaves', () => {
    const w = world({ peaceful: true });
    startRaid(w.game, true);
    w.players.splice(0);
    w.game.left(w.ana);
    expect([w.game.eventAge('raid'), w.game.settings.peaceful]).toEqual([undefined, true]);
  });
});

describe('what may be broken', () => {
  it('is what was built: by hand or by Pip', () => {
    const w = world();
    const [cell] = w.wall();
    expect(breakable(w.game, cell)).toBe(true);
    const home = w.house();
    expect(home.cells.some((c) => breakable(w.game, [c[0], c[1], c[2]]))).toBe(true);
  });

  it('is never the land, scenery, trees, chests, furnaces, or what someone stands on', () => {
    const w = world();
    expect(breakable(w.game, [5, F, 5])).toBe(false);
    expect(breakable(w.game, [5, UP, 5])).toBe(false);
    w.state.set(5, UP, 5, B.leaves);
    w.state.set(6, UP, 5, B.water);
    w.state.set(7, UP, 5, B.flower);
    w.state.set(8, UP, 5, B.chest);
    w.state.set(9, UP, 5, B.furnace);
    w.state.set(10, UP, 5, B.furnace_lit);
    w.state.set(11, UP, 5, B.chest);
    boxAt(w.state, 'chest', [11, UP, 5]).slots[0] = { item: 'dirt', count: 3 };
    for (let x = 5; x <= 11; x++) expect(breakable(w.game, [x, UP, 5])).toBe(false);
    // Below the lie of the land, even if someone put it there.
    w.state.set(5, 3, 5, B.planks);
    expect(breakable(w.game, [5, 3, 5])).toBe(false);
    const scenery = (id: string, natural: boolean, recipe: any, x: number) => w.state.stamp([[x, UP, 9, B.dirt]], { kind: id, name: id, by: 'Ana', natural, recipe, baseY: F, center: [x, 9] }, newTransaction('Ana'));
    scenery('hill', false, { type: 'feature', kind: 'hill' }, 2);
    scenery('tree', true, undefined, 3);
    scenery('lamp_post', false, { type: 'feature', kind: 'lamp_post' }, 4);
    expect([2, 3, 4].map((x) => breakable(w.game, [x, UP, 9]))).toEqual([false, false, true]);
    w.state.set(0, UP, 0, B.planks);
    w.ana.pos = [0.5, UP + 1, 0.5];
    expect(breakable(w.game, [0, UP, 0])).toBe(false);
    w.ana.pos = [0.5, UP + 4, 0.5];
    expect(breakable(w.game, [0, UP, 0])).toBe(false);
    w.ana.pos = [3.5, UP, 0.5];
    expect(breakable(w.game, [0, UP, 0])).toBe(true);
  });

  it('is not broken by a whole raid when it may not be, however long', () => {
    const w = world();
    w.wall();
    w.options({ damage: false, seconds: 60 });
    const before = w.snapshot();
    startRaid(w.game);
    w.run(61);
    expect(w.snapshot()).toEqual(before);
    expect(w.state.broken.size).toBe(0);
  });
});

describe('raiders at work', () => {
  const only = (w: ReturnType<typeof world>) => { w.options({ raiders: 3, waves: 1 }); w.ana.pos = [0.5, UP, 14.5]; };

  it('crack a wall slowly, then break it, and leave the rest of the world alone', () => {
    const w = world({ mode: 'creative' });
    const cells = w.wall();
    const before = w.snapshot();
    only(w);
    startRaid(w.game);
    w.run(6);
    expect(w.state.broken.size).toBe(0);
    for (let i = 0; i < 900 && !w.state.broken.size; i++) w.game.tick();
    expect(w.sent.some((m) => m.type === 'feature' && m.name === 'raid:crack')).toBe(true);
    expect(w.state.broken.size).toBeGreaterThan(0);
    w.run(20);
    const after = new Set(w.snapshot());
    const gone = before.filter((c) => !after.has(c));
    expect(gone.length).toBe(w.state.broken.size);
    for (const c of gone) expect(cells.map(String)).toContain(c.split(',').slice(0, 3).join(','));
    stopRaid(w.game);
    expect(w.data('raid:result').damaged).toEqual([{ name: 'things built by hand', blocks: gone.length }]);
    repair(w.game);
    expect(w.snapshot()).toEqual(before);
  });

  it('go for buildings under a player who is flying', () => {
    const w = world({ mode: 'creative' });
    w.wall();
    only(w);
    w.ana.pos = [0.5, UP + 9, 6.5];
    startRaid(w.game);
    w.run(60);
    expect(w.state.broken.size).toBeGreaterThan(0);
  });

  it('get through a fence and a door', () => {
    const w = world({ mode: 'creative' });
    for (let x = -3; x <= 3; x++) w.state.set(x, UP, -8, B.fence);
    w.state.set(0, UP, -8, shapeId('door'));
    w.state.set(0, UP + 1, -8, shapeId('door', 0, 1));
    only(w);
    startRaid(w.game);
    w.run(60);
    expect(w.state.broken.size).toBeGreaterThan(0);
    // Both halves of the door go together.
    expect(w.state.broken.has(`0,${UP},-8`)).toBe(w.state.broken.has(`0,${UP + 1},-8`));
  });

  it('go for players in survival, and never hurt anyone in creative', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const w = world({ mode });
      let hurt = 0;
      startRaid(w.game);
      w.run(40, () => { if (w.ana.vitals.hp < 20) { hurt++; w.ana.vitals.hp = 20; } });
      expect(hurt > 0).toBe(mode === 'survival');
    }
  });

  it('can be chased off before they break anything', () => {
    const w = world();
    w.wall();
    only(w);
    startRaid(w.game);
    w.run(30, w.fight);
    expect([w.state.broken.size, w.data('raid:result').outcome]).toEqual([0, 'won']);
  });

  it('attack what addTargets gives, being hostile', () => {
    const w = world();
    startRaid(w.game);
    w.run(8);
    expect(w.raiders().every((e) => e.faction === 'hostile')).toBe(true);
  });

  it('never break more than can be remembered', () => {
    const w = world();
    for (let i = 0; i < RAID_MAX_BROKEN - 1; i++) w.state.broken.set(`${i},60,200`, B.planks);
    w.wall();
    only(w);
    startRaid(w.game);
    w.run(60);
    expect(w.state.broken.size).toBe(RAID_MAX_BROKEN - 1);
  });
});

describe('putting it back', () => {
  it('restores a Pip house exactly, doors and all, and it is whole again', () => {
    const w = world();
    const home = w.house();
    const door = home.cells.find((c) => BLOCKS[c[3]].shape?.family === 'door')!;
    w.game.interact(w.ana, { block: [door[0], door[1], door[2]] });
    w.state.set(door[0], door[1], door[2], door[3]);
    const before = w.snapshot();
    const bag = w.have();
    const whole = w.state.intact(home).length;
    expect(smash(w, home.cells)).toBeGreaterThan(20);
    expect(w.state.intact(home).length).toBeLessThan(whole);
    expect(w.have()).toEqual(bag);
    w.game.message(w.ana, 'raid:repair', null);
    expect(w.snapshot()).toEqual(before);
    expect(w.state.intact(home).length).toBe(whole);
    expect(w.state.broken.size).toBe(0);
  });

  it('leaves what was built since, and does the rest later', () => {
    const w = world();
    const cells = w.wall();
    const before = w.snapshot();
    smash(w, cells);
    w.state.set(...cells[0], B.glass);
    expect(repair(w.game)).toEqual({ fixed: cells.length - 1, left: 1 });
    expect(w.state.get(...cells[0])).toBe(B.glass);
    w.state.set(...cells[0], B.air);
    expect(repair(w.game)).toEqual({ fixed: 1, left: 0 });
    expect(w.snapshot()).toEqual(before);
  });

  it('never shuts anyone in a block, and keeps a door in one piece', () => {
    const w = world();
    w.state.set(2, UP, -8, shapeId('door'));
    w.state.set(2, UP + 1, -8, shapeId('door', 0, 1));
    breakBlock(w.state, [2, UP, -8]);
    breakBlock(w.state, [2, UP + 1, -8]);
    w.state.set(2, UP + 1, -8, B.glass);
    expect(mend(w.state)).toEqual({ fixed: 0, left: 2 });
    w.state.set(2, UP + 1, -8, B.air);
    w.ana.pos = [2.5, UP, -7.5 - 0.3];
    w.ana.pos = [2.5, UP, -7.2];
    w.state.set(4, UP, -8, B.planks);
    breakBlock(w.state, [4, UP, -8]);
    w.ana.pos = [4.5, UP, -7.5];
    expect(repair(w.game)).toEqual({ fixed: 2, left: 1 });
    w.ana.pos = stand;
    expect(repair(w.game)).toEqual({ fixed: 1, left: 0 });
  });

  it('is offered only after the raid', () => {
    const w = world();
    const cells = w.wall();
    smash(w, cells);
    startRaid(w.game);
    w.game.message(w.ana, 'raid:repair', null);
    expect(w.state.broken.size).toBe(cells.length);
    stopRaid(w.game);
    w.game.message(w.ana, 'raid:repair', null);
    expect(w.state.broken.size).toBe(0);
  });

  it('is kept through a restart, in the middle of a raid too', () => {
    const w = world({ peaceful: true });
    const cells = w.wall();
    const before = w.snapshot();
    startRaid(w.game, true);
    w.run(6);
    smash(w, cells);
    const dir = mkdtempSync(join(tmpdir(), 'raid-'));
    dirs.push(dir);
    w.state.save(dir);
    const again = world({ state: GameState.load(dir, 1), open: true });
    expect([again.game.eventAge('raid'), again.game.settings.peaceful, again.raiders().length]).toEqual([undefined, true, 0]);
    expect(again.state.broken.size).toBe(cells.length);
    repair(again.game);
    expect(again.snapshot()).toEqual(before);
  });
});

describe('Pip afterwards, and no item from nothing', () => {
  /** Everything a player has, counting each block of theirs standing in the world as one of what it gives. */
  const total = (bag: Record<string, number>) => Object.entries(bag).sort();

  it('removing a house after raid and repair gives back exactly what it cost', () => {
    const w = world();
    const home = w.house();
    const paid = { ...home.paid };
    const bag = w.have();
    smash(w, home.cells);
    repair(w.game);
    expect(w.say('remove_object', { target: 'it' }).ok).toBe(true);
    const after = w.have();
    for (const [item, n] of Object.entries(paid)) expect(after[item]).toBe((bag[item] ?? 0) + n);
    // Nothing is left to bring back.
    expect(w.state.broken.size).toBe(0);
  });

  it('moving, removing or undoing a damaged house mends it first, so the totals are the same as with no raid', () => {
    for (const action of ['remove_object', 'move_object', 'undo_last'] as const) {
      const outcome = (raid: boolean) => {
        const w = world();
        const home = w.house();
        if (raid) smash(w, home.cells);
        const params = action === 'undo_last' ? {} : action === 'move_object' ? { target: 'it', to: 'here' } : { target: 'it' };
        expect(w.say(action, params as Record<string, string>, [16, -16]).ok).toBe(true);
        expect(w.state.broken.size).toBe(0);
        repair(w.game);
        return { bag: total(w.have()), world: w.snapshot() };
      };
      expect(outcome(true)).toEqual(outcome(false));
    }
  });

  it('undo after a repair works, and redo too', () => {
    const w = world();
    const bag = () => total(w.have());
    const home = w.house();
    const [built, spent] = [w.snapshot(), bag()];
    smash(w, home.cells);
    repair(w.game);
    expect(w.say('undo_last').ok).toBe(true);
    expect(w.say('redo_last').ok).toBe(true);
    expect(w.snapshot()).toEqual(built);
    expect(bag()).toEqual(spent);
  });

  it('a door can be added to a house that was damaged and mended', () => {
    const w = world({ mode: 'creative' });
    const home = w.house();
    const cells = home.cells.filter((c) => BLOCKS[c[3]].shape?.family === 'door') as Edit[];
    for (const [x, y, z] of cells) w.state.set(x, y, z, B.air);
    smash(w, home.cells);
    expect(w.say('add_door', { target: 'it' }).ok).toBe(true);
    expect(w.state.broken.size).toBe(0);
  });

  it('digging after a raid and repair gets no more than before', () => {
    const w = world();
    const cells = w.wall(-8, 1);
    smash(w, cells);
    // Their own block in the hole, taken out again, then the repair.
    w.give('planks', 1);
    expect(w.game.state.set(...cells[0], B.planks)).toBe(true);
    bagOf(w.game, w.ana).fill(null);
    w.state.set(...cells[0], B.air);
    w.give('planks', 1);
    repair(w.game);
    expect([w.have().planks, cells.filter((c) => w.state.get(...c) === B.planks).length]).toEqual([1, cells.length]);
  });
});

describe('with the garden mod on', () => {
  const [dewcup, breezebell, rootknot] = PLANTS;
  /** A plant placed by hand on a block of soil somebody laid, so the soil is something a raid can break. */
  const planted = (w: ReturnType<typeof world>, p: (typeof PLANTS)[number], x: number, z: number) => {
    w.state.set(x, UP, z, B.dirt);
    if (w.game.settings.mode === 'survival') {
      w.give(p.item, 1);
      w.game.message(w.ana, 'survival:select', { slot: w.bag().findIndex((s) => s?.item === p.item) });
    }
    expect(w.game.edit(w.ana, [x, UP + 1, z, p.block])).toBe(true);
    return plantAt(w.game, [x, UP + 1, z])!;
  };

  it('raiders are hostile to the plants, which fight back and are fought', () => {
    const w = world({ mode: 'creative' });
    w.game.changeSettings({ mods: { [GARDEN]: true } });
    w.options({ raiders: 3, waves: 1 });
    // Soil in the lie of the land, so the plants stand level with the raiders.
    for (const x of [0, 2]) w.state.set(x, F, -3, B.dirt);
    const place = (p: (typeof PLANTS)[number], x: number) => {
      expect(w.game.edit(w.ana, [x, UP, -3, p.block])).toBe(true);
      return plantAt(w.game, [x, UP, -3])!;
    };
    const roots = place(rootknot, 0);
    const bell = place(breezebell, 2);
    bell.state.secs = breezebell.grow;
    // Far enough off that the raiders have eyes for the plants.
    w.ana.pos = [0.5, UP, 18.5];
    startRaid(w.game);
    w.run(6);
    const [raider] = w.raiders();
    expect(raider.faction).toBe('hostile');
    w.raiders().forEach((e, i) => { e.pos = [roots.pos[0] + i * 0.2, UP, roots.pos[2] + 0.9]; });
    expect(chooseTarget(w.game, raider)?.entity).toBe(roots);
    let hurt = false;
    let shot = false;
    w.run(40, () => {
      hurt ||= roots.hp < roots.maxHp;
      shot ||= w.raiders().some((e) => e.hp < e.maxHp);
    });
    expect([hurt, shot]).toEqual([true, true]);
  });

  it('breaks no plant, and repair puts back the soil and never the plant', () => {
    const w = world();
    w.game.changeSettings({ mods: { [GARDEN]: true } });
    w.ana.pos = [4.5, UP, -5.5];
    planted(w, dewcup, 4, -8);
    const count = () => (countItems(w.bag())[dewcup.item] ?? 0)
      + drops(w.game).filter((e) => e.state.item === dewcup.item).reduce((n, e) => n + (e.state.count as number), 0)
      + (w.state.get(4, UP + 1, -8) === dewcup.block ? 1 : 0);
    expect(count()).toBe(1);
    expect(breakable(w.game, [4, UP + 1, -8])).toBe(false);
    startRaid(w.game);
    expect(breakBlock(w.state, [4, UP, -8])).toBe(true);
    w.run(1);
    expect([plantAt(w.game, [4, UP + 1, -8]), w.state.get(4, UP + 1, -8), count()]).toEqual([undefined, B.air, 1]);
    stopRaid(w.game);
    w.game.message(w.ana, 'raid:repair', null);
    w.run(1);
    expect([w.state.get(4, UP, -8), w.state.get(4, UP + 1, -8), w.state.broken.size, count()]).toEqual([B.dirt, B.air, 0, 1]);
  });

  it('leaves a plant somebody put in the hole', () => {
    const w = world({ mode: 'creative' });
    w.game.changeSettings({ mods: { [GARDEN]: true } });
    w.state.set(4, UP, -8, B.dirt);
    w.state.set(4, UP + 1, -8, B.planks);
    breakBlock(w.state, [4, UP + 1, -8]);
    expect(w.game.edit(w.ana, [4, UP + 1, -8, dewcup.block])).toBe(true);
    expect(repair(w.game)).toEqual({ fixed: 0, left: 1 });
    expect(plantAt(w.game, [4, UP + 1, -8])).toBeDefined();
  });
});

describe('raid settings for the raiders themselves', () => {
  const first = (values: Record<string, number>) => {
    const w = world();
    w.options(values);
    expect(startRaid(w.game)).toBe(true);
    w.run(6);
    return { ...w, raider: w.raiders()[0] };
  };

  it('multiply their health', () => {
    const { raider } = first({ health: 200 });
    expect(raider.maxHp).toBe(creature(raider.kind)!.hp * 2);
    expect(raider.hp).toBe(raider.maxHp);
  });

  it('multiply what their blows do', () => {
    for (const [hits, times] of [[100, 1], [300, 3]]) {
      const w = first({ hits });
      w.wall();
      const harm = vi.spyOn(w.game, 'damagePlayer');
      const { raider } = w;
      raider.pos = [w.ana.pos[0] + 1, UP, w.ana.pos[2]];
      w.run(4);
      const blows = harm.mock.calls.filter((c) => c[2] === `a ${creature(raider.kind)!.name.toLowerCase()}`);
      expect(blows.length).toBeGreaterThan(0);
      expect(blows[0][1]).toBe(creature(raider.kind)!.damage * times);
    }
  });

  it('set how close a player must be before they are turned on', () => {
    for (const [notice, turns] of [[3, false], [12, true]] as const) {
      const w = first({ notice });
      const cells = w.wall(-20);
      const { raider } = w;
      raider.pos = [w.ana.pos[0], UP, w.ana.pos[2] - 6];
      setTarget(raider, cells[3]);
      expect(chooseTarget(w.game, raider)?.player === w.ana).toBe(turns);
    }
  });
});
