import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAgent } from '@speech-craft/effects';
import {
  B, BAG_SLOTS, GLUMCAP, MOSSLING, PIP_HEALTH, PIP_SLOTS, SPORE, catalogueFor, freshVitals, itemDef,
  type ActionCall, type Agent, type ServerMessage, type Stack, type TurnInput, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { buildContext } from '../src/context';
import { drops } from '../src/dropped-items';
import { executeCalls } from '../src/executor';
import { chooseTarget, dice, spawnCreature } from '../src/features/creatures';
import { pipTurn, strength } from '../src/features/pip';
import { asleep, gearIds, pipOf } from '../src/features/pip-gear';
import { catchable, hurtPip, pipHp, pipSpot } from '../src/features/pip-hearts';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, recordOf } from '../src/inventory';
import { launch } from '../src/projectiles';
import { startServer } from '../src/server';
import { GameState } from '../src/state';
import { Worlds } from '../src/worlds';
import { Client } from './client-kit';
import { gearWords } from '../src/pip-words';

const F = 40;
const UP = F + 1;
beforeEach(() => { dice.roll = () => 0.25; });

function arena({ mode = 'survival', hurt = true, state = new GameState(1337) }: { mode?: 'survival' | 'creative'; hurt?: boolean; state?: GameState } = {}) {
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = F; y < F + 8; y++) state.set(x, y, z, y === F ? B.stone : B.air);
  state.drainEdits();
  state.setTime(0.5);
  const sent: { to?: string; msg: ServerMessage }[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, UP, -100], { players: () => players, send: (p, msg) => sent.push({ to: p.id, msg }), broadcast: (msg) => sent.push({ msg }), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { pip_hurt: { on: hurt } } });
  const join = (name: string, pos: Vec3 = [0.5, UP, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const bag = (who = player) => bagOf(game, who);
  const give = (...stacks: Stack[]) => { bag().fill(null); stacks.forEach((s, i) => { bag()[i] = { ...s }; }); };
  const one = (item: string, used?: number): Stack => ({ item, count: 1, ...(used ? { used } : {}) });
  const tell = (name: string, data?: unknown, who = player) => game.message(who, `pip:${name}`, data);
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const call = (z: number, kind = MOSSLING, x = 0.5) => spawnCreature(game, kind, [x, UP, z])!;
  const say = (text: string, params: ActionCall['params'] = {}, who = player) => {
    const ctx = pipTurn(game, who, buildContext(state, { pos: who.pos, yaw: 0, pitch: 0, hit: null }, who.name), text);
    return executeCalls(state, [{ action: 'pip_gear', params }], ctx, who.name, game.settings.mode === 'survival' ? bag(who) : undefined).results[0];
  };
  /** Every item there is, wherever it is. */
  const total = () => {
    const all: Record<string, number> = {};
    const add = (item: string, count: number) => { all[item] = (all[item] ?? 0) + count; };
    const records = Object.values(game.data<{ players: Record<string, ReturnType<typeof recordOf>> }>('survival', () => ({ players: {} })).players);
    for (const r of records) for (const s of [...r.bag, ...(r.worn ?? []), ...(r.pip?.slots ?? [])]) if (s) add(s.item, s.count);
    for (const e of drops(game)) add(String(e.state.item), Number(e.state.count));
    return all;
  };
  const told = (name: string, to?: string) => sent.flatMap(({ to: who, msg }) => (msg.type === 'feature' && msg.name === name && (!to || who === to) ? [msg.data as any] : []));
  return { state, game, player, join, sent, bag, give, one, tell, run, call, say, total, told };
}

const KIT = ['iron_sword', 'stone_pickaxe', 'iron_helmet', 'iron_chest', 'iron_legs', 'iron_boots'];

describe("Pip's things", () => {
  it('are given and taken by hand, one place at a time, and only what fits', () => {
    const a = arena();
    a.give(...KIT.map((id) => a.one(id)), a.one('diamond_sword', 3), { item: 'apple', count: 2 });
    const before = a.total();
    for (let from = 0; from < 9; from++) a.tell('give', { from });
    expect(gearIds(a.game, a.player)).toEqual(['diamond_sword', ...KIT.slice(1)]);
    expect(a.total()).toEqual(before);
    // The first sword came back to where the second one was, and food fits nowhere.
    expect(a.bag()[6]).toEqual({ item: 'iron_sword', count: 1 });
    a.tell('take', { slot: 0, to: 20 });
    expect(a.bag()[20]).toEqual({ item: 'diamond_sword', count: 1, used: 3 });
    a.tell('take', { slot: 1, to: 6 });
    expect(a.bag()[6]!.item).toBe('iron_sword');
    for (const bad of [undefined, null, {}, { from: 99 }, { from: -1 }, { from: '0' }, { from: 0, slot: 9 }, { slot: 'x' }, { slot: 0 }]) { a.tell('give', bad); a.tell('take', bad === undefined ? null : bad); }
    a.tell('dress', { slot: 0, item: 'diamond_sword' });
    expect(a.total()).toEqual(before);
  });

  it('go to the ground in front of the player when the bag is full', () => {
    const a = arena();
    a.give(a.one('iron_sword'));
    a.tell('give', { from: 0 });
    for (let i = 0; i < BAG_SLOTS; i++) a.bag()[i] = { item: 'stick', count: 64 };
    const before = a.total();
    expect(a.say('give me my sword back').ok).toBe(true);
    expect(a.total()).toEqual(before);
    expect(drops(a.game)).toHaveLength(1);
    expect(drops(a.game)[0].pos[2]).toBeLessThan(a.player.pos[2]);
    expect(drops(a.game)[0].state.owner).toBe('ana');
  });

  it('are kept through dying, leaving, a change of mode and of name, and a restart, with none made or lost', () => {
    const a = arena();
    a.give(...KIT.map((id) => a.one(id)));
    for (let from = 0; from < KIT.length; from++) a.tell('give', { from });
    const before = a.total();
    a.game.damagePlayer(a.player, 100, 'drowning');
    a.tell('take', { slot: 0 });
    expect(gearIds(a.game, a.player)).toEqual(KIT);
    a.game.respawn(a.player);
    a.game.changeSettings({ mode: 'creative' });
    // In creative it only dresses up: nothing moves, and nothing is made.
    expect(gearIds(a.game, a.player)).toEqual(PIP_SLOTS.map(() => ''));
    a.tell('give', { from: 0 });
    a.tell('take', { slot: 0 });
    expect(a.say('put on the diamond armor').ok).toBe(true);
    expect(a.say('take this sword').ok).toBe(true);
    expect(gearIds(a.game, a.player)).toEqual(['iron_sword', '', 'diamond_helmet', 'diamond_chest', 'diamond_legs', 'diamond_boots']);
    a.tell('dress', { slot: 0, item: 'apple' });
    a.tell('dress', { slot: 1, item: 'iron_axe' });
    expect(a.total()).toEqual(before);
    a.game.changeSettings({ mode: 'survival' });
    expect(gearIds(a.game, a.player)).toEqual(KIT);
    a.game.left(a.player);
    a.player.name = 'Bo';
    expect(gearIds(a.game, a.player)).toEqual(PIP_SLOTS.map(() => ''));
    expect(a.total()).toEqual(before);
    a.player.name = 'ANA';
    expect(gearIds(a.game, a.player)).toEqual(KIT);
    const saved = JSON.parse(JSON.stringify(a.state.collectExtra()));
    const state = new GameState(1337);
    state.extra = saved;
    const b = arena({ state });
    expect(gearIds(b.game, b.player)).toEqual(KIT);
    expect(b.total()).toEqual(before);
  });

  it('are apart for two connections of one player', () => {
    const a = arena();
    const other = a.join('Ana 2', [3.5, UP, 0.5]);
    a.give(a.one('iron_sword'));
    addItem(a.bag(other), a.one('wooden_sword'));
    const before = a.total();
    a.tell('give', { from: 0 });
    a.tell('give', { from: 0 }, other);
    a.tell('take', { slot: 0 }, other);
    a.tell('take', { slot: 0 }, other);
    expect(gearIds(a.game, a.player)[0]).toBe('iron_sword');
    expect(a.say('give me my sword back', {}, other).ok).toBe(false);
    expect(a.total()).toEqual(before);
  });

  it('wear out as a player\'s do, the sword half as fast, and not at all with wear off', () => {
    const a = arena();
    a.give(a.one('iron_sword'), a.one('iron_helmet'));
    a.tell('give', { from: 0 });
    a.tell('give', { from: 1 });
    hurtPip(a.game, a.player, 1, 'a mossling');
    expect(pipOf(a.game, a.player).slots[2]!.used).toBe(1);
    a.game.changeSettings({ features: { tools: { wear: false } } });
    a.game.clock += 2;
    hurtPip(a.game, a.player, 1, 'a mossling');
    expect(pipOf(a.game, a.player).slots[2]!.used).toBe(1);
    a.game.changeSettings({ features: { tools: { wear: true } } });
    const e = a.call(-3.5);
    e.slow = 0;
    a.game.attack(a.player, e.id);
    a.sent.length = 0;
    a.run(5);
    const hits = a.told('pip:strike').length;
    expect(hits).toBeGreaterThan(1);
    expect(pipOf(a.game, a.player).slots[0]!.used).toBe(Math.floor(hits / 2));
  });

  it('give Pip its own sword\'s damage at half, never less than before', () => {
    const a = arena();
    const e = a.call(-4.5);
    a.give(a.one('iron_sword'), a.one('wooden_sword'));
    expect(strength(a.game, a.player, e)).toBe(7 / 4);
    a.tell('give', { from: 0 });
    expect(strength(a.game, a.player, e)).toBe(7 / 2);
    a.give(a.one('wooden_sword'));
    a.tell('give', { from: 0 });
    a.give(a.one('diamond_sword'));
    expect(strength(a.game, a.player, e)).toBe(5 / 2);
    a.give(a.one('lanternstone_sword'));
    a.tell('give', { from: 0 });
    a.state.setTime(0);
    expect(strength(a.game, a.player, e)).toBe(9 / 2);
  });
});

describe('item totals', () => {
  it('stay the same when the player dies and drops the bag', () => {
    const a = arena();
    a.game.changeSettings({ features: { survival: { keepBag: false } } });
    a.give(a.one('iron_sword'), a.one('iron_boots'), { item: 'apple', count: 5 });
    a.tell('give', { from: 0 });
    a.tell('give', { from: 1 });
    const before = a.total();
    a.game.damagePlayer(a.player, 100, 'drowning');
    expect(a.total()).toEqual(before);
    expect(gearIds(a.game, a.player)).toEqual(['iron_sword', '', '', '', '', 'iron_boots']);
    a.game.respawn(a.player);
    a.run(1);
    expect(a.total()).toEqual(before);
  });

  it('stay the same through deleting a world and bringing it back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-pip-'));
    try {
      const worlds = new Worlds(dir, 1337);
      const { id } = worlds.create('Pip', undefined, 'survival');
      const a = arena({ state: worlds.open(id) });
      a.give(...KIT.map((item) => a.one(item)));
      for (let from = 0; from < KIT.length; from++) a.tell('give', { from });
      const before = a.total();
      worlds.save(id, a.state);
      worlds.remove(id);
      worlds.restore(id);
      const b = arena({ state: worlds.open(id) });
      expect(gearIds(b.game, b.player)).toEqual(KIT);
      expect(b.total()).toEqual(before);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('stay the same with two connections of one player, over a real server', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-pip-'));
    const state = new GameState(1337);
    const bag = [{ item: 'iron_sword', count: 1 }, ...Array(BAG_SLOTS - 1).fill(null)];
    state.extra = { settings: { mode: 'survival', peaceful: true, mods: {}, features: {} }, data: { survival: { players: { '@ana': { bag } } } } };
    state.save(dir);
    const server = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' } });
    try {
      const give = { type: 'feature', name: 'pip:give', data: { from: 0 } } as const;
      const first = await Client.join(server.port, 'Ana', undefined, 'tab-number-one');
      const second = await Client.join(server.port, 'Ana', undefined, 'tab-number-two');
      expect(second.welcome.name).toBe('Ana 2');
      second.client.send(give);
      first.client.send(give);
      await first.client.next('feature', (m) => m.name === 'pip:wears' && (m.data as any).gear[0] === 'iron_sword');
      // The same tab again takes the old connection's place, and finds the same Pip.
      const again = await Client.join(server.port, 'Ana', undefined, 'tab-number-one');
      const own = await again.client.told('pip:own');
      expect(own.slots.filter(Boolean)).toEqual([{ item: 'iron_sword', count: 1 }]);
      expect((await again.client.told('survival:bag')).slots.filter(Boolean)).toEqual([]);
      await again.client.close();
      await second.client.close();
    } finally {
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('asked for in words', () => {
  it('takes what is meant and gives it back', () => {
    const a = arena();
    a.give(a.one('wooden_sword'), a.one('iron_sword'), a.one('stone_axe'), a.one('iron_helmet'), a.one('cloth_helmet'), a.one('iron_boots'), { item: 'apple', count: 1 });
    const before = a.total();
    expect(a.say('Pip, take this sword')).toMatchObject({ ok: true, message: 'Thank you! I have the wooden sword now' });
    expect(a.say('put on the iron armor').message).toBe('Thank you! I have the iron helmet and iron boots now');
    expect(a.say('take my axe').ok).toBe(true);
    expect(gearIds(a.game, a.player)).toEqual(['wooden_sword', 'stone_axe', 'iron_helmet', '', '', 'iron_boots']);
    expect(a.say('put on the diamond armor')).toMatchObject({ ok: false, message: "You don't have any diamond armor in your bag" });
    expect(a.say('give me my sword back').message).toBe('Here you are: your wooden sword');
    expect(a.say('give me my things back').message).toBe('Here you are: your stone axe, iron helmet and iron boots');
    expect(a.say('give me my sword back')).toMatchObject({ ok: false });
    expect(a.total()).toEqual(before);
    a.game.damagePlayer(a.player, 100, 'drowning');
    expect(a.say('take this sword').ok).toBe(false);
  });

  it('is read without a model, and leaves other requests alone', () => {
    expect(gearWords('Pip, take this sword')).toEqual({ do: 'take', thing: 'sword', material: 'any' });
    expect(gearWords('give me my sword back')).toEqual({ do: 'back', thing: 'sword', material: 'any' });
    expect(gearWords('put on the iron armor')).toEqual({ do: 'take', thing: 'armor', material: 'iron' });
    expect(gearWords('take off your helmet')).toEqual({ do: 'back', thing: 'helmet', material: 'any' });
    expect(gearWords('have an apple')).toEqual({ do: 'eat', thing: 'this', material: 'any' });
    for (const other of ['give me glass', 'take me to the tower', 'craft me an iron sword', 'make me a pickaxe', 'take it back', 'put a door on the house', 'build a stone tower', 'bring my sheep', 'what can I use my pickaxe for', 'take this sword and attack']) expect(gearWords(other)).toBeNull();
  });

  it('is in the catalogue for the offline rules, without taking other requests', async () => {
    const agent = createAgent({ actions: catalogueFor({ mode: 'survival', peaceful: false, mods: {}, features: {} }), env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;
    const a = arena();
    const ask = async (text: string) => {
      const input: TurnInput = { text, speaker: 'Ana', sessionId: text, history: [], context: { summary: '', candidates: buildContext(a.state, { pos: a.player.pos, yaw: 0, pitch: 0, hit: null }, 'Ana').candidates } };
      return (await agent.decide!(input)).calls.map((c) => c.action);
    };
    for (const text of ['carry this sword', 'wear the iron armor', 'have something to eat']) expect(await ask(text), text).toEqual(['pip_gear']);
    expect(await ask('take me to the tower')).not.toContain('pip_gear');
    expect(await ask('craft me a sword')).toEqual(['craft_item']);
  });

  it('works over a real connection, and nothing can be undone past it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-pip-'));
    const server = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' } });
    try {
      const { client } = await Client.join(server.port, 'Ana');
      client.send({ type: 'agent_request', text: 'Pip, put on the iron armor', view: { pos: [0, 40, 0], yaw: 0, pitch: 0 } });
      const done = await client.next('agent_event', (m) => m.stage === 'result');
      // A new world is creative, so it dresses up.
      expect(done).toMatchObject({ reply: 'Look at me, with the iron helmet, iron breastplate, iron leg guards and iron boots.' });
      expect((await client.told('pip:wears')).gear[2]).toBe('iron_helmet');
      await client.close();
    } finally {
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('hearts', () => {
  it('are off unless switched on: creatures leave Pip alone', () => {
    const a = arena({ hurt: false });
    const e = a.call(-4.5);
    a.say('x');
    expect(catchable(a.game, a.player)).toBe(false);
    hurtPip(a.game, a.player, 6, 'a mossling');
    expect(pipHp(a.game, a.player)).toBe(PIP_HEALTH.max);
    expect(chooseTarget(a.game, e)?.pip).toBeUndefined();
    const c = arena({ mode: 'creative' });
    expect(catchable(c.game, c.player)).toBe(false);
  });

  it('let a creature go for Pip when Pip is closer or has hit it, within the leash', () => {
    const a = arena();
    const e = a.call(-4.5);
    // Pip hovers ahead of the player, so it is nearer than they are.
    expect(chooseTarget(a.game, e)?.pip).toBe(a.player);
    const behind = a.call(3.5);
    expect(chooseTarget(a.game, behind)?.player).toBe(a.player);
    a.game.despawn(behind);
    a.game.attack(a.player, e.id);
    e.pos = [0.5, UP, -2];
    a.run(3);
    expect(e.memory.mind.target.pip).toBe(a.player);
    const spot = pipSpot(a.game, a.player);
    expect(Math.hypot(spot[0] - a.player.pos[0], spot[2] - a.player.pos[2])).toBeLessThanOrEqual(8.001);
    a.player.vitals.hp = a.player.vitals.maxHp;
    a.run(5);
    expect(pipHp(a.game, a.player)).toBeLessThan(PIP_HEALTH.max);
    expect(a.player.vitals.hp).toBe(a.player.vitals.maxHp);
  });

  it('never from a creature told to leave players alone, or while told to stop or hidden', () => {
    const a = arena();
    const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -4.5], { leavesPlayers: true })!;
    expect(chooseTarget(a.game, e)).toBeUndefined();
    a.tell('options', { shown: false });
    expect(catchable(a.game, a.player)).toBe(false);
  });

  it('come back slowly by themselves and by food', () => {
    const a = arena();
    hurtPip(a.game, a.player, 6, '');
    expect(pipHp(a.game, a.player)).toBe(4);
    a.run(PIP_HEALTH.calm + PIP_HEALTH.heal + 0.5);
    expect(pipHp(a.game, a.player)).toBe(5);
    a.give({ item: 'apple', count: 2 });
    a.tell('feed');
    expect(pipHp(a.game, a.player)).toBe(5 + itemDef('apple')!.food!);
    expect(a.bag()[0]!.count).toBe(1);
    expect(a.say('have a snack').message).toBe('Yum, thank you for the apple');
    a.give({ item: 'apple', count: 1 });
    a.tell('feed');
    expect(a.bag()[0]!.count).toBe(1);
  });

  it('when gone, Pip sleeps: no fighting, left alone, nothing lost, and awake again in time or with food', () => {
    const a = arena();
    a.give(a.one('iron_sword'), { item: 'berries', count: 1 });
    a.tell('give', { from: 0 });
    const before = a.total();
    hurtPip(a.game, a.player, 100, '');
    expect(asleep(a.game, a.player)).toBe(true);
    expect(a.total()).toEqual(before);
    const e = a.call(-4.5);
    e.slow = 0;
    expect(chooseTarget(a.game, e)?.pip).toBeUndefined();
    a.game.attack(a.player, e.id);
    a.sent.length = 0;
    const ctx = pipTurn(a.game, a.player, buildContext(a.state, { pos: a.player.pos, yaw: 0, pitch: 0, hit: null }, 'Ana'), 'attack');
    expect(ctx.pip!.act('attack', { target: null }).message).toContain('sleepy');
    a.run(2);
    expect(a.told('pip:strike')).toEqual([]);
    a.game.despawn(e);
    a.run(PIP_HEALTH.sleep);
    expect(asleep(a.game, a.player)).toBe(false);
    expect(pipHp(a.game, a.player)).toBe(PIP_HEALTH.max);
    hurtPip(a.game, a.player, 100, '');
    a.tell('feed');
    expect(asleep(a.game, a.player)).toBe(false);
    expect(pipHp(a.game, a.player)).toBe(PIP_HEALTH.max);
  });

  it('are lost to spores too, and armor softens blows', () => {
    const a = arena();
    a.call(-12, GLUMCAP).slow = 0;
    const spot = pipSpot(a.game, a.player);
    launch(a.game, SPORE, [spot[0], spot[1] + 0.6, spot[2] - 2], [0, 0, 11], { damage: 3, by: { cause: 'a glumcap' }, hurtsPlayers: true });
    a.run(0.5);
    expect(pipHp(a.game, a.player)).toBeLessThan(PIP_HEALTH.max);
    const b = arena();
    b.give(...KIT.slice(2).map((id) => b.one(id)));
    for (let from = 0; from < 4; from++) b.tell('give', { from });
    hurtPip(b.game, b.player, 4, '');
    expect(pipHp(b.game, b.player)).toBe(8);
  });

  it('tell the player all, and others only how it looks', () => {
    const a = arena();
    const bob = a.join('Bob', [6.5, UP, 0.5]);
    a.give(a.one('iron_sword'));
    a.tell('give', { from: 0 });
    a.sent.length = 0;
    a.run(1);
    expect(a.told('pip:own', a.player.id)).toHaveLength(1);
    expect(a.told('pip:wears')).toContainEqual({ id: a.player.id, gear: ['iron_sword', '', '', '', '', ''], asleep: false });
    expect(a.told('pip:own', bob.id)).toEqual([]);
  });
});
