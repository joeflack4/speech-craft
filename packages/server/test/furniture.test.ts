import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createAgent } from '@speech-craft/effects';
import {
  B, BLOCKS, CATALOGUE, CURTAIN_CLOTHS, DIRS, FURNITURE_BLOCKS, TEST_CREATURE, bedtime, blockBoxes, bodyBumps, bumpBoxes, bookRecipes, fenceJoins, freshVitals,
  furnitureCells, furnitureFacing, furnitureParts, itemDef, namedPieces, partnerOf, type Agent, type Edit, type PlayerView, type ServerMessage,
  type TurnInput, type Vec3, type WorldSettings,
} from '@speech-craft/shared';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import '../src/features';
import { besideBed, poseOf } from '../src/features/furniture';
import { breakable, repair, startRaid, stopRaid } from '../src/features/raid';
import { pipTurn } from '../src/features/pip';
import { planFurniture } from '../src/furnish';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, countItems, newSlots, addItem } from '../src/inventory';
import { breakBlock, mend } from '../src/raid-damage';
import { GameState, type WorldObject } from '../src/state';

const dir = mkdtempSync(join(tmpdir(), 'speechcraft-furniture-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const WAYS = ['n', 'e', 's', 'w'] as const;
const CLOTHS = ['white', 'red', 'yellow', 'green', 'blue', 'purple'] as const;

/** A flat stone floor at height 40, and as many players as are named. */
function arena(names = ['Ana'], settings?: Partial<WorldSettings>) {
  const state = new GameState(1337);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y < 50; y++) state.set(x, y, z, y === 40 ? B.stone : B.air);
  state.drainEdits();
  const players: GamePlayer[] = names.map((name, i) => ({ id: `p${i + 1}`, name, pos: [0.5 + i, 41, 1.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() }));
  const sent: { to?: string; msg: ServerMessage }[] = [];
  const game = new Game(state, [8.5, 41, 8.5], { players: () => players, send: (p, msg) => sent.push({ to: p.id, msg }), broadcast: (msg) => sent.push({ msg }), flushEdits: () => {} });
  if (settings) game.changeSettings(settings);
  const [ana] = players;
  const place = (x: number, y: number, z: number, b: number, who = ana) => game.edit(who, [x, y, z, b]);
  const use = (block: Vec3, who = ana) => game.interact(who, { block });
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  const features = (name: string) => sent.flatMap((s) => (s.msg.type === 'feature' && s.msg.name === name ? [{ to: s.to, data: s.msg.data as any }] : []));
  const hints = () => features('survival:hint').map((f) => f.data as string);
  const night = () => state.setTime(0.9);
  /** A bed with its foot at (0, 41, -1), head toward `way`. */
  const bed = (x = 0, z = -1, cloth: (typeof CLOTHS)[number] = 'red') => place(x, 41, z, B[`bed_${cloth}`]);
  return { state, game, players, ana, sent, place, use, run, features, hints, night, bed };
}
const cellsOf = (state: GameState, cells: readonly Vec3[]) => cells.map((c) => state.get(...c));
const get = (state: GameState) => state.get;

describe('the pieces', () => {
  it('keeps its block ids, which are in saved worlds', () => {
    expect(FURNITURE_BLOCKS.map((b) => b.id)).toEqual(Array.from({ length: 35 }, (_, i) => 165 + i));
    expect([B.bed_white, B.bed_purple, B.rug_white, B.curtains_white, B.wardrobe, B.chair, B.bench, B.table, B.floor_lamp, B.shelf, B.picture, B.clock])
      .toEqual([169, 174, 175, 181, 184, 189, 193, 195, 196, 197, 198, 199]);
  });
  it('has an item and a workbench recipe for each, in wool colours', () => {
    const items = [...CLOTHS.flatMap((c) => [`bed_${c}`, `rug_${c}`]), ...CURTAIN_CLOTHS.map((c) => `curtains_${c}`), 'wardrobe', 'chair', 'bench', 'table', 'floor_lamp', 'shelf', 'picture', 'clock'];
    const recipes = bookRecipes({ mode: 'survival', peaceful: false, mods: {}, features: {} });
    for (const id of items) {
      expect(itemDef(id)?.block, id).toBe(B[id as keyof typeof B]);
      const recipe = recipes.find((r) => r.output.item === id);
      expect(recipe?.place, id).toBe('workbench');
      for (const input of Object.keys(recipe!.inputs)) expect(itemDef(input), input).toBeDefined();
    }
    expect(recipes.find((r) => r.output.item === 'bed_green')!.inputs).toHaveProperty('wool_green');
    expect(itemDef('bed')).toBeUndefined();
    expect(itemDef('wardrobe_top')).toBeUndefined();
  });

  it.each(WAYS.map((w, i) => [w, i] as const))('a bed and a wardrobe put down facing %s are each two cells', (_w, way) => {
    const { state, ana, place } = arena();
    ana.yaw = [0, -Math.PI / 2, Math.PI, Math.PI / 2][way];
    const [dx, dz] = DIRS[way];
    expect(place(0, 41, -3, B.bed_blue)).toBe(true);
    const head: Vec3 = [dx, 41, -3 + dz];
    expect(cellsOf(state, [[0, 41, -3], head])).toEqual([B.bed_blue, 165 + way]);
    expect([furnitureFacing(get(state), [0, 41, -3]), furnitureFacing(get(state), head)]).toEqual([way, way]);
    expect(partnerOf(get(state), B.bed_blue, [0, 41, -3])).toEqual(head);
    expect(partnerOf(get(state), 165 + way, head)).toEqual([0, 41, -3]);
    place(5, 41, 5, B.wardrobe + way);
    expect(cellsOf(state, [[5, 41, 5], [5, 42, 5]])).toEqual([B.wardrobe + way, B.wardrobe_top]);
    expect(furnitureFacing(get(state), [5, 42, 5])).toBe(way);
    // Either half takes the other with it.
    for (const [from, gone] of [[[0, 41, -3], head], [[5, 42, 5], [5, 41, 5]]] as [Vec3, Vec3][]) {
      place(...from, B.air);
      expect(cellsOf(state, [from, gone])).toEqual([B.air, B.air]);
    }
    place(0, 41, -3, B.bed_blue);
    place(...head, B.air);
    expect(state.get(0, 41, -3)).toBe(B.air);
  });

  it.each(WAYS.map((w, i) => [w, i] as const))('every piece turns with %s and stays in its cell', (_w, way) => {
    const { state } = arena();
    for (const w of [0, 1, 2, 3]) state.set(DIRS[w][0], 42, DIRS[w][1], w === way ? B.planks : B.air);
    for (const id of [B.chair, B.bench, B.table, B.floor_lamp, B.wardrobe, B.shelf, B.picture, B.clock, B.curtains_red, B.rug_green, B.bed_red]) {
      const made = furnitureCells(get(state), id, way, [0, 42, 0]);
      // The wall is where the head of the bed would go.
      if (typeof made === 'string') { expect(made).toMatch(/floor|two blocks/); continue; }
      for (const [x, y, z, b] of made) state.set(x, y, z, b);
      for (const [x, y, z, b] of made) {
        const joins = fenceJoins(get(state), b, x, y, z);
        for (const box of [...furnitureParts(b, joins).map((p) => p.box), ...blockBoxes(b, joins), ...bumpBoxes(b, joins)]) {
          for (let i = 0; i < 3; i++) { expect(box[i]).toBeGreaterThanOrEqual(-1e-9); expect(box[i + 3]).toBeLessThanOrEqual(1 + 1e-9); expect(box[i]).toBeLessThan(box[i + 3]); }
        }
      }
      // What hangs on a wall or has a back faces away from it.
      if (([B.shelf, B.picture, B.clock, B.curtains_red, B.chair, B.wardrobe] as number[]).includes(id)) expect(furnitureFacing(get(state), [0, 42, 0])).toBe(way);
      for (const [x, y, z] of made) state.set(x, y, z, B.air);
    }
  });

  it('puts curtains at the window rather than a wall', () => {
    const { state, place } = arena();
    state.set(0, 41, -1, B.planks);
    state.set(1, 41, 0, B.glass);
    place(0, 41, 0, B.curtains_white);
    expect(furnitureFacing(get(state), [0, 41, 0])).toBe(1);
    place(0, 41, 0, B.air);
    place(0, 41, 0, B.picture);
    expect(furnitureFacing(get(state), [0, 41, 0])).toBe(0);
  });

  it('refuses what has no room, floor or wall, and halves placed by themselves', () => {
    const { state, ana, place } = arena();
    ana.yaw = 0;
    state.set(0, 41, -4, B.stone);
    expect(place(0, 41, -3, B.bed_red)).toBe(false);
    for (const bad of [165, B.wardrobe_top]) expect(place(3, 41, 3, bad)).toBe(false);
    expect(place(3, 45, 3, B.rug_red)).toBe(false);
    expect(place(3, 41, 3, B.picture)).toBe(false);
    state.set(5, 42, 5, B.stone);
    expect(place(5, 41, 5, B.wardrobe)).toBe(false);
    expect(place(0, 41, -4, B.chair)).toBe(false);
    expect([state.get(0, 41, -3), state.get(3, 41, 3)]).toEqual([B.air, B.air]);
  });

  it('takes down rugs and wall pieces when what held them goes', () => {
    const { state, place } = arena();
    place(2, 41, 2, B.stone);
    place(2, 42, 2, B.rug_red);
    place(4, 41, -2, B.planks);
    place(4, 41, -1, B.clock);
    place(2, 41, 2, B.air);
    place(4, 41, -2, B.air);
    expect(cellsOf(state, [[2, 42, 2], [4, 41, -1]])).toEqual([B.air, B.air]);
  });

  it('gives back exactly one item for what is dug in survival, whichever half', () => {
    const { state, game, ana, place, run } = arena(['Ana'], { mode: 'survival' });
    const bag = bagOf(game, ana);
    bag[0] = { item: 'bed_green', count: 2 };
    bag[1] = { item: 'wardrobe', count: 1 };
    const total = () => { const have = countItems(bag); return [have.bed_green ?? 0, have.wardrobe ?? 0]; };
    ana.yaw = 0;
    expect(place(0, 41, -1, B.bed_green)).toBe(true);
    expect(total()).toEqual([1, 1]);
    game.message(ana, 'survival:select', { slot: 1 });
    expect(place(3, 41, 1, B.wardrobe)).toBe(true);
    expect(total()).toEqual([1, 0]);
    const dig = (at: Vec3) => {
      const before = state.get(...at);
      const then = Date.now;
      game.message(ana, 'survival:dig', { block: at, slot: 1 });
      Date.now = () => then() + 60_000;
      try { expect(place(...at, B.air)).toBe(true); } finally { Date.now = then; }
      expect(before).not.toBe(B.air);
      run(0.2);
    };
    dig([0, 41, -2]);
    expect(total()).toEqual([2, 0]);
    expect(state.get(0, 41, -1)).toBe(B.air);
    dig([3, 42, 1]);
    expect(total()).toEqual([2, 1]);
    expect(state.get(3, 41, 1)).toBe(B.air);
    expect(game.entities.filter((e) => e.def.item)).toEqual([]);
  });

  it('reads old worlds, and keeps beds and homes in saved ones', () => {
    const a = arena();
    a.ana.yaw = 0;
    a.bed();
    a.use([0, 41, -1]);
    a.state.save(dir);
    const state = GameState.load(dir, 1);
    expect([state.get(0, 41, -1), state.get(0, 41, -2)]).toEqual([B.bed_red, 165]);
    const player: GamePlayer = { id: 'p1', name: 'ana', pos: [0, 41, 0], yaw: 0, pitch: 0, guest: false, vitals: { ...freshVitals(), hp: 0, dead: true } };
    const game = new Game(state, [8.5, 41, 8.5], { players: () => [player], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
    game.respawn(player);
    expect(Math.hypot(player.pos[0] - 0.5, player.pos[2] + 1)).toBeLessThan(2);
  });
});

describe('sleeping', () => {
  it('skips the night when you are alone, and gets you up beside the bed', () => {
    const { state, game, ana, use, run, night, bed, features, hints } = arena();
    ana.yaw = 0;
    bed();
    night();
    use([0, 41, -2]);
    expect(poseOf(game, ana)).toMatchObject({ kind: 'lie', cell: [0, 41, -1] });
    expect(bodyBumps(get(state), ana.pos, 0.6, 1.8)).toBeNull();
    run(2);
    expect(bedtime(state.time)).toBe(true);
    run(2);
    expect(state.time).toBeCloseTo(0.3, 2);
    expect(poseOf(game, ana)).toBeUndefined();
    expect(features('furniture:pose').at(-1)!.data).toEqual({ id: 'p1', kind: null });
    expect(hints()).toContain('Good morning!');
    expect(bodyBumps(get(state), ana.pos, 0.6, 1.8)).toBeNull();
  });

  it.each(['creative', 'survival'] as const)('works in %s, peaceful or not', (mode) => {
    const { state, game, ana, use, run, night, bed } = arena(['Ana'], { mode, peaceful: true });
    ana.yaw = 0;
    if (mode === 'survival') bagOf(game, ana)[0] = { item: 'bed_red', count: 1 };
    bed();
    night();
    use([0, 41, -1]);
    run(4);
    expect(state.time).toBeCloseTo(0.3, 2);
  });

  it('waits for friends, says who is still up, and goes on when they are in bed or agree', () => {
    const { state, game, players, ana, use, run, night, bed, features } = arena(['Ana', 'Bo', 'Cy']);
    const [, bo, cy] = players;
    ana.yaw = bo.yaw = 0;
    bed(0, -1);
    bed(1, -1, 'blue');
    night();
    use([0, 41, -1]);
    run(5);
    expect(bedtime(state.time)).toBe(true);
    expect(features('furniture:night').at(-1)!.data).toEqual({ sleepers: ['Ana'], waiting: ['Bo', 'Cy'], ids: ['p2', 'p3'] });
    use([1, 41, -1], bo);
    run(1);
    expect(features('furniture:night').at(-1)!.data).toEqual({ sleepers: ['Ana', 'Bo'], waiting: ['Cy'], ids: ['p3'] });
    game.message(cy, 'furniture:agree', null);
    run(5);
    expect(state.time).toBeCloseTo(0.3, 1);
    expect([poseOf(game, ana), poseOf(game, bo)]).toEqual([undefined, undefined]);
    expect(features('furniture:night').at(-1)!.data).toBeNull();
  });

  it('forgets a yes once nobody is in bed, and takes none before', () => {
    const { state, game, players, ana, use, run, night, bed } = arena(['Ana', 'Bo']);
    const [, bo] = players;
    ana.yaw = 0;
    bed();
    night();
    game.message(bo, 'furniture:agree', null);
    use([0, 41, -1]);
    run(5);
    expect(bedtime(state.time)).toBe(true);
    game.message(bo, 'furniture:agree', null);
    game.message(ana, 'furniture:up', null);
    run(1);
    use([0, 41, -1]);
    run(5);
    expect(bedtime(state.time)).toBe(true);
  });

  it('does not count a player who has left or is out of hearts', () => {
    const { state, players, ana, use, run, night, bed } = arena(['Ana', 'Bo']);
    ana.yaw = 0;
    bed();
    night();
    use([0, 41, -1]);
    players[1].vitals.dead = true;
    run(5);
    expect(state.time).toBeCloseTo(0.3, 1);
  });

  it('gives a bed to one player at a time', () => {
    const { game, players, ana, use, night, bed, hints } = arena(['Ana', 'Bo']);
    ana.yaw = 0;
    bed();
    night();
    use([0, 41, -1]);
    use([0, 41, -2], players[1]);
    expect(poseOf(game, players[1])).toBeUndefined();
    expect(hints().at(-1)).toContain('Someone is in that bed');
  });

  it('says why not: daytime, raiders, something spooky, no room, too far', () => {
    const { state, game, ana, use, night, bed, place, hints } = arena(['Ana'], { peaceful: false });
    ana.yaw = 0;
    bed();
    const tried = (words: string) => { use([0, 41, -1]); expect(hints().at(-1)).toContain(words); expect(poseOf(game, ana)).toBeUndefined(); };
    state.setTime(0.4);
    tried('when it gets dark');
    night();
    place(3, 41, 3, B.planks);
    expect(startRaid(game)).toBe(true);
    tried('raiders');
    stopRaid(game);
    const beast = game.spawn(TEST_CREATURE, [3.5, 41, -1.5], { faction: 'hostile' })!;
    tried('spooky');
    game.despawn(beast);
    ana.pos = [0.5, 41, 6.5];
    tried('closer');
    ana.pos = [0.5, 41, 1.5];
    for (const [x, z] of [[-1, -1], [1, -1], [0, 0], [-1, -2], [1, -2], [0, -3]]) for (const y of [41, 42, 43]) state.set(x, y, z, B.stone);
    tried('no room');
  });

  it('wakes you for raiders, creatures, harm, a broken bed and walking off', () => {
    const t = arena(['Ana'], { peaceful: false });
    const { state, game, ana, use, run, night, bed, place } = t;
    ana.yaw = 0;
    place(5, 41, 5, B.planks);
    const lie = () => { game.message(ana, 'furniture:up', null); if (state.get(0, 41, -1) !== B.bed_red) bed(); night(); ana.pos = [0.5, 41, 1.5]; use([0, 41, -1]); expect(poseOf(game, ana)?.kind).toBe('lie'); };
    lie(); startRaid(game); run(0.2); expect(poseOf(game, ana)).toBeUndefined(); stopRaid(game);
    lie(); const beast = game.spawn(TEST_CREATURE, [3.5, 41, -1.5], { faction: 'hostile' })!; run(0.2); expect(poseOf(game, ana)).toBeUndefined(); game.despawn(beast);
    lie(); game.damagePlayer(ana, 1, 'a test'); expect(poseOf(game, ana)).toBeUndefined();
    lie(); place(0, 41, -1, B.air); run(0.2); expect(poseOf(game, ana)).toBeUndefined();
    lie(); run(2); ana.pos = [ana.pos[0] + 2, ana.pos[1], ana.pos[2]]; run(0.2); expect(poseOf(game, ana)).toBeUndefined();
  });

  it('brings you back to your bed, or to the start if it is gone or walled in', () => {
    const { state, game, ana, use, bed, hints, place } = arena();
    ana.yaw = 0;
    bed();
    state.setTime(0.4);
    use([0, 41, -1]);
    const die = () => { game.damagePlayer(ana, 100, 'a test'); game.respawn(ana); game.tick(5); return ana.pos; };
    const back = die();
    expect(Math.hypot(back[0] - 0.5, back[2] + 0.5)).toBeLessThan(2.1);
    expect(bodyBumps(get(state), back, 0.6, 1.8)).toBeNull();
    for (const [x, z] of [[-1, -1], [1, -1], [0, 0], [-1, -2], [1, -2], [0, -3]]) for (const y of [41, 42, 43]) state.set(x, y, z, B.stone);
    expect(die()).toEqual([8.5, 41, 8.5]);
    expect(hints().at(-1)).toContain('no room');
    place(0, 41, -1, B.air);
    expect(die()).toEqual([8.5, 41, 8.5]);
    expect(hints().at(-1)).toContain('bed is gone');
  });

  it('finds a way out of a bed on every side', () => {
    for (const [fx, fz] of [[-1, -1], [1, -1], [0, 0], [-1, -2], [1, -2], [0, -3]]) {
      const { state, game, ana, bed } = arena();
      ana.yaw = 0;
      bed();
      for (const [x, z] of [[-1, -1], [1, -1], [0, 0], [-1, -2], [1, -2], [0, -3]]) if (x !== fx || z !== fz) for (const y of [41, 42, 43]) state.set(x, y, z, B.stone);
      expect(besideBed(game, [0, 41, -1], [0, 41, -2])).toEqual([fx + 0.5, 41, fz + 0.5]);
    }
  });
});

describe('sitting', () => {
  it.each(WAYS.map((w, i) => [w, i] as const))('on a chair facing %s, looking out from it, until you move', (_w, way) => {
    const { game, ana, place, use, run, features } = arena();
    place(0, 41, -1, B.chair + way);
    use([0, 41, -1]);
    const yaw = poseOf(game, ana)!.yaw;
    // Away from the back of the chair.
    expect([Math.round(-Math.sin(yaw)) + 0, Math.round(-Math.cos(yaw)) + 0]).toEqual([0 - DIRS[way][0], 0 - DIRS[way][1]]);
    expect(features('furniture:pose').at(-1)!.data).toMatchObject({ id: 'p1', kind: 'sit', cell: [0, 41, -1] });
    run(3);
    expect(poseOf(game, ana)).toBeDefined();
    game.message(ana, 'furniture:up', null);
    expect(poseOf(game, ana)).toBeUndefined();
  });

  it('seats one to a chair, only close by, and gets you up somewhere free', () => {
    const { state, game, players, ana, place, use, run, hints } = arena(['Ana', 'Bo']);
    const [, bo] = players;
    place(0, 41, -1, B.bench);
    use([0, 41, -1]);
    use([0, 41, -1], bo);
    expect(poseOf(game, bo)).toBeUndefined();
    state.set(...(ana.pos.map(Math.floor) as Vec3), B.stone);
    game.message(ana, 'furniture:up', null);
    expect(bodyBumps(get(state), ana.pos, 0.6, 1.8)).toBeNull();
    ana.pos = [0.5, 41, 4.5];
    use([0, 41, -1]);
    expect(hints().at(-1)).toContain('closer');
    ana.pos = [0.5, 41, 0.5];
    use([0, 41, -1]);
    place(0, 41, -1, B.air);
    run(0.2);
    expect(poseOf(game, ana)).toBeUndefined();
  });

  it('shows someone who joins who is already sitting', () => {
    const { game, players, place, use, features } = arena(['Ana', 'Bo']);
    place(0, 41, -1, B.chair);
    use([0, 41, -1]);
    game.joined(players[1]);
    expect(features('furniture:pose').filter((f) => f.to === 'p2')).toHaveLength(1);
  });
});

// ---------- Pip ----------

/** Flat grass, and one thing Pip built 12 blocks away. */
function village(structure: string, size: number, yaw = 0) {
  const state = new GameState(1337);
  for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) for (let h = 1; h < 64; h++) state.set(x, h, z, h < 30 ? B.dirt : h === 30 ? B.grass : B.air);
  const look: PlayerView = { pos: [0.5, 31, 0.5], yaw, pitch: -0.2, hit: { block: [Math.round(-Math.sin(yaw) * 14), 30, Math.round(-Math.cos(yaw) * 14)], adjacent: [Math.round(-Math.sin(yaw) * 14), 31, Math.round(-Math.cos(yaw) * 14)] } };
  const call = (action: string, params: Record<string, unknown>, bag?: Parameters<typeof executeCalls>[4], said = '') => {
    const ctx = buildContext(state, look, 'Ana');
    ctx.said = said;
    return executeCalls(state, [{ action, params: params as never }], ctx, 'Ana', bag).results[0];
  };
  const built = call('build_structure', { structure, material: 'auto', size, at: 'place:crosshair' });
  const house = (): WorldObject => state.objects.get(built.objectId!)!;
  return { state, call, house, look, built };
}
const pieces = (state: GameState, o: WorldObject) => o.cells.filter((c) => BLOCKS[c[3]]?.furniture && state.get(c[0], c[1], c[2]) === c[3]);
const names = (list: Edit[]) => list.map((c) => BLOCKS[c[3]].furniture!.piece).sort();

/** Checks the rules for where Pip puts things, and that the whole floor can still be walked. */
function wellPlaced(state: GameState, o: WorldObject): void {
  const made = pieces(state, o);
  const doors = o.cells.filter((c) => BLOCKS[c[3]]?.shape?.family === 'door' && !BLOCKS[c[3]].shape!.half);
  expect(doors.length).toBeGreaterThan(0);
  const floorY = doors[0][1];
  for (const [x, y, z, id] of made) {
    expect(o.replaced.find((c) => c[0] === x && c[1] === y && c[2] === z)?.[3] ?? B.air, 'put over something').toBe(B.air);
    // Nothing next to a door, on either side of it.
    for (const d of doors) if (y - floorY < 2) expect(Math.abs(d[0] - x) + Math.abs(d[2] - z), `${BLOCKS[id].key} by the door`).toBeGreaterThan(1);
    // Something underneath what stands on the floor.
    const piece = BLOCKS[id].furniture!.piece;
    if (['bed', 'bed_head', 'table', 'chair', 'bench', 'floor_lamp', 'rug', 'wardrobe'].includes(piece)) expect(state.get(x, y - 1, z)).not.toBe(B.air);
    if (['table', 'chair', 'floor_lamp', 'wardrobe', 'shelf'].includes(piece)) expect(DIRS.some(([dx, dz]) => ![B.air].includes(state.get(x + dx, y, z + dz)))).toBe(true);
  }
  // A walk from just inside the door reaches a spot beside every piece on the floor.
  const inside = DIRS.map(([dx, dz]): Vec3 => [doors[0][0] + dx, floorY, doors[0][2] + dz]).filter((c) => {
    const [mx, mz] = [(o.min[0] + o.max[0]) / 2, (o.min[2] + o.max[2]) / 2];
    return Math.hypot(c[0] - mx, c[2] - mz) < Math.hypot(doors[0][0] - mx, doors[0][2] - mz) && !bumpBoxes(state.get(...c)).length;
  });
  const seen = new Set(inside.map(String));
  for (let i = 0; i < inside.length && i < 500; i++) {
    for (const [dx, dz] of DIRS) {
      const n: Vec3 = [inside[i][0] + dx, floorY, inside[i][2] + dz];
      const id = state.get(...n);
      if (seen.has(String(n)) || (id !== B.air && BLOCKS[id].shape?.family !== 'ladder' && bumpBoxes(id).length) || !(o.min[0] < n[0] && n[0] < o.max[0] && o.min[2] < n[2] && n[2] < o.max[2])) continue;
      if (BLOCKS[id].shape?.family === 'door') continue;
      seen.add(String(n));
      inside.push(n);
    }
  }
  for (const [x, y, z, id] of made) {
    if (y !== floorY || !bumpBoxes(id).length) continue;
    const half = partnerOf(state.get, id, [x, y, z]);
    const beside = [[x, z], ...(half ? [[half[0], half[2]]] : [])].some(([cx, cz]) => DIRS.some(([dx, dz]) => seen.has(String([cx + dx, floorY, cz + dz]))));
    expect(beside, `${BLOCKS[id].key} walled off`).toBe(true);
  }
}

describe('Pip and furniture', () => {
  describe.each(['house', 'cabin', 'tower'])('in every %s', (structure) => {
    it.each([1, 2, 3, 4, 5])('size %i, whichever way it was built', (size) => {
      for (const yaw of [0, -Math.PI / 2, Math.PI, Math.PI / 2]) {
        const { state, call, house } = village(structure, size, yaw);
        const done = call('add_furniture', { where: house().id, piece: 'furniture', colour: 'usual' });
        expect(done, done.message).toMatchObject({ ok: true });
        const got = names(pieces(state, house()));
        for (const wanted of ['bed', 'bed_head', 'table', 'chair']) expect(got, `${done.message} at yaw ${yaw}`).toContain(wanted);
        wellPlaced(state, house());
      }
    });
  });

  it.each(['bed', 'table', 'chair', 'bench', 'wardrobe', 'shelf', 'rug', 'curtains', 'picture', 'clock', 'floor_lamp'])('can put in a %s on its own', (piece) => {
    const { state, call, house } = village('house', 3);
    const done = call('add_furniture', { where: house().id, piece, colour: 'usual' });
    expect(done, done.message).toMatchObject({ ok: true });
    expect(names(pieces(state, house())).filter((p) => p !== 'bed_head' && p !== 'wardrobe_top').every((p) => p === piece)).toBe(true);
    wellPlaced(state, house());
  });

  it('puts in what was named, in the colour said, and says so', () => {
    const { state, call, house } = village('house', 3);
    const done = call('add_furniture', { where: house().id, piece: 'bed', colour: 'usual' }, undefined, 'put a green bed, two chairs and a table in here');
    expect(done.message).toBe('I put a green bed, a table and 2 chairs in the house');
    expect(names(pieces(state, house()))).toEqual(['bed', 'bed_head', 'chair', 'chair', 'table']);
    expect(pieces(state, house()).map((c) => c[3])).toContain(B.bed_green);
  });

  it('hangs curtains at several windows', () => {
    const { state, call, house } = village('house', 3);
    expect(call('add_furniture', { where: house().id, piece: 'curtains', colour: 'blue' }, undefined, 'add blue curtains to the house').ok).toBe(true);
    expect(names(pieces(state, house()))).toEqual(['curtains', 'curtains', 'curtains', 'curtains']);
  });

  it('reads the pieces out of a sentence, and leaves lamp posts and flower beds alone', () => {
    expect(namedPieces('put two chairs and a red rug in the house')).toEqual([{ piece: 'chair', count: 2 }, { piece: 'rug', cloth: 'red' }]);
    expect(namedPieces('add a lamp post by the flower bed')).toEqual([]);
  });

  it('keeps filling up without ever blocking the way, then says there is no room', () => {
    const { state, call, house } = village('house', 1);
    let last = call('add_furniture', { where: house().id, piece: 'table', colour: 'usual' });
    for (let i = 0; i < 12 && last.ok; i++) last = call('add_furniture', { where: house().id, piece: 'table', colour: 'usual' });
    expect(last).toMatchObject({ ok: false, message: expect.stringContaining("couldn't find a spot") });
    wellPlaced(state, house());
  });

  it('does not build round the player, on a tree, or in the open', () => {
    const { state, house } = village('house', 3);
    const inside: Vec3 = [house().center[0] + 0.5, house().baseY + 1, house().center[1] + 0.5];
    const plan = planFurniture(state, house(), 'usual', inside);
    expect(typeof plan).not.toBe('string');
    if (typeof plan !== 'string') for (const [x, y, z, id] of plan.edits) if (bumpBoxes(id).length && y === inside[1]) expect(Math.hypot(x + 0.5 - inside[0], z + 0.5 - inside[2])).toBeGreaterThan(0.5);
    const pen = village('fence_pen', 3);
    expect(pen.call('add_furniture', { where: pen.house().id, piece: 'bed', colour: 'usual' })).toMatchObject({ ok: false, message: expect.stringContaining('no room inside') });
  });

  it('counts as part of the house for undo, moving, copying and removing', () => {
    const { state, call, house } = village('cabin', 3);
    call('add_furniture', { where: house().id, piece: 'furniture', colour: 'usual' }, undefined, 'add a bed, a wardrobe and a picture');
    const first = names(pieces(state, house()));
    expect(first).toEqual(['bed', 'bed_head', 'picture', 'wardrobe', 'wardrobe_top']);
    const count = () => state.world.serializeEdits().filter((e) => BLOCKS[e[3]]?.furniture).length;
    call('undo_last', {});
    expect(count()).toBe(0);
    call('redo_last', {});
    expect(count()).toBe(5);
    expect(call('move_object', { target: house().id, to: 'place:right' }).ok).toBe(true);
    expect(count()).toBe(5);
    expect(names(pieces(state, house()))).toEqual(first);
    wellPlaced(state, house());
    expect(call('copy_object', { target: house().id, to: 'place:left' }).ok).toBe(true);
    expect(count()).toBe(10);
    call('undo_last', {});
    expect(count()).toBe(5);
    expect(call('remove_object', { target: house().id }).ok).toBe(true);
    expect(count()).toBe(0);
  });

  it('keeps the furniture when the house is made bigger or another colour', () => {
    const { state, call, house } = village('house', 2);
    call('add_furniture', { where: house().id, piece: 'furniture', colour: 'usual' }, undefined, 'a bed and a table');
    for (const [action, params] of [['resize_object', { change: 'bigger' }], ['recolor_object', { material: 'brick' }]] as const) {
      expect(call(action, { target: house().id, ...params }).ok).toBe(true);
      expect(names(pieces(state, house()))).toEqual(['bed', 'bed_head', 'table']);
      wellPlaced(state, house());
    }
  });

  it('pays from the bag in survival, and hands it all back', () => {
    const { state, call, house } = village('house', 3);
    const bag = newSlots(36);
    addItem(bag, { item: 'bed_yellow', count: 1 });
    addItem(bag, { item: 'chair', count: 3 });
    const have = () => { const c = countItems(bag); return [c.bed_yellow ?? 0, c.chair ?? 0]; };
    expect(call('add_furniture', { where: house().id, piece: 'table', colour: 'usual' }, bag)).toMatchObject({ ok: false, message: expect.stringContaining('1 more table') });
    expect(pieces(state, house())).toEqual([]);
    expect(call('add_furniture', { where: house().id, piece: 'furniture', colour: 'usual' }, bag)).toMatchObject({ ok: true });
    expect(names(pieces(state, house()))).toEqual(['bed', 'bed_head', 'chair']);
    expect(have()).toEqual([0, 2]);
    expect(call('undo_last', {}, bag).ok).toBe(true);
    expect(have()).toEqual([1, 3]);
    call('redo_last', {}, bag);
    expect(have()).toEqual([0, 2]);
    expect(call('move_object', { target: house().id, to: 'place:right' }, bag).ok).toBe(true);
    expect(have()).toEqual([0, 2]);
    expect(call('copy_object', { target: house().id, to: 'place:left' }, bag).ok).toBe(false);
    expect(have()).toEqual([0, 2]);
    expect(call('remove_object', { target: house().id }, bag).ok).toBe(true);
    expect(have()).toEqual([1, 3]);
    expect(call('add_furniture', { where: null, piece: 'furniture', colour: 'usual' }, bag)).toMatchObject({ ok: false });
  });

  it('is broken and mended by raids as whole pieces', () => {
    const { state, call, house } = village('house', 3);
    call('add_furniture', { where: house().id, piece: 'furniture', colour: 'usual' }, undefined, 'a bed and a wardrobe');
    const made = pieces(state, house());
    const half = made.find((c) => BLOCKS[c[3]].furniture!.piece === 'bed_head')!;
    const top = made.find((c) => c[3] === B.wardrobe_top)!;
    for (const cell of [half, top]) {
      const at: Vec3 = [cell[0], cell[1], cell[2]];
      const other = partnerOf(state.get, cell[3], at)!;
      breakBlock(state, at);
      breakBlock(state, other);
      // Something in the way of one half keeps both out.
      state.set(...at, B.planks);
      expect(mend(state).fixed).toBe(0);
      state.set(...at, B.air);
      expect(mend(state)).toEqual({ fixed: 2, left: 0 });
      expect([state.get(...at), state.get(...other)]).toEqual([cell[3], made.find((c) => c[0] === other[0] && c[1] === other[1] && c[2] === other[2])![3]]);
    }
  });

  it('lets raiders take both halves with one blow', () => {
    const { state, game, ana, place } = arena(['Ana'], { peaceful: false });
    ana.yaw = 0;
    place(0, 41, -3, B.bed_red);
    ana.pos = [8.5, 41, 8.5];
    expect(breakable(game, [0, 41, -3])).toBe(true);
    ana.pos = [0.5, 41.6, -3.5];
    // Somebody on the other half holds it.
    expect(breakable(game, [0, 41, -3])).toBe(false);
    expect(repair(game)).toEqual({ fixed: 0, left: 0 });
    expect(state.get(0, 41, -4)).toBe(165);
  });

  it('is asked for in ordinary words, and told apart from building', async () => {
    const agent = createAgent({ actions: CATALOGUE, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;
    const { state, look } = village('house', 3);
    const chose = async (text: string) => {
      const context = buildContext(state, look, 'Ana');
      const input: TurnInput = { text, speaker: 'Ana', sessionId: text, history: [], context };
      return (await agent.decide!(input)).calls[0];
    };
    for (const text of ['put a bed in the house', 'add furniture', 'put a bed and a table in here', 'put a chair in the house', 'add a rug to the house', 'furnish the house', 'add some curtains to the house', 'put a bed in my house', 'make me a bed', 'put a lamp in the house', 'decorate the house']) {
      expect((await chose(text))?.action, text).toBe('add_furniture');
    }
    for (const [text, action] of [['build me a house here', 'build_structure'], ['add a door to the house', 'add_door'], ['add a lamp post by the house', 'add_feature'], ['make a flower garden', 'build_structure'], ['build a flower bed here', 'build_structure'], ['move the house over there', 'move_object'], ['craft me a bed', 'craft_item']]) {
      expect((await chose(text))?.action, text).toBe(action);
    }
  });

  it('crafts for the bag when asked to "make me" one in survival', () => {
    const { state, game, ana } = arena(['Ana'], { mode: 'survival' });
    state.set(2, 41, 1, B.workbench);
    const bag = bagOf(game, ana);
    addItem(bag, { item: 'planks', count: 2 });
    addItem(bag, { item: 'stick', count: 2 });
    const view: PlayerView = { pos: ana.pos, yaw: 0, pitch: 0, hit: null };
    const ctx = pipTurn(game, ana, buildContext(state, view, 'Ana'), 'make me a chair');
    const { results } = executeCalls(state, [{ action: 'add_furniture', params: { piece: 'chair', colour: 'usual', where: null } }], ctx, 'Ana', bag);
    expect(results).toMatchObject([{ action: 'craft_item', ok: true }]);
    expect(countItems(bag).chair).toBe(1);
  });

  it('picks the building that was named when none is pointed at', () => {
    const { state, call, house } = village('house', 3);
    const home = house().id;
    expect(call('build_structure', { structure: 'cabin', material: 'auto', size: 3, at: 'place:left' }).ok).toBe(true);
    const done = call('add_furniture', { where: null, piece: 'bed', colour: 'usual' }, undefined, 'put a bed in the house');
    expect(done).toMatchObject({ ok: true, objectId: home });
    expect(pieces(state, state.objects.get(home)!).length).toBe(2);
  });

  it('works with the keyword stand-in too', async () => {
    const { StubAgent } = await import('../src/agent/stub-agent');
    const { state, look, house } = village('house', 3);
    const context = buildContext(state, look, 'Ana');
    const result = await new StubAgent({ name: 'Pip', description: '', scope: '' }).handle({ text: 'put a bed in the house', speaker: 'Ana', sessionId: 's', history: [], context });
    expect(result.calls).toEqual([{ action: 'add_furniture', params: { piece: 'bed', where: house().id } }]);
  });
});
