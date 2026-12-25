import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { Duplex } from 'node:stream';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_TEXT, PIP_WORDS, PROTOCOL, findSpawn, freshVitals, guestPatch, parseClientMessage, thinkingFrom,
  type Agent, type ClientMessage, type Decision, type Hosting, type PipState, type PlayerInfo, type Safety, type ServerMessage, type ThinkingOptions, type TurnInput, type TurnResult, type Vec3,
} from '@speech-craft/shared';
import { makeAccess } from './access';
import { PERSONA, loadModeration, makeHelper, type Helper } from './agent';
import { carryOut } from './carry-out';
import { useNameCheck } from './features/animals';
import type { PipHealth } from './pip-health';
import { fixesFor } from './build-limits';
import { FULL, blockFull } from './caps';
import { buildContext } from './context';
import { AskLimit, BrowserCode, Guesses, browserAddresses, messageLimit, onlyHere } from './door';
import { findPlace, placeQuestion } from './features/find';
import { pipTurn } from './features/pip';
import { FRIEND_PORTS, decodeInvite, encodeInvite, inviteCodes, newKey, relay } from './friends';
import './features';
import { Game, TICK, isHost, type GamePlayer } from './game';
import { bagOf, countItems, remembered } from './inventory';
import { limitsFor } from './limits';
import { OFF, Parents, parentRoutes } from './parents';
import { turnMemory } from './pip-memory';
import { answerByWord, askFirst, dropPreview } from './preview';
import { recipeAnswer } from './recipe-help';
import { FULL_WORDS, readSettings } from './settings';
import type { GameState } from './state';
import { sttConfig, transcribe } from './stt';
import { worldRoutes } from './world-admin';
import { MAIN_WORLD, MAX_WORLDS, Worlds } from './worlds';

export interface ServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  clientDir?: string;
  seed?: number;
  agent?: Agent;
  /** Where the helper's keys, the kind of access and the limits come from. By default the process's variables. */
  env?: NodeJS.ProcessEnv;
  /** The helper for those whose words may not go to a model. By default `agent`. */
  offlineAgent?: Agent;
  /** The daily limits to watch for a given `agent`. */
  health?: PipHealth;
  /** Where "Invite friends" listens. Tests use 127.0.0.1. */
  friendsHost?: string;
  /** How often each connection is asked whether it is still there. */
  pingMs?: number;
}

interface Player extends GamePlayer {
  ws: WebSocket;
  /** Whose memory the helper uses for "it". */
  session: string;
  agentBusy: boolean;
  /** The address of another computer, or undefined for this one. */
  from?: string;
  budget: number;
  budgetAt: number;
  hasState: boolean;
  away: boolean;
  /** The host ended this visit. */
  removed?: boolean;
  /** When they were last told the world is full. */
  toldFull?: number;
}

/** What was said to Pip and back. */
interface Said {
  role: 'user' | 'agent';
  speaker: string;
  text: string;
  /** May go to a model with later messages: it did already. */
  online: boolean;
  /** Not for other players: only the one with this id gets it as context. */
  only?: string;
}

/** A world that is open right now: its state and who is in it. */
interface Room {
  id: string;
  state: GameState;
  game: Game;
  spawn: Vec3;
  players: Map<string, Player>;
  history: Said[];
  /** Helper requests still running. */
  working: number;
  /** The last save didn't work, and who has been told. */
  unsaved?: Set<Player>;
}

const AGENT_TIMEOUT = 60_000;
/** Time for the helper to turn and look before the world changes. */
const LOOK_MS = 600;
const HIDDEN = "(Pip hid a message. Let's keep it friendly!)";
/** From other computers, together and from one address. The host's own computer has no limit. */
const MAX_CONNECTIONS = 64;
const PER_ADDRESS = 16;
/** How long one that is turned away has to go. */
const TURNED_AWAY_MS = 1000;
const PING_MS = 30_000;
/** A connection that says nothing for this long is closed. */
const HELLO_MS = 20_000;
/** Somebody this far behind on what was sent to them is let go. */
const MAX_WAITING = 128 * 1024 * 1024;
/** Names that mean something else to the code. */
const RESERVED = /^(__proto__|constructor|prototype)$/i;
const CODE_PLEASE = 'Type the invite code first. Ask the person who runs the game for it.';
const CODE_WRONG = "That code isn't right. Ask the person who runs the game.";
const OWNER_WRONG = "That owner code isn't right.";
const CODE_WAIT = 'Too many wrong codes. Wait a minute, then try again.';
const BUSY = 'Too many are connected just now. Try again in a minute.';
const ELSEWHERE = 'You joined again from somewhere else, so this window has stopped.';
const NOT_SAVED = "I can't save your world just now. Keep the game open, and ask a grown-up to check that the computer has room.";
const SAVED_AGAIN = 'Your world is saved again.';

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('agent timed out')), AGENT_TIMEOUT); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function rejectUpgrade(socket: Duplex, status: string): void {
  socket.on('error', () => {});
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export async function startServer(options: ServerOptions = {}) {
  const dataDir = options.dataDir ?? 'data';
  const settings = readSettings(options.env);
  const worlds = new Worlds(dataDir, options.seed ?? 1337);
  const rooms = new Map<string, Room>();
  const helper: Helper = options.agent ? { agent: options.agent, offline: options.offlineAgent ?? options.agent, online: options.offlineAgent ? ['a model'] : [], kind: 'custom', deciders: [], health: options.health } : await makeHelper(dataDir, options.env);
  const parents = new Parents(dataDir);
  const safety = (): Safety => ({ online: parents.switches.helper ? helper.online : [], chat: parents.switches.chat });
  const pipState = (): PipState => (parents.switches.helper && helper.health ? helper.health.state() : { mode: 'full' });
  let pipTold = JSON.stringify(pipState());
  /** Tells everyone when Pip's models come or go. */
  const tellPip = () => {
    const now = JSON.stringify(pipState());
    if (now === pipTold) return;
    pipTold = now;
    for (const room of rooms.values()) room.game.tell('pip:state', pipState());
  };
  const moderate = await loadModeration();
  useNameCheck(moderate);
  let nextPlayer = 1;
  let sttRunning = 0;

  const playerCount = () => [...rooms.values()].reduce((n, room) => n + room.players.size, 0);

  /** Opens a saved world, or joins the one already open. */
  function openRoom(id: string): Room | undefined {
    const open = rooms.get(id);
    if (open || !worlds.get(id)) return open;
    const state = worlds.open(id);
    const spawn = findSpawn(state.seed, state.gen);
    const players: Room['players'] = new Map();
    const game = new Game(state, spawn, {
      players: () => players.values(),
      send: (p, msg) => send(p as Player, msg),
      // Not through `room`, which doesn't exist yet while saved entities are put back.
      broadcast: (msg) => { for (const p of players.values()) send(p, msg); },
      flushEdits: () => flushEdits(room, 'player'),
    });
    const room: Room = { id, state, game, spawn, players, history: [], working: 0 };
    rooms.set(id, room);
    return room;
  }

  const host = options.host ?? '127.0.0.1';
  /** What a browser on another computer has to type. The host can change it, and removing a player does. */
  const browserCode = new BrowserCode(dataDir, settings.inviteCode);
  const access = makeAccess(settings, parents, browserCode);
  const isOwner = (req: IncomingMessage) => access.isOwner(req);
  /** A friend's key is short enough to find by trying, so the limit holds even for the right one. */
  const keyGuesses = new Guesses(30, 300);
  /** The owner, or one that has the code. */
  const needsCode: express.RequestHandler = (req, res, next) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    const may = access.mayEnter(req);
    if (may === 'ok') next();
    else res.status(may === 'wait' ? 429 : may === 'off' ? 403 : 401).json({ message: may === 'off' ? OFF.friendsHere : may === 'wait' ? CODE_WAIT : CODE_PLEASE });
  };
  const asks = new AskLimit();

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
  app.get('/api/health', (req, res) => { res.json(settings.hosted && !isOwner(req) ? { ok: true } : { ok: true, players: playerCount(), stt: sttConfig() !== null, agent: helper.kind, deciders: helper.deciders }); });
  app.post('/api/code', express.json({ limit: '1kb' }), (req, res) => {
    if (!access.sameOrigin(req)) { res.status(403).json({ message: 'Not allowed.' }); return; }
    const given = typeof req.body?.code === 'string' ? req.body.code.slice(0, 60) : '';
    const { may, cookie } = access.typedCode(given);
    if (may === 'off') { res.status(403).json({ message: OFF.friendsHere }); return; }
    if (!cookie) { res.status(may === 'wait' ? 429 : 401).json({ message: may === 'wait' ? CODE_WAIT : CODE_WRONG }); return; }
    res.set('Set-Cookie', cookie).json({ ok: true });
  });
  app.get('/api/me', (req, res) => { res.set('Cache-Control', 'no-store').json(access.me(req)); });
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
  app.get('/api/worlds', needsCode, (_req, res) => {
    res.set('Cache-Control', 'no-store').json(worlds.list().map((w) => ({ ...w, players: rooms.get(w.id)?.players.size ?? 0 })));
  });
  app.post('/api/worlds', needsCode, express.json({ limit: '2kb' }), (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (moderate(name)) { res.status(400).json({ message: 'Please pick a different name.' }); return; }
    if (worlds.list().length >= MAX_WORLDS) { res.status(409).json({ message: `There is only room for ${MAX_WORLDS} worlds.` }); return; }
    try {
      res.status(201).json(worlds.create(name, undefined, req.body?.mode === 'survival' ? 'survival' : 'creative', req.body?.keepBag !== false));
    } catch (err) {
      console.error('could not make a world:', err);
      res.status(500).json({ message: "The new world couldn't be saved." });
    }
  });
  /** Lets go of a world that nobody has open, so that its folder can be moved. */
  const shut = (id: string) => {
    const room = rooms.get(id);
    if (!room) return true;
    if (room.players.size || room.working) return false;
    save(room);
    if (room.state.dirty) return false;
    rooms.delete(id);
    return true;
  };
  worldRoutes(app, worlds, { isLocal: isOwner, moderate, shut });
  app.get('/api/pip-usage', (req, res) => {
    if (!isOwner(req)) { res.status(403).json({ message: 'Only the host can see this.' }); return; }
    res.set('Cache-Control', 'no-store').json(helper.health?.usage() ?? null);
  });
  app.use('/api/friends', (req, res, next) => { if (isOwner(req)) next(); else res.status(403).json({ message: 'Only the host can do this.' }); });
  app.get('/api/friends', (req, res) => { res.set('Cache-Control', 'no-store').json(hosting(req)); });
  parentRoutes(app, parents, helper.online, isOwner, () => {
    for (const room of rooms.values()) {
      broadcast(room, { type: 'safety', safety: safety() });
      if (!parents.switches.friends) for (const p of room.players.values()) if (p.away) turnAway(p.ws, OFF.friendsHere);
    }
    if (!parents.switches.friends) uninvite();
    tellPip();
  });
  app.post('/api/friends', express.json({ limit: '2kb' }), async (req, res) => {
    if (!parents.switches.friends) { res.status(403).json({ message: OFF.friends }); return; }
    // No other port is reachable at a host. Friends use the link and the invite code.
    if (settings.hosted) { res.status(404).json({ message: 'Here, friends open the link and type the invite code.' }); return; }
    const room = rooms.get(String(req.body?.world));
    if (!room?.players.size) { res.status(404).json({ message: 'Open the world first.' }); return; }
    try {
      await invite(room);
      res.json(hosting(req));
    } catch (err) {
      console.error('could not open the world to friends:', err);
      res.status(500).json({ message: "Couldn't open your world to the network." });
    }
  });
  app.delete('/api/friends', (req, res) => { uninvite(); res.json(hosting(req)); });
  app.post('/api/friends/code', (req, res) => {
    if (browserCode.fixed) { res.status(409).json({ message: 'The invite code is set where the game is hosted. Change it there.' }); return; }
    changeCode();
    res.json(hosting(req));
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
      res.json({ text: (await transcribe(req.body, cfg)).slice(0, MAX_TEXT) });
    } catch (err) {
      console.error('stt failed:', (err as Error).message);
      res.status(500).json({ error: 'stt_failed', message: "I couldn't understand that recording." });
    } finally {
      sttRunning--;
    }
  });
  if (options.clientDir && existsSync(join(options.clientDir, 'index.html'))) {
    app.use(express.static(options.clientDir, {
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

  const http = createServer(app);
  // Large messages, such as everything built so far, go compressed.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: { threshold: 64 * 1024, serverNoContextTakeover: true, clientNoContextTakeover: true, zlibDeflateOptions: { level: 1 } } });
  /** Null for an address that can't be read. */
  const urlOf = (req: IncomingMessage) => URL.parse(req.url ?? '/', 'http://x');
  /** Connections from other computers, with their addresses, and those of them that haven't said hello. */
  const others = new Map<WebSocket, string>();
  const unnamed = new Set<WebSocket>();
  /** Those that were pinged and haven't been heard from since. */
  const unheard = new WeakSet<WebSocket>();
  const roomFor = (from: string) => others.size < MAX_CONNECTIONS && [...others.values()].filter((a) => a === from).length < PER_ADDRESS;
  /** Every socket hears its errors from the start: an error that nobody listens for would end the program. */
  const accept = (req: IncomingMessage, socket: Duplex, head: Buffer, use: (ws: WebSocket) => void) => wss.handleUpgrade(req, socket, head, (ws) => {
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => unheard.delete(ws));
    ws.on('message', () => unheard.delete(ws));
    use(ws);
  });
  const count = (ws: WebSocket, from: string) => {
    others.set(ws, from);
    unnamed.add(ws);
    ws.on('close', () => { others.delete(ws); unnamed.delete(ws); });
  };
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const url = urlOf(req);
    if (url?.pathname === '/ws' && access.sameOrigin(req)) {
      accept(req, socket, head, (ws) => {
        const may = access.mayEnter(req);
        const from = access.addressOf(req);
        if (may !== 'ok') turnAway(ws, may === 'off' ? OFF.friendsHere : may === 'wait' ? CODE_WAIT : CODE_PLEASE);
        else if (from !== undefined && !roomFor(from)) turnAway(ws, BUSY);
        else {
          if (from !== undefined) count(ws, from);
          onConnection(ws, { from, owner: isOwner(req) });
        }
      });
    } else if (url?.pathname === '/join' && !settings.hosted && isOwner(req)) accept(req, socket, head, (ws) => relay(ws, url.searchParams.get('code') ?? '', parents));
    else rejectUpgrade(socket, '403 Forbidden');
  });
  /** Ends what no longer answers, such as a computer that dropped off the Wi-Fi. */
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (unheard.has(ws)) ws.terminate();
      else if (ws.readyState === ws.OPEN) { unheard.add(ws); ws.ping(); }
    }
  }, options.pingMs ?? PING_MS);

  // ---- friends ----
  let party: { world: string; key: number; http: Server; codes: Hosting['codes']; sockets: Set<WebSocket> } | undefined;
  const hosting = (req: IncomingMessage): Hosting => {
    const here = access.publicAddress(req);
    const addresses = here ? [here] : onlyHere(host) ? [] : browserAddresses(host, (http.address() as AddressInfo).port);
    return {
      world: party?.world ?? null, codes: party?.codes ?? [],
      ...(addresses.length && parents.switches.friends ? { browser: { addresses, code: browserCode.code } } : {}),
    };
  };

  async function invite(room: Room): Promise<void> {
    if (party?.world === room.id) return;
    uninvite();
    // Only the game itself is reachable here: no pages, no list of worlds.
    const server = createServer((_req, res) => { res.writeHead(404).end(); });
    const sockets = new Set<WebSocket>();
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      const url = urlOf(req);
      const from = req.socket.remoteAddress ?? '';
      // Browsers always send an Origin; a friend's game never does.
      if (url?.pathname !== '/friend' || req.headers.origin || party?.http !== server || !roomFor(from)) { rejectUpgrade(socket, '403 Forbidden'); return; }
      if (keyGuesses.tooMany(from)) { rejectUpgrade(socket, '429 Too Many Requests'); return; }
      if (url.searchParams.get('key') !== String(party.key)) { keyGuesses.miss(from); rejectUpgrade(socket, '401 Unauthorized'); return; }
      if (url.searchParams.get('v') !== String(PROTOCOL)) { rejectUpgrade(socket, '426 Upgrade Required'); return; }
      accept(req, socket, head, (ws) => {
        sockets.add(ws);
        ws.on('close', () => sockets.delete(ws));
        count(ws, from);
        onConnection(ws, { from, owner: false, invitedTo: room.id });
      });
    });
    let failure: unknown;
    for (const port of FRIEND_PORTS) {
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen({ port, host: (options.friendsHost ?? process.env.FRIENDS_HOST) || '0.0.0.0', exclusive: true }, () => { server.off('error', reject); resolve(); });
        });
        failure = undefined;
        break;
      } catch (err) { failure = err; server.removeAllListeners('error'); }
    }
    if (failure) throw failure;
    server.on('error', (err) => console.error('friends server:', err));
    const key = newKey();
    const codes = await inviteCodes((server.address() as AddressInfo).port, key);
    if (party || !room.players.size || !parents.switches.friends) { server.close(); return; } // changed while we were starting
    party = { world: room.id, key, http: server, codes, sockets };
  }

  function uninvite(): void {
    if (!party) return;
    const { http: server, sockets } = party;
    party = undefined;
    for (const ws of sockets) ws.close(1000, 'closed');
    server.close();
    server.closeAllConnections();
  }

  const send = (p: Player, msg: ServerMessage) => {
    if (p.ws.readyState !== p.ws.OPEN) return;
    if (p.ws.bufferedAmount > MAX_WAITING) p.ws.terminate();
    else p.ws.send(JSON.stringify(msg));
  };
  const broadcast = (room: Room, msg: ServerMessage, except?: string) => { for (const p of room.players.values()) if (p.id !== except) send(p, msg); };
  const info = (p: Player): PlayerInfo => ({ id: p.id, name: p.name, pos: p.pos, yaw: p.yaw, pitch: p.pitch, ...(isHost(p) ? { host: true } : {}) });
  const flushEdits = (room: Room, source: 'player' | 'agent') => {
    const edits = room.state.drainEdits();
    if (edits.length) broadcast(room, { type: 'edits', edits, source });
  };
  const turnAway = (ws: WebSocket, message: string) => {
    ws.send(JSON.stringify({ type: 'error', message } satisfies ServerMessage));
    ws.close(1008, 'refused');
    const gone = setTimeout(() => ws.terminate(), TURNED_AWAY_MS);
    ws.on('close', () => clearTimeout(gone));
  };
  const remember = ({ history }: Room, said: Said) => {
    history.push(said);
    if (history.length > 30) history.shift();
  };

  function uniqueName({ players }: Room, wanted: string): string {
    const base = wanted && wanted.toLowerCase() !== PERSONA.name.toLowerCase() && !RESERVED.test(wanted) && !moderate(wanted) ? wanted : 'Builder';
    let name = base;
    // Whatever the capitals: bags are saved by name.
    for (let i = 2; [...players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
    return name;
  }

  async function handleAgent(room: Room, player: Player, { text, view, ...asked }: Extract<ClientMessage, { type: 'agent_request' }>): Promise<void> {
    const { state, history } = room;
    // The player's own page, the switch, and the grown-up at the computer that hosts must all say yes.
    const online = asked.online === true && parents.switches.helper && parents.allows(helper.online);
    const quiet = asked.quiet === true || !parents.switches.chat;
    const note = (role: Said['role'], speaker: string, words: string) => remember(room, { role, speaker, text: words, online, ...(quiet ? { only: player.id } : {}) });
    const tellOthers = (msg: ServerMessage) => { if (!quiet) broadcast(room, msg, player.id); };
    if (player.agentBusy) { send(player, { type: 'error', message: `${PERSONA.name} is still working on your last request.` }); return; }
    if (!asks.take(player.session, player.from)) { send(player, { type: 'error', message: 'Slow down a little! Try again in a minute.' }); return; }
    player.agentBusy = true;
    room.working++;
    // The speaker sees their own words at once. Others only after the checks have passed.
    send(player, { type: 'chat', role: 'user', from: player.name, text });
    const thinking = (detail?: string) => broadcast(room, { type: 'agent_event', requesterId: player.id, stage: 'thinking', detail });
    thinking();
    /** Lets a big build appear part by part. */
    let reveal = () => {};
    let memory: ReturnType<typeof turnMemory> | undefined;
    try {
      // "How do I make a pickaxe?" is answered from the recipe list, with no model.
      const known = !moderate(text) && recipeAnswer(text, room.game.settings, room.game.settings.mode === 'survival' ? countItems(bagOf(room.game, player)) : {});
      if (known) {
        const event = { type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply: known, emote: 'happy' as const, results: [], trace: [] };
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, known);
        send(player, event);
        tellOthers(event);
        return;
      }
      // So is "is there anything to find here?", from what the world says is there.
      const wanted = !moderate(text) && placeQuestion(text);
      if (wanted) {
        const found = findPlace(room.game, player, wanted);
        const reply = `${found.message}.`.replace(/([.!?])\.$/, '$1');
        const event = {
          type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply, emote: 'happy' as const,
          focusPosition: found.position, results: [{ action: 'find_place', ...found }], trace: [],
        };
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, reply);
        send(player, event);
        tellOthers(event);
        return;
      }
      // "Yes", "no" and "move it here" to a build that is waiting are settled here.
      const answered = !moderate(text) && answerByWord(room.game, player, text, view);
      if (answered) {
        flushEdits(room, 'player');
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, answered.reply);
        return;
      }
      const ctx = pipTurn(room.game, player, buildContext(state, view, player.name), text);
      // What was said to the offline helper never reaches a model later on.
      const before = history.filter((h) => (h.online || !online) && (!h.only || h.only === player.id)).slice(-12).map(({ role, speaker, text: words }) => ({ role, speaker, text: words }));
      // Nothing of a mod that is off here is offered.
      const agent = helper.for?.(room.game.settings, online) ?? (online ? helper.agent : helper.offline);
      const sessionId = `${player.session}:${room.id}`;
      memory = turnMemory(helper, room.game, player, sessionId, online, ctx, text);
      const input: TurnInput = {
        text, speaker: player.name, sessionId, history: before,
        context: { summary: ctx.summary, candidates: ctx.candidates }, limits: limitsFor(room.game, player), fixes: fixesFor(room.game, player),
          thinking: thinkingFrom(room.game.options<ThinkingOptions>('thinking')),
      };
      const twoStep = !!(agent.decide && agent.reply);
      let lookedAt = 0;
      const progress = (e: { stage: string; detail?: string }) => {
        if (e.stage === 'focus') {
          const position = ctx.candidates.find((c) => c.id === e.detail)?.meta?.position as Vec3 | undefined;
          if (position) {
            lookedAt = Date.now();
            send(player, { type: 'agent_event', requesterId: player.id, stage: 'focus', focusPosition: position });
          }
        } else if (e.stage !== 'done') thinking(e.stage);
      };
      const decided: Decision | TurnResult = await withTimeout<Decision | TurnResult>(twoStep ? agent.decide!(input, progress) : agent.handle(input, progress));

      if (player.removed) return;
      if (!decided.blocked) {
        if (!moderate(text)) {
          tellOthers({ type: 'chat', role: 'user', from: player.name, text });
          note('user', player.name, text);
        }
        const wait = lookedAt + LOOK_MS - Date.now();
        if (lookedAt && decided.calls.length && wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      }
      const ask = decided.blocked ? undefined : memory.ask(decided.calls);
      const calls = decided.blocked || ask ? [] : decided.calls;
      // A big build waits for a yes. Anything quick that came with it is done now.
      const held = calls.length ? askFirst(room.game, player, { text, view, calls, quiet }) : undefined;
      const now = held ? calls.filter((_, i) => !held.held.has(i)) : calls;
      const carried = carryOut(room.game, player, now, ctx);
      const { outcome } = carried;
      reveal = carried.reveal;
      let result: TurnResult;
      if (ask) result = { calls, reply: ask, emote: 'confused', trace: decided.trace };
      else if (twoStep) {
        const decision = decided as Decision;
        const done = outcome.results.map((r) => ({ ok: r.ok, message: r.message, object: r.objectId ? { id: r.objectId, refType: 'object' } : undefined }));
        // One for each call, in order, with what waits counted as done.
        let next = 0;
        const results = held ? calls.map((_, i) => (held.held.has(i) ? { ok: true, message: held.reply, object: undefined } : done[next++])) : done;
        const said = await withTimeout(agent.reply!(input, decision, results));
        result = { ...decision, ...said, trace: [...decision.trace, ...said.trace] };
      } else result = decided as TurnResult;

      // What happened to the calls of this turn says whether the models are there.
      const unchecked = result.blocked?.reason === 'unchecked';
      if (online) { helper.health?.note(result.trace, unchecked); tellPip(); }

      const failures = outcome.results.filter((r) => !r.ok).map((r) => `${r.message}.`);
      const allFailed = failures.length > 0 && failures.length === outcome.results.length;
      // A one-step agent spoke before anything was done, so a big build's plan is told in the game's words.
      const plans = outcome.results.filter((r) => r.ok && (r.action === 'build_plan' || r.action === 'find_place')).map((r) => `${r.message}.`);
      // A two-step agent has already worded any failures into its reply.
      const quick = held ? outcome.results.map((r) => `${r.message}.`) : [];
      let reply = held ? [...quick, held.reply].join(' ') : twoStep ? result.reply : allFailed ? failures.join(' ') : [...(plans.length ? plans : [result.reply]), ...failures].join(' ');
      reply += memory.named(calls);
      // "Try again in a little while" isn't so when the day's limit is reached.
      if (unchecked && pipState().why === 'limit') reply = PIP_WORDS.resting.limit;
      const focus = ctx.candidates.find((c) => c.id === result.focus)?.meta?.position as Vec3 | undefined;
      const built = [...outcome.results].reverse().find((r) => r.ok && r.position)?.position;
      const event = {
        type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply, emote: allFailed ? 'sorry' as const : result.emote,
        focusPosition: held?.focusPosition ?? built ?? focus, results: outcome.results, blocked: result.blocked,
      };
      // Refusals are between the helper and the person who asked. The decision trace is too.
      send(player, { ...event, trace: result.trace });
      if (!result.blocked) {
        note('agent', PERSONA.name, reply);
        // The question is only for the one who asked.
        if (!held) tellOthers({ ...event, trace: [] });
        else if (quick.length) tellOthers({ ...event, reply: quick.join(' '), trace: [] });
      }
      // An offer of its own takes the next "yes".
      if (!held && reply.includes('Shall I?')) dropPreview(room.game, player);
    } catch (err) {
      console.error('agent request failed:', err);
      flushEdits(room, 'agent');
      send(player, { type: 'agent_event', requesterId: player.id, stage: 'result', reply: 'Oops, I got confused. Can you try again?', emote: 'sorry', results: [], trace: [] });
    } finally {
      memory?.done();
      reveal();
      player.agentBusy = false;
      room.working--;
    }
  }

  /** `replaced`: the same game is coming straight back, so an invitation stays. */
  function leave(room: Room, player: Player, replaced = false): void {
    if (!room.players.delete(player.id)) return;
    room.game.left(player);
    broadcast(room, { type: 'player_leave', id: player.id });
    broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${player.name} left.` });
    if (!room.players.size) save(room);
    // When the host goes, so does the invitation.
    if (!replaced && party?.world === room.id && ![...room.players.values()].some(isHost)) uninvite();
  }

  /** A new code for browsers. Whoever is still at the door with the old one has to go. */
  function changeCode(): void {
    browserCode.renew();
    for (const ws of unnamed) ws.terminate();
    // Not at a host, where what is printed is kept.
    if (!onlyHere(host) && !settings.hosted && !browserCode.fixed) console.log(`The new invite code for browsers is ${browserCode.code}`);
  }

  /** Stops a player's connection at once and takes them out. */
  function drop(room: Room, player: Player, tell: ServerMessage, replaced = false): void {
    send(player, tell);
    player.ws.removeAllListeners('message');
    player.ws.close(1000, 'gone');
    const gone = setTimeout(() => player.ws.terminate(), TURNED_AWAY_MS);
    player.ws.on('close', () => clearTimeout(gone));
    leave(room, player, replaced);
  }
  /** Everybody in every world whose game is this session. */
  const inSession = (session: string) => [...rooms.values()].flatMap((room) => [...room.players.values()].filter((p) => p.session === session).map((p) => [room, p] as const));

  /** Ends a player's visit, and makes new codes so that the old ones don't let them back. Others stay. */
  function remove(room: Room, id: string): void {
    const target = room.players.get(id);
    if (!target || isHost(target)) return;
    changeCode();
    if (party) {
      const key = (party.key = newKey());
      party.codes = party.codes.map((c) => ({ network: c.network, code: encodeInvite({ ...decodeInvite(c.code)!, key }) }));
    }
    // With their other windows.
    for (const [where, player] of inSession(target.session)) {
      if (isHost(player)) continue;
      player.removed = true;
      drop(where, player, { type: 'removed' });
    }
  }

  /** There is no room: says so in a way the page understands, then in words. */
  const full = (ws: WebSocket, message: string) => {
    ws.send(JSON.stringify({ type: 'closing', why: 'full' } satisfies ServerMessage));
    turnAway(ws, message);
  };
  const busyWorlds = (besides: string) => [...rooms.values()].filter((r) => r.players.size && r.id !== besides).length;

  /**
   * `invitedTo` is the only world a guest can enter, whatever they ask for. `from`: the address the limits count by,
   * none for this computer itself. `owner`: runs the game.
   */
  function onConnection(ws: WebSocket, { invitedTo, from, owner }: { invitedTo?: string; from?: string; owner: boolean }): void {
    // In a browser that isn't the owner's.
    const away = !owner && invitedTo === undefined;
    const allowed = messageLimit();
    const silent = setTimeout(() => ws.terminate(), HELLO_MS);
    ws.on('close', () => clearTimeout(silent));
    let player: Player | undefined;
    let room: Room;
    ws.on('message', (data) => {
      if (!allowed()) return;
      const msg = parseClientMessage(data.toString());
      if (!msg) return;
      if (!player) {
        if (msg.type !== 'hello') return;
        clearTimeout(silent);
        unnamed.delete(ws);
        const refuse = (message: string) => turnAway(ws, message);
        // A page from another version would misread what it is sent.
        if (msg.v !== undefined && msg.v !== PROTOCOL) {
          ws.send(JSON.stringify({ type: 'reload' } satisfies ServerMessage));
          ws.close(1000, 'reload');
          return;
        }
        const wanted = invitedTo ?? msg.world ?? MAIN_WORLD;
        // A game that comes back while its old connection still stands takes that one's place.
        if (msg.session) {
          for (const [where, old] of inSession(msg.session)) {
            if (old.guest === (invitedTo !== undefined) && old.away === away) drop(where, old, { type: 'error', message: ELSEWHERE }, where.id === wanted);
          }
        }
        if (playerCount() >= settings.maxPlayers) { full(ws, FULL_WORDS.players); return; }
        if (busyWorlds(wanted) >= settings.maxWorldsOpen) { full(ws, FULL_WORDS.worlds); return; }
        try {
          const found = openRoom(wanted);
          if (!found) { refuse('That world is not here any more.'); return; }
          room = found;
        } catch (err) {
          // The file is left as it is, so it can still be rescued.
          console.error(`could not open world ${msg.world}:`, err);
          refuse("That world couldn't be opened. Its save file may be damaged.");
          return;
        }
        const { state, players, spawn } = room;
        if (players.size >= settings.maxPerWorld) { full(ws, FULL_WORDS.world); return; }
        const id = `p${nextPlayer++}`;
        player = { id, session: msg.session ?? id, name: uniqueName(room, msg.name), pos: [...spawn] as Vec3, yaw: 0, pitch: 0, ws, agentBusy: false, from, budget: 40, budgetAt: Date.now(), hasState: false, away, guest: invitedTo !== undefined, vitals: freshVitals() };
        players.set(id, player);
        try { worlds.played(room.id); } catch (err) { console.error('could not note the time played:', err); }
        send(player, {
          type: 'welcome', id, name: player.name, world: room.id, seed: state.seed, gen: state.gen, spawn, time: state.time,
          edits: [...state.world.serializeEdits(), ...state.world.flowCells()], players: [...players.values()].filter((p) => p.id !== id).map(info),
          ...room.game.welcome(player), safety: safety(), host: isHost(player),
        });
        broadcast(room, { type: 'player_join', player: info(player) }, id);
        broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${player.name} joined.` }, id);
        room.game.joined(player);
        if (isHost(player) && room.unsaved) tellUnsaved(room);
        if (room.game.settings.mode === 'survival' && !remembered(room.game, player)) send(player, { type: 'chat', role: 'system', from: 'game', text: FULL.names });
        if (pipState().mode !== 'full') room.game.tell('pip:state', pipState(), player);
        return;
      }
      // Token bucket for edits and chat.
      const spend = () => {
        const now = Date.now();
        player!.budget = Math.min(40, player!.budget + ((now - player!.budgetAt) / 1000) * 20);
        player!.budgetAt = now;
        if (player!.budget < 1) return false;
        player!.budget--;
        return true;
      };
      switch (msg.type) {
        case 'state':
          // Someone who is out of health stays where they fell.
          if (player.vitals.dead) break;
          player.pos = msg.pos; player.yaw = msg.yaw; player.pitch = msg.pitch; player.hasState = true;
          broadcast(room, { type: 'player_state', id: player.id, pos: msg.pos, yaw: msg.yaw, pitch: msg.pitch }, player.id);
          break;
        case 'edit': {
          const d = Math.hypot(msg.x + 0.5 - player.pos[0], msg.y + 0.5 - player.pos[1] - 1.6, msg.z + 0.5 - player.pos[2]);
          const full = d <= 10 && blockFull(room.state, msg.x, msg.y, msg.z);
          if (full && Date.now() - (player.toldFull ?? 0) > 10_000) {
            player.toldFull = Date.now();
            send(player, { type: 'chat', role: 'system', from: 'game', text: `${FULL.world}.` });
          }
          if (d <= 10 && !full && spend() && msg.y > 1 && room.game.edit(player, [msg.x, msg.y, msg.z, msg.block])) flushEdits(room, 'player');
          else {
            // Rejected: put the sender's copy back.
            send(player, { type: 'edits', edits: [[msg.x, msg.y, msg.z, room.state.wet(msg.x, msg.y, msg.z)]], source: 'player' });
          }
          break;
        }
        case 'chat': {
          if (!spend()) break;
          if (!parents.switches.chat) { send(player, { type: 'chat', role: 'system', from: 'game', text: OFF.chat }); break; }
          const reason = moderate(msg.text);
          if (!reason) { broadcast(room, { type: 'chat', role: 'user', from: player.name, text: msg.text }); break; }
          broadcast(room, { type: 'chat', role: 'system', from: 'game', text: HIDDEN }, player.id);
          send(player, {
            type: 'chat', role: 'system', from: 'game',
            text: reason === 'care' || reason === 'danger' ? 'That sounds hard. Please tell a grown-up you trust. You are not alone.'
              : reason === 'stranger' ? "Please tell a grown-up you trust about this. I didn't send that."
              : reason === 'private' ? "Let's keep addresses, phone numbers and passwords secret. I didn't send that."
                : "Let's keep it friendly! I didn't send that.",
          });
          break;
        }
        case 'agent_request':
          void handleAgent(room, player, msg);
          break;
        case 'attack': if (spend()) room.game.attack(player, msg.id); break;
        case 'interact': if (spend()) room.game.interact(player, msg); flushEdits(room, 'player'); break;
        case 'respawn': room.game.respawn(player); break;
        case 'remove': if (isHost(player)) remove(room, msg.id); break;
        case 'settings': if (spend()) room.game.changeSettings(isHost(player) ? msg.patch : guestPatch(msg.patch)); break;
        case 'feature': if (spend()) room.game.message(player, msg.name, msg.data); break;
      }
    });
    ws.on('close', () => { if (player) leave(room, player); });
  }

  const tellHost = (player: Player, text: string) => send(player, { type: 'chat', role: 'system', from: 'game', text });
  /** Once for each host. */
  function tellUnsaved(room: Room): void {
    for (const p of room.players.values()) {
      if (!isHost(p) || room.unsaved!.has(p)) continue;
      room.unsaved!.add(p);
      tellHost(p, NOT_SAVED);
    }
  }

  function save(room: Room): void {
    if (!room.state.dirty) return;
    try {
      worlds.save(room.id, room.state);
    } catch (err) {
      console.error('autosave failed:', err);
      room.unsaved ??= new Set();
      tellUnsaved(room);
      return;
    }
    if (!room.unsaved) return;
    room.unsaved = undefined;
    for (const p of room.players.values()) if (isHost(p)) tellHost(p, SAVED_AGAIN);
  }
  const saveAll = () => {
    for (const room of rooms.values()) {
      save(room);
      // Nobody is there, the helper has finished (a leaver's request can still be running) and it is saved: let it go.
      if (!room.players.size && !room.working && !room.state.dirty) rooms.delete(room.id);
    }
  };
  // A limit ends with its day, with nobody asking anything.
  const autosave = setInterval(() => { saveAll(); tellPip(); }, 10_000);
  const ticker = setInterval(() => { for (const room of rooms.values()) if (room.players.size) room.game.tick(); }, TICK * 1000);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port ?? 8080, host, () => { http.off('error', reject); resolve(); });
  });

  return {
    port: (http.address() as AddressInfo).port,
    address: (http.address() as AddressInfo).address,
    /** For browsers on other computers, and where they go if they may come. */
    get code() { return browserCode.code; },
    /** Writes out what has changed, as the timer does. */
    saveAll,
    addresses: onlyHere(host) ? [] : browserAddresses(host, (http.address() as AddressInfo).port),
    async close(): Promise<void> {
      clearInterval(autosave);
      clearInterval(ticker);
      clearInterval(pinger);
      uninvite();
      for (const client of wss.clients) client.terminate();
      wss.close();
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
      saveAll();
    },
  };
}
