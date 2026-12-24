import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  B, TEST_CREATURE, defaultSettings, featureSettings, freshVitals, parseClientMessage, patchSettings, rayToEntity, registerEntityKind, registerMod,
  type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { ACTIVE_RANGE, Game, MAX_ENTITIES, type GamePlayer } from '../src/game';
import { registerBehaviour, registerClientMessage, registerSystem, type System } from '../src/hooks';
import { GameState } from '../src/state';

registerEntityKind({ kind: 't_post', name: 'Post', width: 0.8, height: 1, hp: 5, speed: 0, faction: 'friendly', saved: true, rooted: true });
registerEntityKind({ kind: 't_walker', name: 'Walker', width: 0.6, height: 0.9, hp: 5, speed: 3, faction: 'hostile' });
registerBehaviour('t_walker', (e, game) => { if (e.memory.goal) game.moveToward(e, e.memory.goal); });
registerMod({ id: 't_mod', name: 'Test', description: '' });
const probe: System = { id: 't_probe' };
registerSystem(probe);
registerClientMessage('t:boom', () => { throw new Error('boom'); });

/** A flat stone floor at height 40, well above the landscape. */
function arena(state = new GameState(1337)) {
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) state.set(x, 40, z, B.stone);
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 41, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, [0.5, 41, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  return { state, game, player, sent, run };
}

describe('entities move through blocks', () => {
  it('falls onto the floor and stays there', () => {
    const { game, run } = arena();
    const e = game.spawn('t_walker', [5.5, 45, 5.5])!;
    run(2);
    expect(e.pos[1]).toBeCloseTo(41, 1);
    expect(e.onGround).toBe(true);
  });

  it('steps up one block, but is stopped by two', () => {
    for (const [height, passes] of [[1, true], [2, false]] as const) {
      const { state, game, run } = arena();
      for (let z = -12; z <= 12; z++) for (let y = 0; y < height; y++) state.set(4, 41 + y, z, B.stone);
      const e = game.spawn('t_walker', [1.5, 41, 3.5])!;
      e.memory.goal = [8.5, 41, 3.5];
      run(4);
      expect(e.pos[0] > 5).toBe(passes);
      expect(state.get(Math.floor(e.pos[0]), Math.floor(e.pos[1] + 0.01), Math.floor(e.pos[2]))).toBe(B.air);
    }
  });

  it('finds its way round a short wall', () => {
    const { state, game, run } = arena();
    for (let z = 2; z <= 4; z++) for (let y = 41; y < 44; y++) state.set(4, y, z, B.stone);
    const e = game.spawn('t_walker', [1.5, 41, 3.5])!;
    e.memory.goal = [8.5, 41, 3.5];
    run(15);
    expect(e.pos[0]).toBeGreaterThan(7);
  });

  it('stands still when no player is near, and floats in water', () => {
    const { state, game, player, run } = arena();
    const e = game.spawn('t_walker', [5.5, 45, 5.5])!;
    player.pos = [ACTIVE_RANGE + 20, 41, 0];
    run(1);
    expect(e.pos[1]).toBe(45);
    player.pos = [0.5, 41, 0.5];
    for (let x = 4; x <= 6; x++) for (let z = 4; z <= 6; z++) for (let y = 41; y < 44; y++) state.set(x, y, z, B.water);
    run(4);
    expect(e.pos[1]).toBeGreaterThan(42);
  });

  it('has a limit on how many there are', () => {
    const { game } = arena();
    for (let i = 0; i < MAX_ENTITIES; i++) expect(game.spawn('t_walker', [5, 45, 5])).toBeDefined();
    expect(game.spawn('t_walker', [5, 45, 5])).toBeUndefined();
    expect(arena().game.spawn('nothing', [5, 45, 5])).toBeUndefined();
  });
});

describe('finding things', () => {
  it('sees past air and glassless gaps but not through walls', () => {
    const { state, game } = arena();
    expect(game.canSee([1.5, 42, 1.5], [8.5, 42, 1.5])).toBe(true);
    state.set(5, 42, 1, B.stone);
    expect(game.canSee([1.5, 42, 1.5], [8.5, 42, 1.5])).toBe(false);
  });

  it('finds the nearest by faction, player and structure', () => {
    const { state, game, player } = arena();
    const far = game.spawn('t_walker', [9, 41, 0])!;
    const near = game.spawn('t_walker', [3, 41, 0])!;
    game.spawn('t_post', [1, 41, 0]);
    expect(game.nearestEntity([0, 41, 0], 'hostile')).toBe(near);
    expect(game.nearestEntity([0, 41, 0], 'hostile', 50, (e) => e !== near)).toBe(far);
    expect(game.nearestEntity([0, 41, 0], 'hostile', 2)).toBeUndefined();
    expect(game.nearestPlayer([3, 41, 0])).toBe(player);
    const tx = { by: 'Ana', changes: [], added: [], removed: [] };
    const hut = state.stamp([[6, 41, 6, B.brick]], { kind: 'house', name: 'hut', by: 'Ana', baseY: 40, center: [6, 6], natural: false }, tx);
    expect(game.nearestStructure([0, 41, 0])).toBe(hut);
    expect(game.nearestStructure([0, 41, 0], 3)).toBeUndefined();
  });
});

describe('health', () => {
  it('is lost, shoves the player, and gives a moment of safety', () => {
    const { game, player, sent, run } = arena();
    expect(game.damagePlayer(player, 3, 'test', [2.5, 41, 0.5])).toBe(true);
    expect(player.vitals.hp).toBe(17);
    expect(sent.find((m) => m.type === 'player_damage')).toMatchObject({ id: 'p1', amount: 3, push: [-7, 4, 0] });
    expect(game.damagePlayer(player, 3, 'test')).toBe(false);
    run(1);
    expect(game.damagePlayer(player, 3, 'test')).toBe(true);
    run(20);
    expect(player.vitals.hp).toBeGreaterThan(17); // heals slowly in creative
  });

  it('ends in death, then a respawn at the start with full health', () => {
    const { game, player, sent, run } = arena();
    const died = vi.fn();
    probe.playerDied = (_g, p, cause) => died(p.name, cause);
    player.pos = [5, 41, 5];
    game.damagePlayer(player, 99, 'a fall');
    probe.playerDied = undefined;
    expect(player.vitals).toMatchObject({ hp: 0, dead: true });
    expect(died).toHaveBeenCalledWith('Ana', 'a fall');
    run(10);
    expect(player.vitals.dead).toBe(true);
    expect(game.edit(player, [5, 42, 5, B.brick])).toBe(false);
    expect(game.nearestPlayer([5, 41, 5])).toBeUndefined();
    game.respawn(player);
    expect(player.vitals).toMatchObject({ hp: 20, dead: false });
    expect(sent.find((m) => m.type === 'teleport')).toMatchObject({ pos: [0.5, 41, 0.5] });
    expect(game.damagePlayer(player, 1, 'test')).toBe(false);
  });

  it('lets a system change or stop damage', () => {
    const { game, player } = arena();
    probe.playerHurt = (_g, _p, amount) => amount / 2;
    game.damagePlayer(player, 4, 'test');
    probe.playerHurt = undefined;
    expect(player.vitals.hp).toBe(18);
  });
});

describe('fighting', () => {
  it('needs to be in reach, takes time between hits, pushes, and kills', () => {
    const { game, player, sent, run } = arena();
    const far = game.spawn('t_walker', [11.5, 41, 0.5])!;
    game.attack(player, far.id);
    expect(far.hp).toBe(5);
    const e = game.spawn('t_walker', [2.5, 41, 0.5])!;
    run(0.2);
    const x = e.pos[0];
    game.attack(player, e.id);
    game.attack(player, e.id);
    expect(e.hp).toBe(3);
    run(0.5);
    expect(e.pos[0]).toBeGreaterThan(x + 0.4);
    for (let i = 0; i < 2; i++) { game.attack(player, e.id); run(0.5); }
    expect(game.entity(e.id)).toBeUndefined();
    expect(sent).toContainEqual({ type: 'entity_remove', ids: [e.id], died: true });
  });

  it('works end to end with the test creature', () => {
    const { game, player, run } = arena();
    game.message(player, 'test-creature:spawn', null);
    expect(game.entities.map((e) => e.kind)).toEqual([TEST_CREATURE]);
    run(5);
    expect(game.entities[0].state.angry).toBe(true);
    expect(player.vitals.hp).toBeLessThan(20);
    game.changeSettings({ features: { 'test-creature': { damage: 20 } } });
    run(3);
    expect(player.vitals.dead).toBe(true);
    game.message(player, 'test-creature:clear', null);
    expect(game.entities).toEqual([]);
  });
});

describe('what clients are told', () => {
  it('is only what changed', () => {
    const { game, sent, run } = arena();
    const e = game.spawn('t_walker', [5.5, 41, 5.5])!;
    run(1);
    sent.length = 0;
    run(1);
    expect(sent.filter((m) => m.type === 'entity_update')).toEqual([]);
    e.state.angry = true;
    run(0.1);
    expect(sent).toContainEqual({ type: 'entity_update', changes: [{ id: e.id, state: { angry: true } }] });
  });

  it('includes events for those who join in the middle', () => {
    const { game, player, run } = arena();
    game.startEvent('raid', { seconds: 180 });
    run(2);
    expect(game.welcome(player).events[0]).toMatchObject({ name: 'raid', payload: { seconds: 180 } });
    expect(game.eventAge('raid')).toBeCloseTo(2, 1);
    game.stopEvent('raid');
    expect(game.welcome(player).events).toEqual([]);
  });
});

describe('settings', () => {
  it('start as today\'s game and only accept what was declared', () => {
    expect(defaultSettings()).toEqual({ mode: 'creative', peaceful: true, mods: {}, features: {} });
    const next = patchSettings(defaultSettings(), {
      mode: 'survival', mods: { t_mod: true, other: true, __proto__: { x: true } }, extra: 1,
      features: { 'test-creature': { damage: 999, chase: 'yes', nope: 1 }, unknown: { a: 1 } },
    });
    expect(next).toEqual({ mode: 'survival', peaceful: false, mods: { t_mod: true }, features: { 'test-creature': { damage: 20 } } });
    expect(featureSettings(next, 'test-creature')).toEqual({ damage: 20, chase: true });
    for (const junk of [null, 5, 'x', [], { mode: 'x', mods: 3, features: [] }]) expect(patchSettings(next, junk)).toEqual(next);
    expect(patchSettings(next, { peaceful: true }).peaceful).toBe(true);
  });
});

describe('saving', () => {
  it('keeps settings, feature data and saved kinds, and opens older worlds', () => {
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-entities-'));
    const { state, game } = arena();
    game.changeSettings({ mode: 'survival', mods: { t_mod: true } });
    game.data('t', () => ({ count: 0 })).count = 7;
    const post = game.spawn('t_post', [3.5, 41, 3.5], { yaw: 1, state: { stage: 2 } })!;
    game.damageEntity(post, 2);
    game.spawn('t_walker', [5.5, 41, 5.5]);
    expect(state.dirty).toBe(true);
    state.save(dir);

    const again = arena(GameState.load(dir, 1)).game;
    expect(again.settings).toMatchObject({ mode: 'survival', peaceful: false, mods: { t_mod: true } });
    expect(again.data('t', () => ({ count: 0 })).count).toBe(7);
    expect(again.entities.map(({ kind, pos, yaw, hp, state: s }) => ({ kind, pos, yaw, hp, s }))).toEqual([{ kind: 't_post', pos: [3.5, 41, 3.5], yaw: 1, hp: 3, s: { stage: 2 } }]);
    rmSync(dir, { recursive: true, force: true });
    expect(arena(new GameState(5)).game.settings).toEqual(defaultSettings()); // no saved game part, as in older worlds
  });
});

describe('features', () => {
  it('can refuse and watch edits, and cannot stop the world by failing', () => {
    const { game, player, run } = arena();
    const seen: unknown[] = [];
    probe.allowEdit = (_g, _p, [x]) => x !== 3;
    probe.edited = (_g, _p, edit, previous) => { seen.push([edit, previous]); };
    probe.tick = () => { throw new Error('broken'); };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(game.edit(player, [3, 41, 3, B.brick])).toBe(false);
    expect(game.edit(player, [2, 41, 3, B.brick])).toBe(true);
    expect(seen).toEqual([[[2, 41, 3, B.brick], B.air]]);
    run(1);
    game.message(player, 't:boom', {});
    game.message(player, 'nobody', {});
    expect(quiet).toHaveBeenCalledTimes(2); // once each, not every tick
    quiet.mockRestore();
    probe.allowEdit = probe.edited = probe.tick = undefined;
    const e = game.spawn('t_walker', [5.5, 45, 5.5])!;
    run(1);
    expect(e.onGround).toBe(true);
  });
});

describe('aiming and messages', () => {
  it('hits the box and nothing else', () => {
    const e = { kind: 't_walker', pos: [5, 0, 0] as Vec3 };
    expect(rayToEntity(e, [0, 0.5, 0], [1, 0, 0])).toBeCloseTo(4.7);
    expect(rayToEntity(e, [0, 1.5, 0], [1, 0, 0])).toBeNull();
    expect(rayToEntity(e, [0, 0.5, 0], [-1, 0, 0])).toBeNull();
  });

  it('are checked', () => {
    const ok = (m: unknown) => parseClientMessage(JSON.stringify(m));
    expect(ok({ type: 'attack', id: 'e12' })).toEqual({ type: 'attack', id: 'e12' });
    expect(ok({ type: 'attack', id: '__proto__' })).toBeNull();
    expect(ok({ type: 'interact', block: [1, 2, 3] })).toEqual({ type: 'interact', block: [1, 2, 3] });
    expect(ok({ type: 'interact', block: [1, 2] })).toBeNull();
    expect(ok({ type: 'feature', name: 'raid:start', data: { a: 1 } })).toEqual({ type: 'feature', name: 'raid:start', data: { a: 1 } });
    expect(ok({ type: 'feature', name: 'Bad Name' })).toBeNull();
    expect(ok({ type: 'settings', patch: 4 })).toBeNull();
  });
});
