/**
 * A saved world from each past release, made by that release's own code (old-worlds/README.md), must open with what was
 * in it, be played in and be saved again. Every folder there is tested, so a new release needs no code here.
 */
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BLOCKS, hasChunk, type Stack } from '@speech-craft/shared';
import { Bot } from '../../bot/src/bot';
import { RandomFailure, randomPlay, story } from '../../bot/src/random-player';
import { mapOf } from '../src/features/map';
import type { SurvivalRecord } from '../src/inventory';
import { startServer } from '../src/server';

const WORLDS = join(import.meta.dirname, 'old-worlds');
const PLAYERS = 3;

type Slot = Stack & { slot: number };
interface Expected {
  release: string;
  player: string;
  seed: number;
  mode?: string;
  mods?: Record<string, boolean>;
  blocks: [number, number, number, string][];
  objects: { name: string; cells: number }[];
  containers: Record<string, Slot[]>;
  bag?: Slot[];
  worn?: Slot[];
  pip?: Slot[];
  bed?: number[];
  map?: { chunks: string[]; markers: { x: number; z: number; label: string; icon: string }[] };
  things: { kind: string; owner?: string; name?: string }[];
}

const temp: string[] = [];
afterAll(() => { for (const dir of temp) rmSync(dir, { recursive: true, force: true }); });

const stacks = (slots: readonly (Stack | null)[] | undefined) => (slots ?? []).flatMap((s, slot) => (s ? [{ slot, ...s }] : []));

type Server = Awaited<ReturnType<typeof startServer>>;

/** Everything on the list is in the world as it was opened, before a moment of it has passed. */
function holds(server: Server, want: Expected): void {
  const { state, game } = server.rooms.open('main')!;
  expect(state.seed).toBe(want.seed);
  expect(want.blocks.map(([x, y, z]) => [x, y, z, BLOCKS[state.world.getBlock(x, y, z)]?.key])).toEqual(want.blocks);
  expect(state.objects.size).toBe(want.objects.length);
  expect([...state.objects.values()].map((o) => ({ name: o.name, cells: o.cells.length }))).toEqual(want.objects);
  expect(Object.fromEntries(Object.entries(state.containers).map(([key, box]) => [key, stacks(box.slots)]))).toEqual(want.containers);
  if (want.mode) expect(game.settings.mode).toBe(want.mode);
  for (const [mod, on] of Object.entries(want.mods ?? {})) expect(game.settings.mods[mod], mod).toBe(on);

  const person = `@${want.player.toLowerCase()}`;
  if (want.bag) {
    const record = game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} })).players[person];
    expect(stacks(record.bag)).toEqual(want.bag);
    expect(stacks(record.worn)).toEqual(want.worn);
    expect(stacks(record.pip?.slots)).toEqual(want.pip);
  }
  if (want.bed) expect(game.data<{ beds: Record<string, number[]> }>('furniture', () => ({ beds: {} })).beds[want.player.toLowerCase()]).toEqual(want.bed);
  if (want.map) {
    // As the game reads it, which brings an older map up to date.
    const map = mapOf(game, { name: want.player } as Parameters<typeof mapOf>[1]);
    expect(want.map.chunks.filter((c) => { const [x, z] = c.split(',').map(Number); return !hasChunk(map.land, x, z); })).toEqual([]);
    expect(map.markers.map(({ x, z, label, icon }) => ({ x, z, label, icon }))).toEqual(want.map.markers);
  }
  const things = game.entities.filter((e) => e.kind !== 'dropped_item').map((e) => ({ kind: e.kind, ...(e.state.owner ? { owner: e.state.owner } : {}), ...(e.state.name ? { name: e.state.name } : {}) }));
  expect(things.sort((a, b) => a.kind.localeCompare(b.kind))).toEqual(want.things);
}

const releases = readdirSync(WORLDS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

describe('saved worlds of past releases', () => {
  it('are there', () => expect(releases.length).toBeGreaterThan(0));

  describe.each(releases)('%s', (release) => {
    const from = join(WORLDS, release);
    const want: Expected = JSON.parse(readFileSync(join(from, 'expected.json'), 'utf8'));

    it('opens with everything in it, and is the same after being saved', async () => {
      const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-old-'));
      temp.push(dataDir);
      copyFileSync(join(from, 'world.json'), join(dataDir, 'world.json'));
      let server = await startServer({ port: 0, dataDir });
      try {
        holds(server, want);
        // Who saved it comes back to their bag.
        const player = await Bot.join(server.port, { name: want.player });
        if (want.mode === 'survival') expect(stacks((await player.told('survival:bag')).slots)).toEqual(want.bag);
        await player.leave();
        const room = server.rooms.open('main')!;
        room.state.dirty = true;
        await server.close();
        server = await startServer({ port: 0, dataDir });
        // Creatures have moved and time has passed since it was opened, so only what stays put is looked at.
        const again = server.rooms.open('main')!;
        expect(want.blocks.map(([x, y, z]) => [x, y, z, BLOCKS[again.state.world.getBlock(x, y, z)]?.key.replace('_lit', '')])).toEqual(want.blocks.map(([x, y, z, key]) => [x, y, z, key.replace('_lit', '')]));
        for (const key of Object.keys(want.containers)) if (key.startsWith('chest:')) expect(stacks(again.state.containers[key]?.slots)).toEqual(want.containers[key]);
        expect(again.state.objects.size).toBe(want.objects.length);
        if (want.bag) expect(stacks(again.game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} })).players[`@${want.player.toLowerCase()}`].bag)).toEqual(want.bag);
      } finally {
        await server.close();
      }
    }, 60_000);

    // The random player saves it and reads it back as they go, the last time at the end of the minute.
    it('can be played for a minute by the random players', async () => {
      const seed = releases.indexOf(release) + 1;
      try {
        const report = await randomPlay({ seed, minutes: 1, players: PLAYERS, from, names: [want.player] });
        expect(Object.values(report.acts).reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
      } catch (err) {
        throw err instanceof RandomFailure ? new Error(`${release}: ${story(err, 1, PLAYERS)}`) : err;
      }
    }, 120_000);
  });
});
