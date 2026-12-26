import { describe, expect, it, vi } from 'vitest';
import {
  B, CREATIVE_NIGHT, DAY_SECONDS, DUSTNIP, MOSSLING, creature, defaultSettings, featureSettings, freshVitals, patchSettings,
  type RaidOptions, type SettingValue,
} from '@speech-craft/shared';
import '../src/features';
import { chooseTarget, dice, placeTarget, setTarget, spawnCreature } from '../src/features/creatures';
import { startRaid } from '../src/features/raid';
import { Game, type GamePlayer } from '../src/game';
import { GameState } from '../src/state';

const F = 40;
const UP = F + 1;

/** A flat floor in the sky at midnight. Nothing wanders, and arrivals are behind a player who faces -z. */
function arena({ mode = 'survival' as 'survival' | 'creative', saved = undefined as unknown } = {}) {
  dice.roll = () => 0.25;
  const state = new GameState(1337);
  for (let x = -24; x <= 24; x++) for (let z = -24; z <= 40; z++) state.set(x, F, z, B.stone);
  state.drainEdits();
  state.setTime(0);
  // Past its first ten minutes, when they come half as often.
  state.extra = saved ?? { data: { creatures: { seconds: 0, played: 600 } } };
  vi.spyOn(state.world, 'placed').mockImplementation(() => false);
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, UP, -100], { players: () => players, send: () => {}, broadcast: () => {}, flushEdits: () => {} });
  if (!saved) game.changeSettings({ mode, peaceful: false });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, UP, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  const about = () => game.entities.filter((e) => creature(e.kind));
  const set = (feature: string, values: Record<string, SettingValue>) => game.changeSettings({ features: { [feature]: values } });
  return { state, game, player, run, about, set };
}

describe('creature settings', () => {
  it('start as the game was, and stay in bounds', () => {
    expect(featureSettings(defaultSettings(), 'creatures')).toEqual({ on: true, often: 100, most: 100, attack: 100 });
    expect(featureSettings(defaultSettings(), CREATIVE_NIGHT)).toEqual({ on: false });
    const wild = patchSettings(defaultSettings(), { features: { creatures: { often: 9999, most: -5, attack: 'lots', on: 1 } } });
    expect(featureSettings(wild, 'creatures')).toEqual({ on: true, often: 300, most: 25, attack: 100 });
  });

  it('can be switched off, leaving none behind', () => {
    const a = arena();
    a.run(15);
    expect(a.about().length).toBeGreaterThan(0);
    a.set('creatures', { on: false });
    a.run(40);
    expect(a.about()).toEqual([]);
  });

  it('set how often they come and the most at once', () => {
    const count = (values: Record<string, number>) => {
      const a = arena();
      a.set('creatures', values);
      a.run(45);
      return a.about().length;
    };
    expect(count({})).toBe(2);
    expect(count({ often: 25 })).toBe(1);
    expect(count({ often: 300, most: 200 })).toBe(4);
    expect(count({ most: 25 })).toBe(1);
  });

  it('scale the damage', () => {
    const blow = (attack: number) => {
      const a = arena();
      a.state.setTime(0.5);
      a.set('creatures', { attack, on: false });
      spawnCreature(a.game, MOSSLING, [0.5, UP, 1.6]);
      for (let i = 0; i < 45 && a.player.vitals.hp === a.player.vitals.maxHp; i++) a.game.tick();
      return a.player.vitals.maxHp - a.player.vitals.hp;
    };
    expect([blow(100), blow(200), blow(25)]).toEqual([3, 6, 1]);
  });
});

describe('night creatures in creative', () => {
  it('come only when switched on, with Peaceful off', () => {
    const a = arena({ mode: 'creative' });
    a.run(40);
    expect(a.about()).toEqual([]);
    a.set(CREATIVE_NIGHT, { on: true });
    a.run(15);
    expect(a.about().length).toBeGreaterThan(0);
    a.game.changeSettings({ peaceful: true });
    a.run(40);
    expect(a.about()).toEqual([]);
    a.game.changeSettings({ peaceful: false });
    a.run(15);
    a.set(CREATIVE_NIGHT, { on: false });
    expect(a.about()).toEqual([]);
  });

  it('never go for anything, even when hit, and don\'t age the world\'s nights', () => {
    const a = arena({ mode: 'creative' });
    a.set(CREATIVE_NIGHT, { on: true });
    a.run(15);
    const [e] = a.about();
    e.pos = [0.5, UP, 1.6];
    a.game.damageEntity(e, 1, { player: a.player });
    expect(chooseTarget(a.game, e)).toBeUndefined();
    a.run(10);
    expect([a.player.vitals.hp, e.state.act]).toEqual([a.player.vitals.maxHp, '']);
    expect(a.game.data('creatures', () => ({ seconds: 0 })).seconds).toBeLessThan(DAY_SECONDS / 100);
  });

  it('go when the world turns to survival', () => {
    const a = arena({ mode: 'creative' });
    a.set(CREATIVE_NIGHT, { on: true });
    a.run(15);
    a.game.changeSettings({ mode: 'survival', peaceful: false });
    expect(a.about()).toEqual([]);
  });
});

describe('raid settings', () => {
  const raid = (values: Record<string, number | boolean>) => {
    const a = arena();
    a.set('raid', { waves: 1, raiders: 3, ...values });
    startRaid(a.game);
    a.run(7);
    expect(a.about().length).toBeGreaterThan(0);
    return a;
  };

  it('give raiders more or fewer hearts', () => {
    for (const e of raid({ health: 200 }).about()) expect([e.hp, e.maxHp]).toEqual([creature(e.kind)!.hp * 2, creature(e.kind)!.hp * 2]);
    for (const e of raid({ health: 50 }).about()) expect(e.maxHp).toBe(Math.round(creature(e.kind)!.hp / 2));
  });

  it('give raiders their own damage, whatever the creature setting is', () => {
    const a = raid({ attack: 200 });
    a.set('creatures', { attack: 25 });
    const [e] = a.about();
    for (const other of a.about()) if (other !== e) a.game.despawn(other);
    e.pos = [0.5, UP, 1.4];
    for (let i = 0; i < 60 && a.player.vitals.hp === a.player.vitals.maxHp; i++) a.game.tick();
    expect(a.player.vitals.maxHp - a.player.vitals.hp).toBe(creature(e.kind)!.damage * 2);
  });

  it('say how close a player must be before raiders turn from what they break', () => {
    const notices = (near: number, z: number) => {
      const a = arena();
      const e = spawnCreature(a.game, DUSTNIP, [0.5, UP, z], { notice: near })!;
      setTarget(e, placeTarget([20.5, UP, z]));
      return chooseTarget(a.game, e)?.player !== undefined;
    };
    expect([notices(3, 5.5), notices(8, 5.5), notices(8, 12.5), notices(16, 12.5)]).toEqual([false, true, false, true]);
    const off = raid({ near: 20, hunt: false }).about();
    for (const e of off) expect((e.memory.mind as { leavesPlayers: boolean }).leavesPlayers).toBe(true);
  });

  it('turn an old saved strength into both', () => {
    const a = arena({ saved: { settings: { mode: 'survival', peaceful: false, features: { raid: { strength: 150 } } } } });
    const { health, attack } = a.game.options<RaidOptions>('raid');
    expect([health, attack]).toEqual([150, 150]);
    expect(a.game.settings.features.raid).not.toHaveProperty('strength');
  });
});
