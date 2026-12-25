/** "Build it here?": nothing happens before the yes, and the yes builds what was shown. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  B, BIG_BUILD, PREVIEW_SECONDS, asksFirst, defaultSettings, freshVitals, patchSettings,
  type ActionCall, type ClientMessage, type ServerMessage,
} from '@speech-craft/shared';
import '../src/features';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { answerByWord, askFirst } from '../src/preview';
import { startServer } from '../src/server';
import { FLOOR, arena, plan, the, view } from './plans-kit';

function world(mode: 'survival' | 'creative' = 'survival') {
  const state = arena();
  const sent: Record<string, ServerMessage[]> = { p1: [], p2: [] };
  const players = ['Tess', 'Ben'].map((name, i): GamePlayer => ({ id: `p${i + 1}`, name, pos: [i ? 20.5 : 0.5, FLOOR + 1, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() }));
  const game = new Game(state, [0.5, FLOOR + 1, 0.5], { players: () => players, send: (p, m) => sent[p.id].push(m), broadcast: (m) => { for (const l of Object.values(sent)) l.push(m); }, flushEdits: () => {} });
  game.changeSettings({ mode });
  for (const p of players) game.joined(p);
  const [tess, ben] = players;
  const stock = () => {
    for (const item of ['planks', 'log', 'cobble', 'glass', 'brick', 'door', 'lamp', 'dirt', 'fence', 'wool_red', 'wool_white', 'wool_green']) for (let i = 0; i < (item === 'planks' ? 6 : 2); i++) addItem(bagOf(game, tess), { item, count: 64 });
  };
  const items = () => Object.values(countItems(bagOf(game, tess))).reduce((a, b) => a + b, 0);
  const ask = (calls: ActionCall[] = [plan('camp', 2)]) => askFirst(game, tess, { text: 'make a camp', view, calls, quiet: false });
  const say = (text: string, from = view) => answerByWord(game, tess, text, from);
  const told = (name: string, who = tess): any[] => sent[who.id].flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data] : []));
  const built = () => [...state.objects.values()];
  return { state, game, tess, ben, sent, stock, items, ask, say, told, built };
}
const shownCells = (data: { cells: number[] }) => new Set(Array.from({ length: data.cells.length / 3 }, (_, i) => data.cells.slice(i * 3, i * 3 + 3).join()));

describe('the setting', () => {
  it('is on in survival and off in creative until somebody picks', () => {
    const creative = defaultSettings();
    const survival = patchSettings(creative, { mode: 'survival' });
    expect([asksFirst(creative), asksFirst(survival)]).toEqual([false, true]);
    expect(asksFirst(patchSettings(creative, { features: { preview: { ask: true } } }))).toBe(true);
    expect(asksFirst(patchSettings(survival, { features: { preview: { ask: false } } }))).toBe(false);
  });
  it('asks nothing when off, or for something small', () => {
    expect(world('creative').ask()).toBeUndefined();
    const w = world();
    w.stock();
    expect(w.ask([{ action: 'add_feature', params: { feature: 'lamp_post', size: 1, at: 'place:crosshair' } }])).toBeUndefined();
    expect(w.ask([{ action: 'set_time', params: { time: 'night' } }])).toBeUndefined();
  });
  it('leaves what the bag cannot pay for to the usual answer', () => {
    const w = world();
    expect(w.ask()).toBeUndefined();
    expect(w.told('preview:show')).toEqual([]);
  });
  it('asks about a build of many blocks that is no plan', () => {
    const w = world('creative');
    w.game.changeSettings({ features: { preview: { ask: true } } });
    expect(w.ask([{ action: 'build_structure', params: { structure: 'castle_wall', size: 5, material: 'auto', at: 'place:crosshair' } },
      { action: 'build_structure', params: { structure: 'pyramid', size: 5, material: 'auto', at: 'place:left' } }])).toBeDefined();
    expect(w.told('preview:show')[0].cells.length / 3).toBeGreaterThan(BIG_BUILD);
  });
});

describe('before the yes', () => {
  it('nothing is built or taken from the bag, and only the one who asked sees it', () => {
    const w = world();
    w.stock();
    const before = w.items();
    expect(w.ask()?.reply).toBe("Here's where the camp would go. Build it here?");
    expect([w.items(), w.built().length, w.state.undoStack.length, w.state.drainEdits().length]).toEqual([before, 0, 0, 0]);
    expect(w.told('preview:show')).toHaveLength(1);
    expect(w.told('preview:show', w.ben)).toEqual([]);
    expect(answerByWord(w.game, w.ben, 'yes', view)).toBeUndefined();
    expect(w.built()).toEqual([]);
  });
  it('the yes builds what was shown, and takes its price once', () => {
    const w = world();
    w.stock();
    const before = w.items();
    w.ask();
    const shown = shownCells(w.told('preview:show')[0]);
    expect(w.say('Yes please, Pip!')?.results).toMatchObject([{ ok: true }]);
    const obj = the(w.state);
    expect(new Set(obj.cells.filter((c) => c[3] !== B.air).map((c) => c.slice(0, 3).join()))).toEqual(shown);
    const paid = Object.values(obj.paid!).reduce((a, b) => a + b, 0);
    expect(paid).toBeGreaterThan(0);
    expect(w.items()).toBe(before - paid);
    expect(w.told('preview:hide')).toHaveLength(1);
    expect(w.say('yes')).toBeUndefined();
  });
  it('no leaves everything, and other words are for the helper', () => {
    const w = world();
    w.stock();
    const before = w.items();
    w.ask();
    expect(w.say('yes, and make it night')).toBeUndefined();
    expect(w.say('not here')?.reply).toBe("Okay, I won't build it.");
    expect([w.items(), w.built().length]).toEqual([before, 0]);
    expect(w.say('yes')).toBeUndefined();
  });
  it('moves to where the player looks, and builds there', () => {
    const w = world();
    w.stock();
    w.ask();
    const there = { ...view, yaw: Math.PI / 2, hit: { block: [-14, FLOOR, 0] as const, adjacent: [-14, FLOOR + 1, 0] as const } };
    expect(w.say('move it here', there as never)?.reply).toBe('How about here? Build it here?');
    const [first, second] = w.told('preview:show').map(shownCells);
    expect([...second]).not.toEqual([...first]);
    w.say('do it');
    expect(new Set(the(w.state).cells.filter((c) => c[3] !== B.air).map((c) => c.slice(0, 3).join()))).toEqual(second);
    expect(the(w.state).center[0]).toBeLessThan(-8);
  });
  it('the buttons answer too', () => {
    const w = world();
    w.stock();
    w.ask();
    w.game.message(w.ben, 'preview:answer', { answer: 'yes' });
    w.game.message(w.tess, 'preview:answer', { answer: 'maybe' });
    expect(w.built()).toEqual([]);
    w.game.message(w.tess, 'preview:answer', { answer: 'yes', yaw: 'x' });
    expect(w.built()).toHaveLength(1);
    expect(w.sent.p1.some((m) => m.type === 'agent_event' && m.stage === 'result')).toBe(true);
  });
  it('is checked again: what changed meanwhile is shown anew', () => {
    const w = world();
    w.stock();
    const before = w.items();
    w.ask();
    const [x, y, z] = w.told('preview:show')[0].cells;
    w.state.byPlayer = true;
    w.state.set(x, y, z, B.brick);
    w.state.byPlayer = false;
    w.state.drainEdits();
    expect(w.say('yes')?.reply).toContain('Things have changed');
    expect([w.built().length, w.items(), w.told('preview:show').length]).toEqual([0, before, 2]);
    expect(w.say('yes')?.results).toMatchObject([{ ok: true }]);
    expect(w.state.get(x, y, z)).toBe(B.brick);
  });
  it('waits while someone stands in the outline', () => {
    const w = world();
    w.stock();
    w.ask();
    const [x, y, z] = w.told('preview:show')[0].cells.slice(-3);
    w.ben.pos = [x + 0.5, y, z + 0.5];
    expect(w.say('yes')?.reply).toContain('standing');
    expect(w.built()).toEqual([]);
  });
  it('goes after a minute, and when the player leaves', () => {
    const w = world();
    w.stock();
    w.ask();
    w.game.tick(PREVIEW_SECONDS - 1);
    expect(w.told('preview:hide')).toEqual([]);
    w.game.tick(1.1);
    expect(w.told('preview:hide')).toHaveLength(1);
    expect(w.say('yes')).toBeUndefined();
    w.ask();
    w.game.left(w.tess);
    expect(w.say('yes')).toBeUndefined();
  });
});

describe('one message with more than the build', () => {
  const craft: ActionCall = { action: 'craft_item', params: { item: 'planks', count: 64 } };
  const night: ActionCall = { action: 'set_time', params: { time: 'night' } };
  /** Enough for a small camp, but for some planks that there are logs for. */
  function short() {
    const w = world();
    w.stock();
    const bag = bagOf(w.game, w.tess);
    let spare = bag.reduce((n, s) => n + (s?.item === 'planks' ? s.count : 0), 0) - 320;
    bag.forEach((s, i) => { if (s?.item === 'planks' && spare > 0) { const n = Math.min(spare, s.count); spare -= n; s.count -= n; if (!s.count) bag[i] = null; } });
    return w;
  }
  it('asks about a build that the crafting would pay for, and crafts only at the yes', () => {
    const w = short();
    const before = countItems(bagOf(w.game, w.tess));
    expect(w.ask([plan('camp', 2)])).toBeUndefined();
    expect(w.ask([craft, plan('camp', 2)])?.reply).toContain('Build it here?');
    expect([countItems(bagOf(w.game, w.tess)), w.built().length]).toEqual([before, 0]);
    expect(w.say('yes')?.results).toMatchObject([{ action: 'craft_item', ok: true }, { action: 'build_plan', ok: true }]);
    const after = countItems(bagOf(w.game, w.tess));
    const paid = the(w.state).paid!;
    expect(after.planks ?? 0).toBe(before.planks + 64 - paid.planks);
    expect(after.log).toBe(before.log - 16 - (paid.log ?? 0));
  });
  it('holds only the build back when the rest is quick and on its own', () => {
    const w = world('creative');
    w.game.changeSettings({ features: { preview: { ask: true } } });
    const asked = w.ask([plan('camp', 2), night])!;
    expect([...asked.held]).toEqual([0]);
    expect(w.ask([craft, plan('camp', 2)])!.held.size).toBe(2);
    const moved: ActionCall = { action: 'teleport_player', params: { to: 'place:crosshair' } };
    expect(w.ask([plan('camp', 2), moved])!.held.size).toBe(2);
    w.ask([night, plan('camp', 2)]);
    expect(w.say('yes')?.results).toMatchObject([{ action: 'build_plan' }]);
  });
});

it('through the server: a yes is settled before the helper hears of it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-preview-'));
  const heard: string[] = [];
  const server = await startServer({
    port: 0, host: '127.0.0.1', dataDir: dir,
    agent: { handle: async (input) => { heard.push(input.text); return { calls: [{ action: 'set_time', params: { time: 'night' } }, plan('camp', 2)], reply: 'One camp!', emote: 'happy', trace: [] }; } },
  });
  const join_ = async (name: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    const got: ServerMessage[] = [];
    ws.on('message', (d) => got.push(JSON.parse(d.toString())));
    await new Promise((resolve) => ws.once('open', resolve));
    const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
    const next = async (match: (m: ServerMessage) => boolean): Promise<ServerMessage> => {
      for (;;) {
        const i = got.findIndex(match);
        if (i >= 0) return got.splice(i, 1)[0];
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };
    send({ type: 'hello', name });
    const welcome = await next((m) => m.type === 'welcome') as Extract<ServerMessage, { type: 'welcome' }>;
    return { ws, got, send, next, welcome };
  };
  const a = await join_('Ana');
  const b = await join_('Ben');
  a.send({ type: 'settings', patch: { features: { preview: { ask: true } } } });
  const look = { pos: a.welcome.spawn, yaw: 0, pitch: -0.3 };
  const result = (m: ServerMessage) => m.type === 'agent_event' && m.stage === 'result';
  a.send({ type: 'agent_request', text: 'make a camp', view: look });
  await a.next((m) => m.type === 'time');
  await a.next((m) => m.type === 'feature' && m.name === 'preview:show');
  expect(await a.next(result)).toMatchObject({ reply: expect.stringMatching(/night.*Build it here\?$/), results: [{ action: 'set_time', ok: true }] });
  expect(await b.next(result)).toMatchObject({ reply: 'I made it night.' });
  a.send({ type: 'agent_request', text: 'yes', view: look });
  await a.next((m) => m.type === 'edits' && m.source === 'agent');
  expect(await a.next(result)).toMatchObject({ results: [{ ok: true }] });
  await b.next(result);
  expect(heard).toEqual(['make a camp']);
  expect(b.got.some((m) => (m.type === 'feature' && m.name.startsWith('preview:')) || (m.type === 'agent_event' && m.stage === 'result' && m.reply.includes('Build it here?')))).toBe(false);
  a.ws.close();
  b.ws.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});
