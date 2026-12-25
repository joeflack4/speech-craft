import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { checkText } from '@speech-craft/effects';
import { CATALOGUE, SWITCHES, type Agent, type ClientMessage, type ParentsInfo, type ServerMessage, type Switches, type TurnInput } from '@speech-craft/shared';
import { makeHelper } from '../src/agent';
import { Parents, VisitFilter, receivers } from '../src/parents';
import { startServer } from '../src/server';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-parents-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };

/** Notes what it is asked, and repeats it. */
function echo(name: string) {
  const heard: TurnInput[] = [];
  const agent: Agent = { handle: async (input) => { heard.push(input); return { calls: [], reply: `${name}: ${input.text}`, emote: 'happy', trace: [] }; } };
  return { agent, heard };
}

async function start() {
  const online = echo('online');
  const offline = echo('offline');
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir: folder(), agent: online.agent, offlineAgent: offline.agent });
  ends.push(() => server.close());
  const base = `http://127.0.0.1:${server.port}`;
  const change = async (patch: Partial<Switches>): Promise<ParentsInfo> => (await fetch(`${base}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })).json() as Promise<ParentsInfo>;
  // The grown-up at the host's computer has read the notice and agreed.
  await fetch(`${base}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"agreed":{"yes":true,"to":"a model"}}' });
  return { server, base, change, online, offline };
}

async function join1(port: number, name: string, { path = '/ws', headers = {} } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers });
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
  send({ type: 'hello', name });
  const wait = async (match: (m: ServerMessage) => boolean) => {
    for (let i = 0; i < 300; i++) { const found = got.find(match); if (found) return found; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error(`${name} did not get it. Got: ${got.map((m) => m.type)}`);
  };
  const ask = (text: string, more = {}) => {
    send({ type: 'agent_request', text, view: { pos: [0, 40, 0], yaw: 0, pitch: 0 }, ...more });
    return wait((m) => m.type === 'agent_event' && m.stage === 'result' && m.reply.endsWith(text));
  };
  return { ws, got, send, wait, ask };
}

describe('what may reach a model', () => {
  it('nothing without a yes, nor with the helper switched off', async () => {
    const { server, change, online, offline } = await start();
    const a = await join1(server.port, 'Ana');
    expect(await a.wait((m) => m.type === 'welcome')).toMatchObject({ safety: { online: ['a model'], chat: true } });
    await a.ask('one');
    expect([online.heard.length, offline.heard.length]).toEqual([0, 1]);
    await a.ask('two', { online: true });
    expect(online.heard).toHaveLength(1);
    expect((await change({ helper: false })).switches.helper).toBe(false);
    expect(await a.wait((m) => m.type === 'safety')).toMatchObject({ safety: { online: [] } });
    await a.ask('three', { online: true });
    expect([online.heard.length, offline.heard.length]).toEqual([1, 2]);
  });
  it('and not with a later message either', async () => {
    const { server, online, offline } = await start();
    const a = await join1(server.port, 'Ana');
    const b = await join1(server.port, 'Ben');
    await a.ask('kept here');
    await b.ask('sent', { online: true });
    await b.ask('sent too', { online: true });
    await b.ask('attack', { online: true });
    expect(JSON.stringify(online.heard[2]!.context)).toContain('another player');
    expect(JSON.stringify(online.heard[2]!.context)).not.toContain('Ana');
    expect(online.heard[1]!.history.map((h) => h.text)).toEqual(['sent', 'online: sent']);
    await a.ask('kept again');
    expect(offline.heard[1]!.history.map((h) => h.text)).toContain('kept here');
  });
});

describe('the switches on the server', () => {
  it('chat off: nobody reads what others type, to Pip or to each other', async () => {
    const { server, change, online } = await start();
    const a = await join1(server.port, 'Ana');
    const b = await join1(server.port, 'Ben');
    await change({ chat: false });
    a.send({ type: 'chat', text: 'hello Ben' });
    expect(await a.wait((m) => m.type === 'chat' && m.role === 'system' && /switched off/.test(m.text))).toBeTruthy();
    await a.ask('tell Ben hello', { online: true });
    await b.ask('what did Ana say', { online: true });
    expect(JSON.stringify(b.got)).not.toContain('hello');
    expect(JSON.stringify(online.heard[1]!.history)).not.toContain('hello');
  });
  it('friends off: no inviting, joining or playing from another computer', async () => {
    const { server, base, change } = await start();
    const headers = { Host: 'my-pc:8080', Cookie: `speech-craft-code=${server.code.replace(/-/g, '')}` };
    const far = await join1(server.port, 'Far', { headers });
    const near = await join1(server.port, 'Near');
    await near.wait((m) => m.type === 'welcome');
    const gone = new Promise((resolve) => far.ws.once('close', resolve));
    await change({ friends: false });
    await gone;
    expect(near.ws.readyState).toBe(WebSocket.OPEN);
    const invite = await fetch(`${base}/api/friends`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"world":"main"}' });
    expect(invite.status).toBe(403);
    for (const other of [{ headers }, { path: '/join?code=AAAA-AAAA-AAAA' }]) {
      const refused = await join1(server.port, 'Again', other);
      expect(await refused.wait((m) => m.type === 'error')).toMatchObject({ message: expect.stringMatching(/switched off/) });
      expect(refused.got.some((m) => m.type === 'welcome')).toBe(false);
    }
  });
  it('voice off: no recording is taken', async () => {
    const { base, change } = await start();
    await change({ voice: false });
    const res = await fetch(`${base}/api/stt`, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: 'x' });
    expect([403, 501]).toContain(res.status); // 501 where whisper isn't set up.
  });
  it('can only be changed on the computer itself', async () => {
    const { server, base } = await start();
    const put = (headers: Record<string, string>) => new Promise<number>((resolve, reject) => {
      const req = request(`${base}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers } }, (res) => { res.resume(); resolve(res.statusCode!); });
      req.on('error', reject);
      req.end('{"chat":false}');
    });
    expect(await put({ Host: 'my-pc:8080' })).toBe(403);
    expect(await put({ Origin: 'https://example.com' })).toBe(403);
    expect(await (await fetch(`${base}/api/parents`)).json()).toMatchObject({ switches: SWITCHES, canChange: true });
    expect(await put({ Origin: `http://127.0.0.1:${server.port}` })).toBe(200);
  });
});

describe('the yes of the computer that hosts', () => {
  const guest = (server: { code: string }) => ({ headers: { Host: 'my-pc:8080', Cookie: `speech-craft-code=${server.code.replace(/-/g, '')}` } });

  /** A server with the real helper, keys from `env`, and every request to a model noted instead of sent. */
  async function host(dir: string, env: Record<string, string>) {
    const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir: dir, env: { HF_TOKEN_PATH: 'nowhere', ...env } });
    let open = true;
    const close = async () => { if (open) { open = false; await server.close(); } };
    ends.push(close);
    const base = `http://127.0.0.1:${server.port}`;
    const info = async () => (await fetch(`${base}/api/parents`)).json() as Promise<ParentsInfo>;
    const say = async (yes: boolean) => {
      const to = (await info()).online.join('; ');
      await fetch(`${base}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agreed: { yes, to } }) });
    };
    return { server, base, info, say, close };
  }

  /** What would have gone out. The answer is an error, so the helper goes on without the model. */
  function models() {
    const sent: { url: string; key: string | null }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:')) return real(input, init);
      sent.push({ url, key: new Headers(init?.headers).get('authorization') });
      return Promise.resolve(new Response('', { status: 500 }));
    };
    ends.push(() => { globalThis.fetch = real; });
    return sent;
  }

  const askOnline = async (player: Awaited<ReturnType<typeof join1>>) => {
    const before = player.got.length;
    player.send({ type: 'agent_request', text: 'make it night', view: { pos: [0, 40, 0], yaw: 0, pitch: 0 }, online: true });
    await player.wait((m) => player.got.indexOf(m) >= before && m.type === 'agent_event' && m.stage === 'result');
  };

  it('a guest uses the keys only after it, not after a no, and not for somebody new', async () => {
    const sent = models();
    const dir = folder();
    const first = await host(dir, { TYPESAFE_API_KEY: 'test-key-1' });
    const far = await join1(first.server.port, 'Far', guest(first.server));
    await askOnline(far);
    expect(sent).toEqual([]);
    await first.say(true);
    await askOnline(far);
    // The key that was passed to the server is the one the helper uses.
    expect(sent[0]).toEqual({ url: expect.stringContaining('typesafe'), key: 'Bearer test-key-1' });
    await first.say(false);
    sent.length = 0;
    await askOnline(far);
    expect(sent).toEqual([]);
    await first.say(true);
    await first.close();

    // The same folder, and now Hugging Face gets the words as well.
    const next = await host(dir, { TYPESAFE_API_KEY: 'test-key-1', HF_TOKEN: 'test-key-2' });
    expect((await next.info()).agreed).toMatchObject({ yes: true });
    const again = await join1(next.server.port, 'Far', guest(next.server));
    await askOnline(again);
    expect(sent).toEqual([]);
    await next.say(true);
    await askOnline(again);
    expect(sent.length).toBeGreaterThan(0);
  });

  it('is told only by the computer itself, and only its own pages read it', async () => {
    const { base, say } = await host(folder(), { TYPESAFE_API_KEY: 'test-key-1' });
    const from = (method: string, headers: Record<string, string>) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request(`${base}/api/parents`, { method, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => resolve({ status: res.statusCode!, body }));
      });
      req.on('error', reject);
      req.end(method === 'PUT' ? '{"agreed":{"yes":true,"to":"x"}}' : undefined);
    });
    expect((await from('PUT', { Host: 'my-pc:8080' })).status).toBe(403);
    expect((await from('PUT', { Origin: 'https://example.com' })).status).toBe(403);
    await say(true);
    expect((await from('GET', {})).body).toContain('"agreed"');
    expect((await from('GET', { Host: 'my-pc:8080' })).body).not.toContain('"agreed"');
  });

  it('is kept with the switches, and lost with a damaged file', () => {
    const dir = folder();
    const parents = new Parents(dir);
    parents.change({ agreed: { yes: true, to: 'A; B' } });
    parents.change({ chat: false, agreed: { yes: 'yes' } });
    const read = new Parents(dir);
    expect([read.allows(['A', 'B']), read.allows(['A']), read.allows(['A', 'B', 'C']), read.allows([])]).toEqual([true, false, false, false]);
    writeFileSync(join(dir, 'parents.json'), '{"agreed":');
    expect(new Parents(dir).allows(['A', 'B'])).toBe(false);
  });
});

describe('parents.json', () => {
  it('is kept, takes only what it knows, and is careful when damaged', () => {
    const dir = folder();
    new Parents(dir).change({ chat: false, helper: 'no', extra: true });
    expect(new Parents(dir).switches).toEqual({ ...SWITCHES, chat: false });
    writeFileSync(join(dir, 'parents.json'), '{"chat":');
    expect(new Parents(dir).switches).toEqual({ helper: false, voice: false, chat: false, friends: false });
  });
});

describe("in a friend's world", () => {
  const welcome = JSON.stringify({ type: 'welcome', id: 'p2', name: 'Ana', safety: { online: ['A'], chat: true } });
  const request1 = { type: 'agent_request', text: 'hi', online: true };
  it('our own switches count', () => {
    const parents = new Parents(folder());
    const filter = new VisitFilter(parents);
    expect(filter.in(welcome)).toContain('"online":["A"]');
    expect(filter.out(JSON.stringify(request1))).toEqual({ send: JSON.stringify(request1) });
    parents.change({ helper: false, chat: false });
    expect(JSON.parse(filter.in(welcome)!).safety).toEqual({ online: [], chat: false });
    expect(JSON.parse(filter.out(JSON.stringify(request1)).send!)).toMatchObject({ online: false, quiet: true });
    expect(filter.out(JSON.stringify({ type: 'chat', text: 'hi' }))).toMatchObject({ answer: { role: 'system' } });
    const said = (from: string) => JSON.stringify({ type: 'chat', role: 'user', from, text: 'hi' });
    expect(filter.in(said('Ben'))).toBeNull();
    expect(filter.in(said('Ana'))).toBe(said('Ana'));
    const answer = (requesterId: string) => JSON.stringify({ type: 'agent_event', stage: 'result', requesterId, reply: 'hi' });
    expect(filter.in(answer('p1'))).toBeNull();
    expect(filter.in(answer('p2'))).toBe(answer('p2'));
  });
});

describe('the word lists', () => {
  it('let through everything that Pip offers to do', () => {
    for (const { examples } of CATALOGUE) for (const example of examples) expect([example, checkText(example)]).toEqual([example, null]);
  });
});

describe('who gets the words', () => {
  it('is worked out from the keys', async () => {
    const none = { HF_TOKEN_PATH: 'nowhere' };
    expect((await makeHelper(undefined, none)).online).toEqual([]);
    expect((await makeHelper(undefined, { ...none, AGENT: 'stub', TYPESAFE_API_KEY: 'k' })).online).toEqual([]);
    const { online } = await makeHelper(undefined, { ...none, TYPESAFE_API_KEY: 'k', HF_TOKEN: 'k' });
    expect(online).toEqual([expect.stringMatching(/^TypeSafe/), expect.stringMatching(/^Hugging Face.*fireworks/)]);
    expect((await makeHelper(undefined, { ...none, TYPESAFE_API_KEY: 'k' })).online).toHaveLength(1);
    expect(receivers(['llm'], { model: 'm' }, { LLM_BASE_URL: 'https://models.example.org/v1' })).toEqual(['models.example.org']);
  });
  it('the offline helper asks nobody', async () => {
    const { offline } = await makeHelper(undefined, { HF_TOKEN_PATH: 'nowhere', TYPESAFE_API_KEY: 'k', HF_TOKEN: 'k' });
    const real = globalThis.fetch;
    globalThis.fetch = () => { throw new Error('sent something'); };
    ends.push(() => { globalThis.fetch = real; });
    const result = await offline.handle({ text: 'make it night', speaker: 'Ana', history: [], context: { summary: '', candidates: [] } });
    expect(result.calls).toMatchObject([{ action: 'set_time' }]);
    expect(JSON.stringify(result.trace)).not.toContain('"jev"');
  });
});
