/** The web routes: the page and its files, codes, worlds, the grown-up switches, friends, and speech to text. */
import { existsSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import express, { type Express } from 'express';
import { MAX_TEXT, PROTOCOL, type WorldInfo } from '@speech-craft/shared';
import type { Access } from './access';
import type { Helper, Moderate } from './agent';
import { CODE_PLEASE, CODE_WAIT } from './connection';
import type { BrowserCode } from './door';
import { villagerRoom, villagerRoomRoutes } from './features/villager-room';
import type { HostingHooks } from './hosting';
import { onlineRoutes, type Online } from './online';
import { OFF, parentRoutes, type Parents } from './parents';
import type { Party } from './party';
import type { PipStatus } from './pip-turn';
import type { Pulse } from './pulse';
import type { Rooms } from './rooms';
import type { Settings } from './settings';
import { turnAway } from './sockets';
import { sttConfig, sweepRecordings, transcribe } from './stt';
import { worldRoutes } from './world-admin';
import { MAX_OWN_WORLDS, MAX_WORLDS, type KeptWorld, type Worlds } from './worlds';


const CODE_WRONG = "That code isn't right. Ask the person who runs the game.";
const OWNER_WRONG = "That owner code isn't right.";

export interface RouteDeps {
  settings: Settings;
  rooms: Rooms;
  worlds: Worlds;
  parents: Parents;
  access: Access;
  browserCode: BrowserCode;
  helper: Helper;
  pip: PipStatus;
  party: Party;
  moderate: Moderate;
  hooks: HostingHooks;
  pulse: Pulse;
  /** The way to the online worlds. Not at a host. */
  online?: Online;
  /** Where the built page is, if it is. */
  clientDir?: string;
  /** A new invite code for browsers. */
  changeCode(): void;
  dataDir: string;
  env: NodeJS.ProcessEnv;
}

export function makeRoutes({ settings, rooms, worlds, parents, access, browserCode, helper, pip, party, moderate, hooks, online, pulse, clientDir, changeCode, dataDir, env }: RouteDeps): Express {
  const isOwner = (req: IncomingMessage) => access.isOwner(req);
  let sttRunning = 0;
  void sweepRecordings();
  /** The owner, or one that has the code. */
  const needsCode: express.RequestHandler = (req, res, next) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    const may = access.mayEnter(req);
    if (may === 'ok') next();
    else res.status(may === 'wait' ? 429 : may === 'off' ? 403 : 401).json({ message: may === 'off' ? OFF.friendsHere : may === 'wait' ? CODE_WAIT : CODE_PLEASE });
  };

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    if (settings.hosted) res.set('Strict-Transport-Security', 'max-age=31536000');
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    next();
  });
  // At a host, anybody can ask: only the owner is told more than that it runs.
  // What these write is copied away, where the saves are backed up.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && /^\/api\/(worlds|deleted-worlds|parents)\b/.test(req.path)) res.on('finish', () => hooks.saved?.());
    next();
  });
  app.get('/api/health', (req, res) => { res.json(settings.hosted && !isOwner(req) ? { ok: true } : { ok: true, players: rooms.count(), stt: sttConfig() !== null, agent: helper.kind, deciders: helper.deciders, ...pulse.report() }); });
  app.post('/api/code', express.json({ limit: '1kb' }), (req, res) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    const given = typeof req.body?.code === 'string' ? req.body.code.slice(0, 60) : '';
    const { may, cookie } = access.typedCode(given);
    if (may === 'off') { res.status(403).json({ message: OFF.friendsHere }); return; }
    if (!cookie) { res.status(may === 'wait' ? 429 : 401).json({ message: may === 'wait' ? CODE_WAIT : CODE_WRONG }); return; }
    res.set('Set-Cookie', cookie).json({ ok: true });
  });
  app.get('/api/me', (req, res) => { res.set('Cache-Control', 'no-store').json({ ...access.me(req), protocol: PROTOCOL }); });
  // The owner code, where there is one: at a host.
  app.post('/api/owner', express.json({ limit: '1kb' }), (req, res) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    const { may, cookie } = access.typedOwnerCode(typeof req.body?.code === 'string' ? req.body.code.slice(0, 200) : '');
    if (cookie) res.set('Set-Cookie', cookie).json({ ok: true });
    else if (may === 'none') res.status(404).json({ message: 'There is no owner code here.' });
    else res.status(may === 'wait' ? 429 : 401).json({ message: may === 'wait' ? CODE_WAIT : OWNER_WRONG });
  });
  app.delete('/api/owner', (req, res) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    res.set('Set-Cookie', access.forgetOwner).json({ ok: true });
  });
  /** Whose a world is, for the one who asks. One that nobody made came with the game; on somebody's own computer that makes it the owner's. */
  const kindOf = (world: KeptWorld, mark: string, owner: boolean): NonNullable<WorldInfo['kind']> =>
    (world.maker ? (world.maker === mark ? 'mine' : 'other') : settings.hosted ? 'made' : owner ? 'mine' : 'other');
  /** What a page is told of a world: never the maker's mark. */
  const shown = ({ maker: _maker, ...world }: KeptWorld, mark: string, owner: boolean): WorldInfo =>
    ({ ...world, kind: kindOf({ ...world, maker: _maker }, mark, owner), players: rooms.get(world.id)?.players.size ?? 0 });
  /** This browser's mark, with its cookie set if it had none. */
  const whose = (req: IncomingMessage, res: express.Response) => {
    const { mark, cookie } = access.browser(req);
    if (cookie) res.append('Set-Cookie', cookie);
    return mark;
  };
  app.get('/api/worlds', needsCode, (req, res) => {
    const mark = whose(req, res);
    const owner = isOwner(req);
    res.set('Cache-Control', 'no-store').json(worlds.list().map((w) => shown(w, mark, owner)));
  });
  app.post('/api/worlds', needsCode, express.json({ limit: '2kb' }), (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (moderate(name)) { res.status(400).json({ message: 'Please pick a different name.' }); return; }
    if (worlds.list().length >= MAX_WORLDS) { res.status(409).json({ message: `There is only room for ${MAX_WORLDS} worlds.` }); return; }
    const mark = whose(req, res);
    // At a host the worlds are shared by everybody with the code, so one browser can't fill the list.
    if (settings.hosted && worlds.list().filter((w) => w.maker === mark).length >= MAX_OWN_WORLDS) { res.status(409).json({ message: `You can make ${MAX_OWN_WORLDS} worlds here. Delete one of yours first.` }); return; }
    const by = typeof req.body?.by === 'string' && !moderate(req.body.by) ? req.body.by : '';
    try {
      res.status(201).json(shown(worlds.create(name, undefined, req.body?.mode === 'survival' ? 'survival' : 'creative', req.body?.keepBag !== false, { mark, name: by }), mark, isOwner(req)));
    } catch (err) {
      console.error('could not make a world:', err);
      res.status(500).json({ message: "The new world couldn't be saved." });
    }
  });
  if (online) onlineRoutes(app, online, isOwner);
  worldRoutes(app, worlds, {
    isOwner,
    mayAsk: (req) => access.sameOrigin(req) && access.mayEnter(req) === 'ok',
    made: (req, world) => !!world.maker && world.maker === access.browser(req).mark,
    moderate,
    shut: (id) => rooms.shut(id),
    // Only its maker names a world, and whoever sits at the computer that runs the game. One that came with a hosted game keeps its name.
    mayRename: (req, world) => access.sameOrigin(req) && access.mayEnter(req) === 'ok' && ((!settings.hosted && isOwner(req)) || kindOf(world, access.browser(req).mark, isOwner(req)) === 'mine'),
    shown: (req, world) => shown(world, access.browser(req).mark, isOwner(req)),
  });
  app.get('/api/pip-usage', (req, res) => {
    if (!isOwner(req)) { res.status(403).json({ message: 'Only the host can see this.' }); return; }
    res.set('Cache-Control', 'no-store').json(helper.health?.usage() ?? null);
  });
  app.use('/api/friends', (req, res, next) => { if (isOwner(req)) next(); else res.status(403).json({ message: 'Only the host can do this.' }); });
  app.get('/api/friends', (req, res) => { res.set('Cache-Control', 'no-store').json(party.hosting(req)); });
  parentRoutes(app, parents, helper.online, isOwner, () => {
    for (const room of rooms.all()) {
      rooms.broadcast(room, { type: 'safety', safety: pip.safety() });
      if (!parents.switches.friends) for (const p of room.players.values()) if (p.away) turnAway(p.ws, OFF.friendsHere);
    }
    if (!parents.switches.friends) {
      party.uninvite();
      for (const end of [...parents.visits]) end();
    }
    pip.tell();
  });
  app.post('/api/friends', express.json({ limit: '2kb' }), async (req, res) => {
    if (!parents.switches.friends) { res.status(403).json({ message: OFF.friends }); return; }
    // No other port is reachable at a host. Friends use the link and the invite code.
    if (settings.hosted) { res.status(404).json({ message: 'Here, friends open the link and type the invite code.' }); return; }
    const room = rooms.get(String(req.body?.world));
    if (!room?.players.size) { res.status(404).json({ message: 'Open the world first.' }); return; }
    try {
      await party.invite(room);
      res.json(party.hosting(req));
    } catch (err) {
      console.error('could not open the world to friends:', err);
      res.status(500).json({ message: "Couldn't open your world to the network." });
    }
  });
  app.delete('/api/friends', (req, res) => { party.uninvite(); res.json(party.hosting(req)); });
  app.post('/api/friends/code', (req, res) => {
    if (browserCode.fixed) { res.status(409).json({ message: 'The invite code is set where the game is hosted. Change it there.' }); return; }
    changeCode();
    res.json(party.hosting(req));
  });
  app.post('/api/stt', needsCode, express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '8mb' }), async (req, res) => {
    const cfg = sttConfig();
    if (!cfg) { res.status(501).json({ error: 'stt_not_configured', message: 'Local speech-to-text is not set up on this server.' }); return; }
    if (!access.sameOrigin(req)) { res.status(403).json({ error: 'forbidden' }); return; }
    if (!Buffer.isBuffer(req.body) || !req.body.length) { res.status(400).json({ error: 'no_audio' }); return; }
    if (!parents.switches.voice) { res.status(403).json({ error: 'voice_off', message: OFF.voice }); return; }
    if (sttRunning >= 2) { res.status(429).json({ error: 'busy', message: 'Still listening to someone else. Try again.' }); return; }
    sttRunning++;
    try {
      res.json({ text: (await transcribe(req.body, cfg, req.socket.remoteAddress)).slice(0, MAX_TEXT) });
    } catch (err) {
      console.error('stt failed:', (err as Error).message);
      res.status(500).json({ error: 'stt_failed', message: "I couldn't understand that recording." });
    } finally {
      sttRunning--;
    }
  });
  if (villagerRoom.on) {
    villagerRoomRoutes(app, { dataDir, parents, env, guard: (req, res, next) => (isOwner(req) && access.sameOrigin(req) ? next() : void res.status(403).json({ message: 'Not allowed.' })) });
  }
  if (clientDir && existsSync(join(clientDir, 'index.html'))) {
    app.use(express.static(clientDir, {
      // The page is always fetched anew, so that a new version is seen. Its files have their contents in their names.
      setHeaders: (res, path) => {
        if (/[\\/]assets[\\/]/.test(path)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        else if (path.endsWith('.html')) res.set('Cache-Control', 'no-store');
      },
    }));
  }
  // Without this, a mistake in a request is answered with the program's insides.
  app.use((err: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ message: "That didn't work." });
  });
  return app;
}
