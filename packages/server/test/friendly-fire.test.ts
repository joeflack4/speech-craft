import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARROW, B, FRIENDLY_FIRE, featureSettings, freshVitals, friendlyFire, guestPatch, itemDef, patchSettings, defaultSettings, upgradedId,
  type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { wornOf } from '../src/features/armor';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf } from '../src/inventory';
import { GameState } from '../src/state';

let now = 1_000_000;
beforeEach(() => { vi.spyOn(Date, 'now').mockImplementation(() => now); });
afterEach(() => { vi.restoreAllMocks(); });

const FLOOR = 40;
const Y = FLOOR + 1;

/** A flat floor, with the players in a row going north, two blocks apart. Ana is first and looks north. */
function arena(names = ['Ana', 'Ben'], saved?: unknown) {
  const state = new GameState(1337);
  for (let x = -6; x <= 6; x++) for (let z = -20; z <= 6; z++) state.set(x, FLOOR, z, B.grass);
  state.drainEdits();
  if (saved) state.extra = saved as typeof state.extra;
  const got = new Map<string, ServerMessage[]>();
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, Y, 4.5], {
    players: () => players,
    send: (p, m) => got.get(p.id)!.push(m),
    broadcast: (m) => { for (const p of players) got.get(p.id)!.push(m); },
    flushEdits: () => {},
  });
  if (!saved) game.changeSettings({ mode: 'survival' });
  const join = (name: string, pos: Vec3) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos, yaw: 0, pitch: 0, guest: players.length > 0, vitals: freshVitals() };
    got.set(player.id, []);
    players.push(player);
    game.joined(player);
    return player;
  };
  const all = names.map((name, i) => join(name, [0.5, Y, 0.5 - 2 * i]));
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const tell = (who: GamePlayer, name: string, data?: unknown) => game.message(who, name, data);
  const hit = (who: GamePlayer, target: GamePlayer) => {
    const before = target.vitals.hp;
    tell(who, 'friendly-fire:hit', { id: target.id });
    return before - target.vitals.hp;
  };
  const give = (who: GamePlayer, item: string, count = 1) => { expect(addItem(bagOf(game, who), { item, count })).toBeNull(); };
  /** Draws fully and lets go, then lets the arrow fly. */
  const shoot = (who: GamePlayer, pitch = -0.08) => {
    tell(who, 'tools:draw');
    now += 1200;
    tell(who, 'tools:shoot', { yaw: who.yaw, pitch });
    run(1);
  };
  const arrows = () => game.entities.filter((e) => e.kind === ARROW);
  const messages = <T extends ServerMessage['type']>(who: GamePlayer, type: T) => got.get(who.id)!.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  // Past the moment of safety for those who just came in.
  run(3.1);
  return { state, game, players, all, ana: all[0], ben: all[1], cat: all[2], run, tell, hit, give, shoot, arrows, join, messages };
}

describe('a blow on another player', () => {
  it('hurts, knocks back, and swings for the others to see', () => {
    const a = arena(['Ana', 'Ben', 'Cat']);
    expect(a.hit(a.ana, a.ben)).toBe(2);
    expect(a.messages(a.ben, 'player_damage').at(-1)).toMatchObject({ id: a.ben.id, amount: 2, cause: "Ana's blow", push: [0, 4, -7] });
    expect(a.messages(a.cat, 'feature').filter((m) => m.name === 'tools:swing')).toHaveLength(1);
    expect(a.cat.vitals.hp).toBe(20);
  });

  it('follows the swing, tool and upgrade rules, and wears the tool', () => {
    for (const [item, full] of [['diamond_sword', 8], ['wooden_axe', 4], [upgradedId('stone', 'sword', 4), itemDef(upgradedId('stone', 'sword', 4))!.tool!.damage]] as const) {
      const a = arena();
      a.give(a.ana, item);
      expect(a.hit(a.ana, a.ben)).toBe(full);
      expect(bagOf(a.game, a.ana)[0]!.used).toBe(1);
    }
    // Cat, so that Ben's moment of safety doesn't hide what the swing itself does.
    const a = arena(['Ana', 'Ben', 'Cat']);
    a.cat.pos = [1.5, Y, -1.5];
    a.give(a.ana, 'diamond_sword');
    a.hit(a.ana, a.ben);
    // Too soon to swing at all, then soon enough to swing but not recharged.
    a.run(0.1);
    expect(a.hit(a.ana, a.cat)).toBe(0);
    expect(bagOf(a.game, a.ana)[0]!.used).toBe(1);
    a.run(0.3);
    const soon = a.hit(a.ana, a.cat);
    expect(soon).toBeGreaterThan(0);
    expect(soon).toBeLessThan(8);
  });

  it('is felt in full whatever it is struck with, unlike by a monster', () => {
    const a = arena();
    a.give(a.ana, 'diamond_pickaxe');
    expect(a.hit(a.ana, a.ben)).toBe(itemDef('diamond_pickaxe')!.tool!.damage);
  });

  it('gives a moment of safety afterwards, whoever strikes', () => {
    const a = arena(['Ana', 'Ben', 'Cat']);
    a.cat.pos = [1.5, Y, -1.5];
    expect(a.hit(a.ana, a.ben)).toBe(2);
    expect(a.hit(a.cat, a.ben)).toBe(0);
    a.run(0.6);
    expect(a.hit(a.cat, a.ben)).toBe(2);
  });

  it('is softened by armour, which wears', () => {
    const a = arena();
    a.give(a.ana, 'diamond_sword');
    wornOf(a.game, a.ben)[1] = { item: 'iron_chest', count: 1 };
    const took = a.hit(a.ana, a.ben);
    expect(took).toBeGreaterThan(0);
    expect(took).toBeLessThan(8);
    expect(wornOf(a.game, a.ben)[1]!.used).toBe(1);
  });

  it('needs reach and a clear line', () => {
    const a = arena();
    a.ben.pos = [0.5, Y, -6.5];
    expect(a.hit(a.ana, a.ben)).toBe(0);
    a.ben.pos = [0.5, Y, -2.5];
    for (const y of [Y, Y + 1, Y + 2]) for (let x = -2; x <= 2; x++) a.state.set(x, y, -1, B.stone);
    expect(a.hit(a.ana, a.ben)).toBe(0);
    // A low wall leaves the head to be seen.
    for (const y of [Y + 1, Y + 2]) for (let x = -2; x <= 2; x++) a.state.set(x, y, -1, B.air);
    expect(a.hit(a.ana, a.ben)).toBe(2);
  });

  it('never hurts yourself, the dead, the dropped or the just arrived', () => {
    const a = arena();
    expect(a.hit(a.ana, a.ana)).toBe(0);
    a.tell(a.ana, 'friendly-fire:hit', { id: 'nobody' });
    a.tell(a.ana, 'friendly-fire:hit', null);
    a.ben.gone = true;
    expect(a.hit(a.ana, a.ben)).toBe(0);
    a.ben.gone = false;
    a.game.joined(a.ben);
    expect(a.hit(a.ana, a.ben)).toBe(0);
    a.run(3.1);
    expect(a.hit(a.ana, a.ben)).toBe(2);
    a.run(1);
    a.game.damagePlayer(a.ana, 99, 'a test');
    expect(a.hit(a.ana, a.ben)).toBe(0);
  });

  it('ends a player with a message that names who did it, and they are safe for a moment after coming back', () => {
    const a = arena(['Ana', 'Ben', 'Cat']);
    a.ben.vitals.hp = 1;
    a.hit(a.ana, a.ben);
    expect(a.messages(a.cat, 'player_death').at(-1)).toMatchObject({ name: 'Ben', cause: "Ana's blow" });
    expect(a.hit(a.cat, a.ben)).toBe(0);
    a.game.respawn(a.ben);
    a.ben.pos = [0.5, Y, -1.5];
    a.run(1);
    expect(a.hit(a.ana, a.ben)).toBe(0);
    a.run(2.1);
    expect(a.hit(a.ana, a.ben)).toBe(2);
  });

  it('leaves a sleeper alone, and gets somebody sitting up', () => {
    const a = arena();
    // A chair where Ben stands beside it.
    a.state.set(0, Y, -3, B.chair);
    a.game.interact(a.ben, { block: [0, Y, -3] });
    a.ben.pos = [0.5, Y, -1.5];
    a.run(0.1);
    expect(a.hit(a.ana, a.ben)).toBe(2);
    expect(a.messages(a.ana, 'feature').filter((m) => m.name === 'furniture:pose').at(-1)!.data).toMatchObject({ id: a.ben.id, kind: null });
  });

  it('does nothing in creative, and nothing is worn', () => {
    const a = arena();
    a.give(a.ana, 'diamond_sword');
    a.game.changeSettings({ mode: 'creative' });
    expect(a.hit(a.ana, a.ben)).toBe(0);
    a.game.changeSettings({ mode: 'survival' });
    expect(bagOf(a.game, a.ana)[0]!.used).toBeUndefined();
  });

  it('can be switched off and on while playing', () => {
    const a = arena();
    a.game.changeSettings({ features: { [FRIENDLY_FIRE]: { on: false } } });
    expect(a.hit(a.ana, a.ben)).toBe(0);
    expect(a.messages(a.ben, 'settings').at(-1)!.settings.features[FRIENDLY_FIRE]).toEqual({ on: false });
    a.game.changeSettings({ features: { [FRIENDLY_FIRE]: { on: true } } });
    expect(a.hit(a.ana, a.ben)).toBe(2);
  });
});

describe('arrows at another player', () => {
  const archers = (names?: string[]) => {
    const a = arena(names);
    a.ben.pos = [0.5, Y, -6.5];
    a.give(a.ana, 'bow');
    a.give(a.ana, 'arrow', 10);
    return a;
  };

  it('hurt, name who shot, and are softened by armour', () => {
    const a = archers();
    a.shoot(a.ana);
    expect(a.ben.vitals.hp).toBe(12);
    expect(a.messages(a.ben, 'player_damage').at(-1)).toMatchObject({ cause: "Ana's arrow" });
    expect(a.arrows()).toHaveLength(0);
    a.ben.vitals.hp = 20;
    wornOf(a.game, a.ben)[1] = { item: 'iron_chest', count: 1 };
    a.shoot(a.ana);
    expect(a.ben.vitals.hp).toBeGreaterThan(12);
    expect(a.ben.vitals.hp).toBeLessThan(20);
  });

  it('stop at a wall', () => {
    const a = archers();
    for (let y = Y; y < Y + 4; y++) for (let x = -2; x <= 2; x++) a.state.set(x, y, -3, B.stone);
    a.shoot(a.ana);
    expect(a.ben.vitals.hp).toBe(20);
    expect(a.arrows()).toHaveLength(1);
  });

  it('pass through when the switch is off, in creative, and past the just arrived', () => {
    const a = archers();
    a.game.changeSettings({ features: { [FRIENDLY_FIRE]: { on: false } } });
    a.shoot(a.ana);
    expect(a.ben.vitals.hp).toBe(20);
    // Gone on past.
    expect(a.arrows()[0].pos[2]).toBeLessThan(-7);
    a.game.changeSettings({ features: { [FRIENDLY_FIRE]: { on: true } } });
    a.game.joined(a.ben);
    a.shoot(a.ana);
    expect(a.ben.vitals.hp).toBe(20);
  });

  it('go past a sleeper or a dead player to the next one', () => {
    const a = archers(['Ana', 'Ben', 'Cat']);
    a.ben.pos = [0.5, Y, -4.5];
    a.cat.pos = [0.5, Y, -6.5];
    a.game.damagePlayer(a.ben, 99, 'a test');
    a.shoot(a.ana);
    expect(a.cat.vitals.hp).toBeLessThan(20);
  });

  it('never hurt who shot them', () => {
    const a = archers();
    a.shoot(a.ana, Math.PI / 2);
    a.run(5);
    expect(a.ana.vitals.hp).toBe(20);
  });
});

describe('the switch', () => {
  it('is on in worlds saved before it, and only counts in survival', () => {
    const a = arena(['Ana', 'Ben'], { settings: { mode: 'survival' } });
    expect(featureSettings(a.game.settings, FRIENDLY_FIRE)).toEqual({ on: true });
    expect(a.hit(a.ana, a.ben)).toBe(2);
    expect(friendlyFire(defaultSettings())).toBe(false);
  });

  it('may be changed by friends, as the other world switches may', () => {
    const patch = { features: { [FRIENDLY_FIRE]: { on: false } } };
    expect(friendlyFire(patchSettings({ ...defaultSettings(), mode: 'survival' }, guestPatch(patch)))).toBe(false);
  });
});
