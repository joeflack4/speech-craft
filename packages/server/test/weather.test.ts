import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  B, CROPS, GROUPS, CATALOGUE, THUNDER_SECONDS, WEATHER_SECONDS, biomeAt, fallsAt, freshVitals, keepsRainOut, skyOpen, type ActionCall, type Agent,
  type PlayerView, type ServerMessage, type TurnInput, type Vec3,
} from '@speech-craft/shared';
import { createAgent } from '@speech-craft/effects';
import '../src/features';
import { HELPER } from '../src/agent';
import { StubAgent } from '../src/agent/stub-agent';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { weatherDice } from '../src/features/weather';
import { Game, type GamePlayer } from '../src/game';
import { GameState } from '../src/state';

beforeEach(() => { weatherDice.roll = () => 0.5; });
afterEach(() => { weatherDice.roll = () => Math.random(); });

const FLOOR = 40;
/** A place where rain falls, rather than snow or nothing. */
const RAINY = (() => {
  for (let x = 0; ; x += 16) if ([0, 8].every((d) => fallsAt(1337, 2, x + d, d) === 'rain')) return x;
})();
const stand: Vec3 = [RAINY + 0.5, FLOOR + 1, 0.5];
const view: PlayerView = { pos: stand, yaw: 0, pitch: -0.5 };

function world(mode: 'survival' | 'creative' = 'survival', state = new GameState(1337, 2)) {
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) for (let y = FLOOR; y < 64; y++) state.set(RAINY + x, y, z, y === FLOOR ? B.grass : B.air);
  state.drainEdits();
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, stand, { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, features: { animals: { on: false } } });
  game.joined(player);
  const run = (seconds: number) => { for (let i = 0; i < seconds; i++) game.tick(1); };
  const told = (name: string) => sent.flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data as { kind?: string }] : []));
  const act = (action: string, params: ActionCall['params'] = {}) => executeCalls(state, [{ action, params }], buildContext(state, view, 'Ana'), 'Ana').results[0];
  return { state, game, player, run, told, act, sent };
}

describe('the sky by itself', () => {
  it('is clear for minutes, then rains for a while, and clears again', () => {
    const { state, run, told } = world();
    expect(state.weather.kind).toBe('clear');
    run(WEATHER_SECONDS.clear[0]);
    expect(told('weather:now')).toEqual([]);
    run(250);
    expect(told('weather:now').map((d) => d.kind)).toEqual(['rain']);
    run(WEATHER_SECONDS.rain[1]);
    expect(told('weather:now').map((d) => d.kind)).toEqual(['rain', 'clear']);
  });

  it('is clear most of the time', () => {
    const mean = ([a, b]: readonly [number, number]) => (a + b) / 2;
    expect(mean(WEATHER_SECONDS.clear) / (mean(WEATHER_SECONDS.clear) + mean(WEATHER_SECONDS.rain))).toBeGreaterThan(0.75);
  });

  it('brings a storm only now and then, with thunder far apart that hurts and breaks nothing', () => {
    // Creative, so that nothing else changes hearts or hunger meanwhile.
    const w = world('creative');
    weatherDice.roll = () => 0.05;
    w.run(Math.ceil(WEATHER_SECONDS.clear[0] + (WEATHER_SECONDS.clear[1] - WEATHER_SECONDS.clear[0]) * 0.05) + 1);
    expect(w.state.weather.kind).toBe('storm');
    const before = w.state.drainEdits().length;
    w.run(THUNDER_SECONDS[1] * 2);
    expect(w.told('weather:thunder').length).toBeGreaterThan(1);
    expect(w.told('weather:thunder').length).toBeLessThanOrEqual(THUNDER_SECONDS[1] * 2);
    expect([before, w.state.drainEdits(), w.player.vitals]).toEqual([0, [], freshVitals()]);
    expect(THUNDER_SECONDS[0]).toBeGreaterThanOrEqual(1);
  });

  it('is told to whoever joins while it is wet, and kept with the world', () => {
    const w = world();
    w.state.setWeather('rain');
    w.run(5);
    w.sent.length = 0;
    w.game.joined(w.player);
    expect(w.told('weather:now')).toEqual([{ kind: 'rain' }]);
    const dir = mkdtempSync(join(tmpdir(), 'sc-weather-'));
    w.state.save(dir);
    const again = GameState.load(dir, 1).weather;
    expect(again.kind).toBe('rain');
    expect(again.left).toBeGreaterThan(0);
  });

  it('can be switched off, in creative too', () => {
    const w = world('creative');
    w.state.setWeather('rain');
    w.run(2);
    w.game.changeSettings({ features: { weather: { on: false } } });
    w.run(2);
    expect(w.told('weather:now').map((d) => d.kind)).toEqual(['rain', 'clear']);
    expect(w.act('set_weather', { weather: 'rain' })).toMatchObject({ ok: false, message: 'Weather is switched off in the menu' });
    w.run(2000);
    expect(w.told('weather:now')).toHaveLength(2);
  });
});

describe('what keeps rain out', () => {
  it('is a roof of anything whole, glass or leaves, but not a fence or a flower', () => {
    for (const b of [B.stone, B.glass, B.leaves, B.willow_leaves, B.planks, B.water, B.wood_slab, B.door]) expect(keepsRainOut(b), String(b)).toBe(true);
    for (const b of [B.air, B.flower, B.tulip, B.torch, B.fence, B.ladder, CROPS[0].stages[0]]) expect(keepsRainOut(b), String(b)).toBe(false);
    const get = (_x: number, y: number) => (y === 50 ? B.glass : B.air);
    expect([skyOpen(get, 0, 41, 0), skyOpen(get, 0, 51, 0)]).toEqual([false, true]);
  });

  it('gives snow where it is cold and nothing in the desert', () => {
    const seen = new Map<string, Set<string | null>>();
    for (let x = -1500; x < 1500; x += 37) {
      for (let z = -1500; z < 1500; z += 37) {
        const biome = biomeAt(1337, x, z);
        seen.set(biome, (seen.get(biome) ?? new Set()).add(fallsAt(1337, 3, x, z)));
      }
    }
    expect([...seen.get('desert')!]).toEqual([null]);
    expect([...seen.get('snowfield')!]).toEqual(['snow']);
    expect([...seen.get('meadow')!]).toEqual(['rain']);
    expect(seen.get('mountains')!.has('snow')).toBe(true);
  });
});

describe('rain and the farm', () => {
  it('wets soil under the open sky, and not under a roof', () => {
    const { state, run } = world();
    const [open, roofed]: Vec3[] = [[RAINY + 2, FLOOR, 0], [RAINY + 6, FLOOR, 0]];
    for (const [x, y, z] of [open, roofed]) { state.set(x, y, z, B.soil); state.set(x, y + 1, z, CROPS[0].stages[0]); }
    state.set(roofed[0], FLOOR + 5, 0, B.glass);
    state.setWeather('rain');
    run(8);
    expect([state.get(...open), state.get(...roofed)]).toEqual([B.wet_soil, B.soil]);
    state.setWeather('clear');
    run(8);
    expect(state.get(...open)).toBe(B.soil);
  });
});

describe('asking Pip', () => {
  const persona = { name: 'Pip', description: '', scope: '' };
  const turn = (text: string): TurnInput => ({ text, speaker: 'Ana', sessionId: text, history: [], context: { summary: '', candidates: [] } });
  const agents: [string, Agent][] = [
    ['the stub', new StubAgent(persona)],
    ['the offline rules', createAgent({ actions: CATALOGUE, ...HELPER, groups: GROUPS, deciders: [], client: null, engine: null, env: {} }) as Agent],
  ];
  it.each(agents)('is understood by %s', async (_name, agent) => {
    for (const [text, weather] of [['make it rain', 'rain'], ['stop the rain', 'clear'], ['make it storm', 'storm'], ['stop the storm', 'clear'], ['make it snow', 'rain']]) {
      expect((await agent.handle(turn(text))).calls, text).toMatchObject([{ action: 'set_weather', params: { weather } }]);
    }
    expect((await agent.handle(turn('make it night'))).calls).toMatchObject([{ action: 'set_time' }]);
    for (const text of ['add a rainbow', 'build a snow house']) expect((await agent.handle(turn(text))).calls.map((c) => c.action), text).not.toContain('set_weather');
  });

  it('changes the weather, and takes it back like the time of day', () => {
    const { state, act, run, told } = world();
    expect(act('set_weather', { weather: 'rain' })).toMatchObject({ ok: true, message: 'I made it rain' });
    run(1);
    expect(act('undo_last')).toMatchObject({ ok: true });
    expect(state.weather.kind).toBe('clear');
    expect(act('redo_last')).toMatchObject({ ok: true });
    expect(state.weather.kind).toBe('rain');
    expect(act('set_weather', { weather: 'hail' })).toMatchObject({ ok: false });
    run(1);
    expect(told('weather:now').length).toBeGreaterThan(0);
  });
});
