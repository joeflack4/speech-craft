/** The developer's villager room (docs/villager-room.md): off by default, and what it is when switched on. No model and no graphics card is used. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { B, CAST, CAST_ACCENTS, CAST_KIND, CAST_SPOTS, CAST_STYLES, CATS, CAT_SPOTS, CAT_STYLES, COURT, ROOM_MEMBERS, ROOM_TIMES, catStage, nearestCast } from '@speech-craft/shared';
import { MAX_SAID, makeAnswers, readLines, system, trimReply } from '../src/features/villager-room';
import type { Parents } from '../src/parents';
import { startServer } from '../src/server';

const made: string[] = [];
const folder = () => { const f = mkdtempSync(join(tmpdir(), 'speech-craft-room-')); made.push(f); return f; };
afterAll(() => { for (const f of made) rmSync(f, { recursive: true, force: true, maxRetries: 3 }); });

async function withServer(env: Record<string, string>, run: (server: Awaited<ReturnType<typeof startServer>>, url: string) => Promise<void>, dataDir = folder()) {
  const server = await startServer({ port: 0, dataDir, env: { AGENT: 'stub', ...env } });
  try { await run(server, `http://127.0.0.1:${server.port}/api/villager-room`); } finally { await server.close(); }
}
const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('the villager room', () => {
  it('is not there without the switch: no cast, no courtyard, no routes', async () => {
    await withServer({}, async (server, url) => {
      const { game, state } = server.rooms.open('main')!;
      game.tick(2);
      expect(game.entities.filter((e) => e.kind === CAST_KIND)).toEqual([]);
      expect(state.world.serializeEdits()).toEqual([]);
      expect((await fetch(url)).status).toBe(404);
      expect((await post(`${url}/answer`, { who: 'man', text: 'Hi' })).status).toBe(404);
      expect((await post(`${url}/set`, { set: 'people' })).status).toBe(404);
      expect((await fetch(new URL('/villagers-dev/man.glb', url))).status).toBe(404);
    });
  });

  it('shows the cat people first: each in each style on its own stage, facing the visitor', async () => {
    await withServer({ VILLAGER_ROOM: '1' }, async (server) => {
      const { game, state, spawn } = server.rooms.open('main')!;
      game.tick(2);
      const cats = game.entities.filter((e) => e.kind === CAST_KIND);
      expect(cats.map((e) => `${e.state.who} ${e.state.style}`).sort()).toEqual(CATS.flatMap((c) => CAT_STYLES.map((s) => `${c.id} ${s}`)).sort());
      expect(game.entities).toHaveLength(CATS.length * CAT_STYLES.length);
      const floor = Math.floor(spawn[1]) - 1;
      for (const e of cats) {
        expect(state.get(Math.floor(e.pos[0]), floor, Math.floor(e.pos[2]))).toBe(B.planks);
        expect(state.get(Math.floor(e.pos[0]), floor + 1, Math.floor(e.pos[2]))).toBe(B.air);
        // Its front is toward where the visitor appears.
        expect(-Math.sin(e.yaw) * (spawn[0] - e.pos[0]) - Math.cos(e.yaw) * (spawn[2] - e.pos[2])).toBeGreaterThan(0);
      }
    });
  });

  it('lays a stage out for each style, whatever their number, apart and inside the courtyard', () => {
    for (const of of [CAT_STYLES.length, CAT_STYLES.length + 1]) {
      const stages = Array.from({ length: of }, (_, i) => catStage(i, of));
      for (const [i, s] of stages.entries()) {
        expect(s.dx - 2.5).toBeGreaterThan(COURT.west);
        expect(s.dx + 2.5).toBeLessThan(COURT.east);
        expect(s.dz - 2.5).toBeGreaterThan(COURT.north);
        if (i) expect(Math.hypot(s.dx - stages[i - 1]!.dx, s.dz - stages[i - 1]!.dz)).toBeGreaterThan(5.5);
      }
    }
    for (const a of CAT_SPOTS) for (const b of CAT_SPOTS) if (a !== b) expect(Math.hypot(a.dx - b.dx, a.dz - b.dz)).toBeGreaterThan(1.2);
  });

  it('changes the set and the time of day without a restart, and tells the page the time', async () => {
    await withServer({ VILLAGER_ROOM: '1' }, async (server, url) => {
      const { game, state } = server.rooms.open('main')!;
      game.tick(2);
      const told = vi.spyOn(game, 'broadcast');
      expect(await (await post(`${url}/set`, { set: 'people', time: 'night' })).json()).toEqual({ set: 'people', time: 'night' });
      game.tick(0.05);
      expect(game.entities.filter((e) => e.kind === CAST_KIND)).toHaveLength(12);
      expect(state.time).toBeCloseTo(ROOM_TIMES.night, 2);
      expect(told).toHaveBeenCalledWith({ type: 'time', time: ROOM_TIMES.night });
      // Anything else is not a choice.
      expect(await (await post(`${url}/set`, { set: 'dogs', time: 'toString' })).json()).toEqual({ set: 'people', time: 'night' });
      await post(`${url}/set`, { set: 'cats' });
      game.tick(0.05);
      expect(game.entities).toHaveLength(CATS.length * CAT_STYLES.length);
    });
  });

  it('has each person in each style, facing the visitor, in two rows at noon', async () => {
    await withServer({ VILLAGER_ROOM: '1' }, async (server, url) => {
      const { game, state, spawn } = server.rooms.open('main')!;
      await post(`${url}/set`, { set: 'people' });
      game.tick(2);
      const cast = game.entities.filter((e) => e.kind === CAST_KIND);
      expect(cast.map((e) => `${e.state.who} ${e.state.style}`).sort()).toEqual(CAST.flatMap((c) => CAST_STYLES.map((s) => `${c.id} ${s}`)).sort());
      expect(game.entities).toHaveLength(12);
      expect(state.time).toBeCloseTo(0.5, 2);
      const floor = Math.floor(spawn[1]) - 1;
      for (const e of cast) {
        const feet = Math.floor(e.pos[1]);
        expect(feet - floor).toBe(e.state.style === CAST_STYLES[0] ? 1 : 2);
        expect(state.get(Math.floor(e.pos[0]), feet - 1, Math.floor(e.pos[2]))).not.toBe(B.air);
        expect(state.get(Math.floor(e.pos[0]), feet, Math.floor(e.pos[2]))).toBe(B.air);
        // North of the visitor, looking back south.
        expect(e.pos[2]).toBeLessThan(spawn[2]);
        expect(Math.cos(e.yaw)).toBeLessThan(0);
      }
      // Nobody stands in anybody else, and they stay put.
      expect(new Set(CAST_SPOTS.map((s) => `${s.dx} ${s.dz}`)).size).toBe(12);
      const before = cast.map((e) => [...e.pos]);
      for (let i = 0; i < 100; i++) game.tick(0.05);
      cast.forEach((e, i) => expect(Math.hypot(e.pos[0] - before[i]![0]!, e.pos[2] - before[i]![2]!)).toBeLessThan(0.01));
    });
  });

  it('hands out the realistic people, one file each, and nothing beside them', async () => {
    await withServer({ VILLAGER_ROOM: '1' }, async (_server, url) => {
      for (const { id } of CAST) {
        const file = await fetch(new URL(`/villagers-dev/${id}.glb`, url));
        expect(file.status, id).toBe(200);
        expect(Buffer.from(await file.arrayBuffer()).toString('latin1', 0, 4)).toBe('glTF');
      }
      expect((await fetch(new URL('/villagers-dev/%2e%2e/package.json', url))).status).not.toBe(200);
    });
  });

  it('leaves a world that somebody has built in alone', async () => {
    const dataDir = folder();
    await withServer({}, async (server) => {
      const { state } = server.rooms.open('main')!;
      state.set(0, 50, 0, B.brick);
    }, dataDir);
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await withServer({ VILLAGER_ROOM: '1' }, async (server) => {
      const { game, state } = server.rooms.open('main')!;
      game.tick(2);
      expect(game.entities.filter((e) => e.kind === CAST_KIND)).toEqual([]);
      expect(state.world.serializeEdits()).toHaveLength(1);
    }, dataDir);
    warned.mockRestore();
  });

  it('answers with written lines without a model, and does without a speech service', async () => {
    await withServer({ VILLAGER_ROOM: '1' }, async (_server, url) => {
      const info = await (await fetch(url)).json() as { speech: unknown; lines: Record<string, Record<string, string[]>> };
      expect(info.speech).toBeNull();
      expect(info.lines.man!.british!.length).toBeGreaterThanOrEqual(5);
      const answer = await (await post(`${url}/answer`, { who: 'man', accent: 'british', text: 'How are the sheep?', online: true })).json() as { text: string; from: string };
      expect(answer.from).toBe('written');
      expect(readLines().man.british).toContain(answer.text);
      expect((await post(`${url}/speak`, { who: 'man', accent: 'british', text: 'Hello' })).status).toBe(503);
      expect((await post(`${url}/speak`, { who: '../man', text: 'Hello' })).status).toBe(400);
      expect((await post(`${url}/speak`, { who: 'man', text: 'x'.repeat(MAX_SAID + 1) })).status).toBe(400);
      expect((await post(`${url}/answer`, { who: 'nobody', text: 'Hi' })).status).toBe(400);
      const cat = await (await post(`${url}/answer`, { who: 'cat-man', accent: 'american', text: 'Nice boat!' })).json() as { text: string; from: string };
      expect(cat.from).toBe('written');
      expect(readLines()['cat-man'].american).toContain(cat.text);
      expect((await post(`${url}/speak`, { who: 'cat-girl', text: 'Hello' })).status).toBe(503);
    });
  });

  it('finds who is nearest', () => {
    const all = [{ id: 'far', pos: [9, 0, 0] as [number, number, number] }, { id: 'near', pos: [1, 30, 1] as [number, number, number] }];
    expect(nearestCast(all, [0, 0, 0])?.id).toBe('near');
    expect(nearestCast(all, [8, 0, 0], 8)?.id).toBe('far');
    expect(nearestCast(all, [40, 0, 0], 8)).toBeUndefined();
  });

  it('has about five lines for each person in each accent', () => {
    const lines = readLines();
    for (const { id } of CAST) for (const accent of CAST_ACCENTS) {
      expect(lines[id][accent].length).toBeGreaterThanOrEqual(5);
      for (const line of lines[id][accent]) expect(line.length).toBeLessThanOrEqual(150);
    }
    expect(ROOM_MEMBERS).toHaveLength(CAST.length + CATS.length);
    for (const { id, as } of CATS) for (const accent of CAST_ACCENTS) {
      expect(lines[id][accent]).toHaveLength(5);
      expect(lines[id][accent][0]).toContain(as[accent].name);
      for (const line of lines[id][accent]) {
        expect(line.length).toBeLessThanOrEqual(90);
        expect(line).not.toMatch(/\b(nya|meow|purr|paws?ome|kids?)\b/i);
      }
    }
  });
});

describe("the villagers' answers", () => {
  const parents = { switches: { helper: true }, allows: () => true } as unknown as Parents;
  const env = { LLM_API_KEY: 'test', LLM_BASE_URL: 'https://models.invalid/v1', EFFECTS_DECIDERS: 'rules' };
  const model = (reply: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply }) } }] })));

  it('come from the model in character, two sentences and a tight cap', async () => {
    const fetched = model('Grand day for it. The barley is coming on. And a third sentence.');
    vi.stubGlobal('fetch', fetched);
    try {
      const answers = makeAnswers(folder(), parents, env);
      expect(await answers.answer('man', 'british', 'How are the crops?', true)).toEqual({ text: 'Grand day for it. The barley is coming on.', from: 'model' });
      const sent = JSON.parse(String((fetched.mock.calls[0] as unknown as [string, RequestInit])[1].body));
      expect(sent.max_tokens).toBeLessThanOrEqual(120);
      expect(sent.messages[0].content).toBe(system(CAST.find((c) => c.id === 'man')!, 'british'));
    } finally { vi.unstubAllGlobals(); }
  });

  it('never go to the model without a yes, or with words the checks refuse', async () => {
    const fetched = model('No.');
    vi.stubGlobal('fetch', fetched);
    try {
      const answers = makeAnswers(folder(), parents, env);
      expect((await answers.answer('girl', 'american', 'Hello', false)).from).toBe('written');
      expect((await answers.answer('girl', 'american', 'where do you live? my address is 12 Oak Street', true)).from).toBe('guard');
      expect((await makeAnswers(folder(), parents, { ...env, AGENT: 'stub' }).answer('girl', 'american', 'Hello', true)).from).toBe('written');
      expect(fetched).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it('know the cat people for what they are, without cat talk', () => {
    const asked = system(CATS[0]!, 'british');
    expect(asked).toMatch(/cat folk.*river and a forest/);
    expect(asked).toMatch(/no cat puns/);
    expect(system(CAST[0]!, 'british')).not.toMatch(/cat/i);
  });

  it('are kept short', () => {
    expect(trimReply('  One.   Two! Three? ')).toBe('One. Two!');
    expect(trimReply('word '.repeat(100)).length).toBeLessThanOrEqual(221);
  });
});

const python = ['python', 'python3'].find((p) => spawnSync(p, ['-c', 'pass']).status === 0);

describe.skipIf(!python)('the speech service', () => {
  let child: ChildProcess | undefined;
  afterAll(() => { child?.kill(); });

  it('listens on this computer only, and refuses paths and long text', async () => {
    const clips = folder();
    mkdirSync(join(clips, 'cache'));
    writeFileSync(join(clips, '102.wav'), 'not really sound');
    writeFileSync(join(clips, '102.txt'), 'Words.');
    child = spawn(python!, ['-u', resolve('scripts/villagers/speech.py'), '--clips', clips, '--cache', join(clips, 'cache')], { stdio: ['ignore', 'pipe', 'inherit'] });
    const port = await new Promise<string>((done, fail) => {
      child!.stdout!.on('data', (chunk) => { const found = /listening on (\d+)/.exec(String(chunk)); if (found) done(found[1]!); });
      child!.once('exit', () => fail(new Error('the service stopped')));
    });
    const url = `http://127.0.0.1:${port}`;
    expect(await (await fetch(`${url}/health`)).json()).toEqual({ ready: false, voices: ['102'] });
    for (const voice of ['../102', 'C:\\x', '/etc/passwd', 102]) expect((await post(`${url}/speak`, { voice, text: 'Hi' })).status).toBe(400);
    expect((await post(`${url}/speak`, { voice: '102', text: 'x'.repeat(MAX_SAID + 1) })).status).toBe(400);
    expect((await post(`${url}/speak`, { voice: '102', text: '  ' })).status).toBe(400);
    expect((await post(`${url}/speak`, { voice: '999', text: 'Hi' })).status).toBe(404);
    expect((await fetch(`${url}/speak`, { method: 'POST', body: '{"voice":"102","text":"Hi"}' })).status).toBe(400);
  });
});
