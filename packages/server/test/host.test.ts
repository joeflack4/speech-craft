/** Only the player on the computer that hosts may do what the Developer menu does. */
import { describe, expect, it } from 'vitest';
import { B, BUTTERBUN, MOSSLING, TEST_CREATURE, freshVitals, guestPatch } from '@speech-craft/shared';
import '../src/features';
import { Game, type GamePlayer } from '../src/game';
import { GameState } from '../src/state';

function world(who: Partial<GamePlayer>) {
  const state = new GameState(1337);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y < 50; y++) state.set(x, y, z, y === 40 ? B.grass : B.air);
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 41, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals(), ...who };
  const game = new Game(state, [0.5, 41, 0.5], { players: () => [player], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
  const tell = (name: string, data?: unknown) => game.message(player, name, data);
  const kinds = () => new Set(game.entities.map((e) => e.kind));
  return { game, tell, kinds };
}
const call = (tell: (name: string, data?: unknown) => void) => {
  tell('creatures:spawn', { kind: MOSSLING });
  tell('animals:call', { kind: BUTTERBUN });
  tell('test-creature:spawn');
};

describe('the Developer menu', () => {
  it('calls and clears creatures for the host', () => {
    const { tell, kinds } = world({});
    call(tell);
    expect(kinds()).toEqual(new Set([MOSSLING, BUTTERBUN, TEST_CREATURE]));
    tell('creatures:clear');
    tell('test-creature:clear');
    expect(kinds()).toEqual(new Set([BUTTERBUN]));
  });
  it.each([['a friend', { guest: true }], ['another computer', { away: true }]])('does nothing for %s', (_who, who) => {
    const { game, tell, kinds } = world(who);
    call(tell);
    expect(kinds()).toEqual(new Set());
    game.spawn(MOSSLING, [3.5, 41, 3.5]);
    tell('creatures:clear');
    expect(kinds()).toEqual(new Set([MOSSLING]));
  });
  it('keeps the tuning from a guest, and nothing else', () => {
    expect(guestPatch({ mode: 'survival', mods: { garden: true }, features: { raid: { waves: 5 }, creatures: { on: false }, creative_night: { on: true }, thinking: {}, 'test-creature': {}, tools: { wear: false } } }))
      .toEqual({ mode: 'survival', mods: { garden: true }, features: { creative_night: { on: true }, tools: { wear: false } } });
    expect(guestPatch('nonsense')).toEqual({ features: {} });
  });
});
