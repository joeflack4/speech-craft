/**
 * "Online worlds": the app's own server speaks to the web version for its page, so that both play in the same worlds.
 * It goes to one fixed address and asks a few fixed things. The invite code and the mark that says whose worlds are whose
 * stay here: they are never in an answer to the page, in a log or in an error.
 */
import { chmodSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { basename, dirname, join } from 'node:path';
import express, { type Express, type Request } from 'express';
import WebSocket from 'ws';
import { PROTOCOL, type DeletedWorld, type OnlineList, type OnlineState, type WorldInfo } from '@speech-craft/shared';
import { ME_COOKIE } from './access';
import { CODE_COOKIE } from './door';
import { pass, refuse } from './friends';
import { OFF, type Parents } from './parents';
import { WORLD_ID } from './worlds';

const ADDRESS = 'https://speech-craft-358109219573.us-central1.run.app';
/** It sleeps when nobody plays, and a new copy may first wait for the old one's saves. */
const WAKE_MS = 45_000;
/** Less than the page waits for one try at coming back (`TRY_MS` in net.ts), so that tries never overlap. */
const JOIN_MS = 8000;
/** The deleted worlds are asked for once it is awake, and the others don't wait for them. */
const DELETED_MS = 3000;
const MOST_BYTES = 128 * 1024;
const MOST_WORLDS = 300;
const BEAT_MS = 4000;
/** Not a word, and no answer to a ping, for this long: the line is dead. */
const SILENT_MS = 12_000;

export const SAY = {
  away: "The online game can't be reached just now. Try again in a little while.",
  code: 'Type the invite code first. The person who runs the online game has it.',
  changed: 'The invite code is not right any more. Ask the person who runs the online game for the new one.',
  old: 'The online game has a newer version. Get the update.',
  updating: 'The online game is being updated. Try again in a little while.',
  gone: 'That world is not here any more.',
  kept: "The code couldn't be removed from this computer. Try again.",
};

/** Where the web version is. Another address has to be a plain https one, or this computer, for tests. */
export function onlineAddress(env: NodeJS.ProcessEnv = process.env): string {
  const url = URL.parse(env.SPEECH_CRAFT_ONLINE_URL?.trim() || ADDRESS);
  const here = url?.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  if (!url || (url.protocol !== 'https:' && !here) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SPEECH_CRAFT_ONLINE_URL must be an https address with nothing after it.');
  }
  return url.origin;
}

/** Encrypts for this user of the computer. */
export interface SecretBox { seal(text: string): Promise<string>; open(sealed: string): Promise<string> }

interface Kept { code?: string; me?: string }
const CODE = /^[0-9A-Z]{8,40}$/;
const MARK = /^[0-9a-f]{32}$/;

interface Answer { status: number; body: unknown }
/** No answer, or none that this game gives. */
class Away extends Error {}

const field = (from: unknown, name: string): unknown => (from && typeof from === 'object' ? (from as Record<string, unknown>)[name] : undefined);
const text = (value: unknown, most: number): string => (typeof value === 'string' ? value.slice(0, most) : '');
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** Only what the page knows how to show. */
function readWorld(from: unknown): WorldInfo {
  const id = field(from, 'id');
  if (typeof id !== 'string' || !WORLD_ID.test(id)) throw new Away();
  const kind = field(from, 'kind');
  const by = text(field(from, 'by'), 24);
  return {
    id, name: text(field(from, 'name'), 60) || 'World', lastPlayed: count(field(from, 'lastPlayed')), players: Math.floor(count(field(from, 'players'))),
    kind: kind === 'made' || kind === 'mine' ? kind : 'other', ...(by ? { by } : {}),
  };
}
function readList<T>(from: unknown, read: (one: unknown) => T): T[] {
  if (!Array.isArray(from) || from.length > MOST_WORLDS) throw new Away();
  return from.map(read);
}
const readDeleted = (from: unknown): DeletedWorld => {
  const { id, name } = readWorld(from);
  return { id, name, deletedAt: count(field(from, 'deletedAt')) };
};

/** `box`: 'memory' writes nothing down. Without any, as when run from source, the file is only closed to other users. */
export interface OnlineOptions { address: string; file: string; parents: Parents; box?: SecretBox | 'memory' }
/** What a file that can't be opened is called once another takes its place. */
const ASIDE = '.unreadable-';

export class Online {
  private kept: Kept = {};
  /** The file is encrypted and couldn't be opened this time: it may still hold the mark that somebody's worlds are known by. */
  private shut = false;
  /** One write at a time, in the order they were asked for. */
  private writing: Promise<void> = Promise.resolve();
  /** How long the online game takes to answer, while somebody plays there. */
  private delay: number | null = null;

  private constructor(private readonly options: OnlineOptions) {}

  static async load(options: OnlineOptions): Promise<Online> {
    const online = new Online(options);
    try {
      const saved = JSON.parse(readFileSync(options.file, 'utf8'));
      let kept = saved;
      if (typeof saved?.sealed === 'string') {
        online.shut = true;
        kept = JSON.parse(await (options.box as SecretBox).open(saved.sealed));
        online.shut = false;
      }
      online.kept = { ...(CODE.test(kept?.code) ? { code: kept.code } : {}), ...(MARK.test(kept?.me) ? { me: kept.me } : {}) };
    } catch { /* None yet, or one that can't be read: the code is asked for again. */ }
    return online;
  }

  /** What the page may know. Contacts nothing. */
  state(): OnlineState { return { joined: !!this.kept.code, allowed: this.options.parents.switches.friends, delay: this.delay }; }

  /**
   * The mark stays when the code goes, so that somebody who comes back finds their own worlds. If it can't be written
   * down without the code, the file goes. False: the code is still in it, and still known.
   */
  async forget(): Promise<boolean> {
    // One that is on its way would bring the file back.
    await this.writing;
    const before = this.kept;
    this.kept = { me: before.me };
    const { file, box } = this.options;
    try {
      let written = false;
      if (box !== 'memory' && !this.shut) written = await this.write().then(() => true, () => false);
      if (!written) rmSync(file, { force: true });
      this.shut = false;
      // Those put aside hold a code too.
      for (const name of this.aside()) rmSync(join(dirname(file), name), { force: true });
      return true;
    } catch {
      this.kept = before;
      return false;
    }
  }

  private aside(): string[] {
    const { file } = this.options;
    try { return readdirSync(dirname(file)).filter((name) => name.startsWith(basename(file) + ASIDE)); } catch { return []; }
  }

  private async keep(next: Kept): Promise<void> {
    this.kept = next;
    if (this.options.box === 'memory') return;
    try { await this.write(); } catch { console.error('The invite code of the online game could not be saved.'); }
  }

  /** Writes down what is known by the time it is this write's turn. */
  private write(): Promise<void> {
    const { file, box } = this.options;
    const work = this.writing.then(async () => {
      const temporary = `${file}.tmp`;
      try {
        const words = JSON.stringify(this.kept);
        const saved = box && box !== 'memory' ? JSON.stringify({ sealed: await box.seal(words) }) : words;
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(temporary, saved, { mode: 0o600 });
        chmodSync(temporary, 0o600);
        if (this.shut) renameSync(file, `${file}${ASIDE}${Date.now()}`);
        this.shut = false;
        renameSync(temporary, file);
      } catch (err) {
        rmSync(temporary, { force: true });
        throw err;
      }
    });
    this.writing = work.catch(() => {});
    return work;
  }

  private cookies(): string {
    const { code, me } = this.kept;
    return [...(code ? [`${CODE_COOKIE}=${code}`] : []), ...(me ? [`${ME_COOKIE}=${me}`] : [])].join('; ');
  }

  /** The only way out over HTTP. `path` is one of those written in this file. */
  private async ask(method: string, path: string, body?: object, wait = WAKE_MS): Promise<Answer & { code?: string }> {
    let res: Response;
    let words = '';
    try {
      res = await fetch(this.options.address + path, {
        method, redirect: 'manual', signal: AbortSignal.timeout(wait),
        headers: { Cookie: this.cookies(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const decoder = new TextDecoder();
      let size = 0;
      for await (const part of res.body ?? []) {
        if ((size += part.length) > MOST_BYTES) throw new Away();
        words += decoder.decode(part, { stream: true });
      }
    } catch { throw new Away(); }
    let answer: unknown;
    try { answer = JSON.parse(words); } catch { throw new Away(); }
    // Not a redirect, nor the host's own page for a server that is not there.
    if (!(res.status >= 200 && res.status < 300) && !(res.status >= 400 && res.status <= 500 && text(field(answer, 'message'), 300))) throw new Away();
    const cookie = (name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1).split(';')[0] ?? '';
    const me = cookie(ME_COOKIE);
    if (!this.kept.me && MARK.test(me)) await this.keep({ ...this.kept, me });
    return { status: res.status, body: answer, code: cookie(CODE_COOKIE) };
  }

  private static ok({ status }: Answer): boolean { return status < 300; }
  /** A refusal goes to the page in the words of the online game, and nothing else of it. */
  private static said({ status, body }: Answer): Answer { return { status, body: { message: text(field(body, 'message'), 300) } }; }

  private async me(): Promise<{ needsCode: boolean; protocol?: number }> {
    const { body } = await this.ask('GET', '/api/me');
    const [needsCode, protocol] = [field(body, 'needsCode'), field(body, 'protocol')];
    if (typeof needsCode !== 'boolean') throw new Away();
    return { needsCode, ...(typeof protocol === 'number' ? { protocol } : {}) };
  }

  async enter(code: string): Promise<Answer> {
    const answer = await this.ask('POST', '/api/code', { code });
    if (!Online.ok(answer)) return Online.said(answer);
    if (!CODE.test(answer.code ?? '')) throw new Away();
    await this.keep({ ...this.kept, code: answer.code });
    return { status: 200, body: { ok: true } };
  }

  /** The worlds, unless the versions don't fit or the code is no longer right. */
  async list(): Promise<Answer> {
    const { needsCode, protocol } = await this.me();
    // A server from before it said so may still fit: then joining tells.
    if (protocol !== undefined && protocol !== PROTOCOL) return { status: 426, body: protocol > PROTOCOL ? { message: SAY.old, update: true } : { message: SAY.updating } };
    if (needsCode) return { status: 401, body: { message: SAY.changed } };
    const worlds = await this.ask('GET', '/api/worlds');
    if (!Online.ok(worlds)) return Online.said(worlds);
    const list: OnlineList = { worlds: readList(worlds.body, readWorld), deleted: [] };
    try {
      const deleted = await this.ask('GET', '/api/deleted-worlds', undefined, DELETED_MS);
      if (Online.ok(deleted)) list.deleted = readList(deleted.body, readDeleted);
    } catch { /* The worlds are worth showing without them. */ }
    return { status: 200, body: list };
  }

  /** `world`: the answer is one. */
  async change(method: 'POST' | 'DELETE', path: string, body?: object, world = false): Promise<Answer> {
    const answer = await this.ask(method, path, body);
    return Online.ok(answer) ? { status: answer.status, body: world ? readWorld(answer.body) : { ok: true } } : Online.said(answer);
  }

  /** Plays there: the page's messages go on, as to a friend's game. */
  join(page: WebSocket): void {
    const { parents, address } = this.options;
    if (!parents.switches.friends) { refuse(page, OFF.friends); return; }
    if (!this.kept.code) { refuse(page, SAY.code); return; }
    const there = new WebSocket(`${address.replace(/^http/, 'ws')}/ws`, { headers: { Cookie: this.cookies() }, handshakeTimeout: JOIN_MS, followRedirects: false, maxPayload: 64 * 1024 * 1024 });
    this.listen(there);
    pass(page, there, parents, {
      // Nothing said: the page, if it was in, tries again by itself, as on the web.
      unreachable: () => undefined,
      resumes: true,
      // It would load the page again, which is the app's own and stays the same.
      ends: (raw) => (/^\{"type":"reload"\}$/.test(raw) ? this.whichIsOld() : undefined),
    });
  }

  private async whichIsOld(): Promise<string> {
    try { return ((await this.me()).protocol ?? 0) > PROTOCOL ? SAY.old : SAY.updating; } catch { return SAY.updating; }
  }

  /** The page only sees our own line, which never dies: this ends the visit when the far one has, so that the page comes back. */
  private listen(there: WebSocket): void {
    let heard = Date.now();
    let sent = 0;
    const beat = setInterval(() => {
      if (there.readyState !== there.OPEN) return;
      if (Date.now() - heard > SILENT_MS) { there.terminate(); return; }
      if (sent) return;
      sent = performance.now();
      there.ping();
    }, BEAT_MS);
    there.on('open', () => { heard = Date.now(); });
    there.on('message', () => { heard = Date.now(); });
    there.on('pong', () => { heard = Date.now(); this.delay = Math.round(performance.now() - sent); sent = 0; });
    there.on('close', () => { clearInterval(beat); this.delay = null; });
  }
}

/** What the page may ask of the online game: these, and nothing else. */
export function onlineRoutes(app: Express, online: Online, isOwner: (req: IncomingMessage) => boolean): void {
  app.use('/api/online', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // A browser says when another site asks, also for a picture or a link, which come without an Origin.
    const site = req.headers['sec-fetch-site'];
    if (!isOwner(req) || (site !== undefined && site !== 'same-origin')) res.status(403).json({ message: 'Only the player on this computer can do this.' });
    else next();
  }, express.json({ limit: '2kb' }));

  /** `open`: without a code. Nothing is contacted when a switch or the missing code says no. */
  const ask = (work: (req: Request) => Promise<Answer>, open = false): express.RequestHandler => async (req, res) => {
    const { allowed, joined } = online.state();
    if (!allowed) { res.status(403).json({ message: OFF.friends }); return; }
    if (!open && !joined) { res.status(401).json({ message: SAY.code }); return; }
    if (req.params.id !== undefined && !WORLD_ID.test(String(req.params.id))) { res.status(404).json({ message: SAY.gone }); return; }
    try {
      const { status, body } = await work(req);
      res.status(status).json(body);
    } catch { res.status(504).json({ message: SAY.away }); }
  };

  app.get('/api/online', (_req, res) => { res.json(online.state()); });
  app.post('/api/online/code', ask((req) => online.enter(text(req.body?.code, 60)), true));
  app.delete('/api/online/code', (_req, res) => { void online.forget().then((gone) => { if (gone) res.json({ ok: true }); else res.status(500).json({ message: SAY.kept }); }); });
  app.get('/api/online/worlds', ask(() => online.list()));
  app.post('/api/online/worlds', ask(({ body }) => online.change('POST', '/api/worlds', {
    name: text(body?.name, 100), by: text(body?.by, 100), mode: body?.mode === 'survival' ? 'survival' : 'creative', keepBag: body?.keepBag !== false,
  }, true)));
  app.post('/api/online/worlds/:id/rename', ask((req) => online.change('POST', `/api/worlds/${req.params.id}/rename`, { name: text(req.body?.name, 100) }, true)));
  app.delete('/api/online/worlds/:id', ask((req) => online.change('DELETE', `/api/worlds/${req.params.id}`)));
  app.post('/api/online/deleted-worlds/:id/restore', ask((req) => online.change('POST', `/api/deleted-worlds/${req.params.id}/restore`, {}, true)));
  app.delete('/api/online/deleted-worlds/:id', ask((req) => online.change('DELETE', `/api/deleted-worlds/${req.params.id}`)));
}
