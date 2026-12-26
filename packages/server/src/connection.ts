/** One connection: getting in as a player, and what each of their messages does. */
import type { Server } from 'node:http';
import type { WebSocket } from 'ws';
import { PROTOCOL, RESUME_MS, freshVitals, guestPatch, lookFor, parseClientMessage, writeLook, type ClosingWhy, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import type { Access } from './access';
import { PERSONA, type Moderate } from './agent';
import { FULL, blockFull } from './caps';
import { BrowserCode, messageLimit, onlyHere } from './door';
import { relay } from './friends';
import { isHost } from './game';
import type { HostingHooks } from './hosting';
import { remembered } from './inventory';
import type { Online } from './online';
import { OFF, type Parents } from './parents';
import type { Party } from './party';
import type { AgentRequest, PipStatus } from './pip-turn';
import { TURNED_AWAY_MS, type Player, type Room, type Rooms } from './rooms';
import { FULL_WORDS, type Settings } from './settings';
import { rejectUpgrade, turnAway, urlOf, type Sockets } from './sockets';
import { MAIN_WORLD } from './worlds';

const HIDDEN = "(Pip hid a message. Let's keep it friendly!)";
/** A connection that says nothing for this long is closed. */
const HELLO_MS = 20_000;
/** Somebody can be another character this often. The last one asked for is the one they get. */
const CHANGE_MS = 1500;
/** Names that mean something else to the code. */
const RESERVED = /^(__proto__|constructor|prototype)$/i;
export const CODE_PLEASE = 'Type the invite code first. Ask the person who runs the game for it.';
export const CODE_WAIT = 'Too many wrong codes. Wait a minute, then try again.';
const BUSY = 'Too many are connected just now. Try again in a minute.';
const ELSEWHERE = 'You joined again from somewhere else, so this window has stopped.';

export interface ConnectionDeps {
  settings: Settings;
  rooms: Rooms;
  sockets: Sockets;
  parents: Parents;
  access: Access;
  browserCode: BrowserCode;
  pip: PipStatus;
  moderate: Moderate;
  hooks: HostingHooks;
  /** The way to the online worlds. Not at a host. */
  online?: Online;
  /** What the game listens on. */
  host: string;
  /** How long a player whose connection dropped is kept. */
  resumeMs?: number;
  party(): Party;
  handleAgent(room: Room, player: Player, msg: AgentRequest): Promise<void>;
}

/** Who a connection is before it says hello. */
export interface Visitor {
  /** The only world a guest can enter, whatever they ask for. */
  invitedTo?: string;
  /** The address the limits count by. None for this computer itself. */
  from?: string;
  /** Runs the game. */
  owner: boolean;
}

/** How often those who do nothing are looked for. */
const IDLE_CHECK_MS = 15_000;
/** How long the connections get to hear that the server is stopping. */
const GOODBYE_MS = 300;

export function makeConnections({ settings, rooms, sockets, parents, access, browserCode, pip, moderate, hooks, online, host, resumeMs = RESUME_MS, party, handleAgent }: ConnectionDeps) {
  let nextPlayer = 1;
  let stopping = false;
  /** Players whose connection dropped, and when their place is given up. */
  const held = new Map<Player, NodeJS.Timeout>();

  /** Keeps a place for a player whose connection was cut. The others see them stand still. */
  function hold(room: Room, player: Player): void {
    player.gone = true;
    held.set(player, setTimeout(() => { held.delete(player); rooms.leave(room, player); }, resumeMs));
  }
  /** Ends a player's stay at once, whether they are connected or only kept. */
  function end(room: Room, player: Player, tell: ServerMessage, replaced = false): void {
    const kept = held.get(player);
    if (kept === undefined) { rooms.drop(room, player, tell, replaced); return; }
    clearTimeout(kept);
    held.delete(player);
    rooms.leave(room, player, replaced);
  }
  const closing = (player: Player, why: ClosingWhy) => rooms.send(player, { type: 'closing', why });

  const idleMs = settings.idleMinutes * 60_000;
  const idler = idleMs > 0 ? setInterval(() => {
    const now = Date.now();
    for (const room of rooms.all()) {
      for (const player of [...room.players.values()]) {
        if (held.has(player) || now - player.activeAt < idleMs) continue;
        closing(player, 'idle');
        rooms.drop(room, player, { type: 'error', message: FULL_WORDS.idle });
      }
    }
  }, Math.min(IDLE_CHECK_MS, idleMs)) : undefined;

  /** Before the server stops: everybody is told, and nobody's place is kept. */
  async function stop(): Promise<void> {
    stopping = true;
    clearInterval(idler);
    const told: Promise<void>[] = [];
    for (const room of rooms.all()) {
      for (const player of [...room.players.values()]) {
        const { ws } = player;
        if (held.has(player) || ws.readyState !== ws.OPEN) { end(room, player, { type: 'closing', why: 'restart' }); continue; }
        closing(player, 'restart');
        told.push(new Promise((resolve) => ws.once('close', () => resolve())));
        ws.close(1001, 'restart');
      }
    }
    if (!told.length) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.all(told), new Promise((resolve) => { timer = setTimeout(resolve, GOODBYE_MS); })]);
    clearTimeout(timer);
  }

  /** There is no room: says so in a way the page understands, then in words. */
  const full = (ws: WebSocket, message: string) => {
    hooks.turnedAway?.();
    ws.send(JSON.stringify({ type: 'closing', why: 'full' } satisfies ServerMessage));
    turnAway(ws, message);
  };

  function uniqueName({ players }: Room, wanted: string, self?: Player): string {
    const base = wanted && wanted.toLowerCase() !== PERSONA.name.toLowerCase() && !RESERVED.test(wanted) && !moderate(wanted) ? wanted : 'Builder';
    let name = base;
    // Whatever the capitals: bags are saved by name.
    for (let i = 2; [...players.values()].some((p) => p !== self && p.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
    return name;
  }

  /**
   * Makes somebody another character. What is saved for a player is saved by name, so with another name they leave and
   * come in again where they stand: one bag is put away as it is, and the other's comes out.
   */
  function change(room: Room, player: Player, name: string, look: string): void {
    clearTimeout(player.next?.timer);
    player.next = undefined;
    if (room.players.get(player.id) !== player || (name === player.wanted && look === player.look)) return;
    const wait = (player.changedAt ?? -Infinity) + CHANGE_MS - Date.now();
    // Not while Pip builds from their bag, or while they are out of hearts either.
    if (wait > 0 || player.agentBusy || player.vitals.dead || player.gone) {
      player.next = { name, look, timer: setTimeout(() => change(room, player, name, look), Math.max(wait, 250)) };
      return;
    }
    player.changedAt = Date.now();
    player.look = look;
    const before = player.name;
    const now = name === player.wanted ? before : uniqueName(room, name, player);
    player.wanted = name;
    const other = now.toLowerCase() !== before.toLowerCase();
    if (other) room.game.left(player);
    player.name = now;
    rooms.broadcast(room, { type: 'character', id: player.id, name: now, look });
    if (now !== before) rooms.broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${before} is now ${now}.` });
    if (!other) return;
    // Hearts are each one's own too.
    player.vitals = freshVitals();
    enter(room, player);
    room.game.sendVitals(player);
  }
  /** The game takes a player in, and says so if nothing can be kept for them. */
  function enter(room: Room, player: Player): void {
    room.game.joined(player);
    if (room.game.settings.mode === 'survival' && !remembered(room.game, player)) rooms.send(player, { type: 'chat', role: 'system', from: 'game', text: FULL.names });
  }

  /** A new code for browsers. Whoever is still at the door with the old one has to go. */
  function changeCode(): void {
    browserCode.renew();
    hooks.saved?.();
    sockets.endUnnamed();
    // Not at a host, where what is printed is kept.
    if (!onlyHere(host) && !settings.hosted && !browserCode.fixed) console.log(`The new invite code for browsers is ${browserCode.code}`);
  }

  /** Ends a player's visit, and makes new codes so that the old ones don't let them back. Others stay. */
  function remove(room: Room, id: string): void {
    const target = room.players.get(id);
    if (!target || isHost(target)) return;
    changeCode();
    party().rekey();
    // With their other windows.
    for (const [where, player] of rooms.inSession(target.session)) {
      if (isHost(player)) continue;
      player.removed = true;
      rooms.drop(where, player, { type: 'removed' });
    }
  }

  /** Everything a page needs to show the world. `resumed`: it is the player it was before. */
  function welcome(room: Room, player: Player, resumed: boolean): void {
    const { state, players, spawn } = room;
    rooms.send(player, {
      type: 'welcome', id: player.id, name: player.name, world: room.id, seed: state.seed, gen: state.gen, spawn, time: state.time,
      edits: [...state.world.serializeEdits(), ...state.world.flowCells()], players: [...players.values()].filter((p) => p !== player).map((p) => rooms.info(p)),
      ...room.game.welcome(player), safety: pip.safety(), host: isHost(player), ...(resumed ? { resumed: true } : {}),
    });
    if (isHost(player)) rooms.tellUnsaved(room);
    if (pip.state().mode !== 'full') room.game.tell('pip:state', pip.state(), player);
  }

  function connect(ws: WebSocket, { invitedTo, from, owner }: Visitor): void {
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
        sockets.named(ws);
        const refuse = (message: string) => turnAway(ws, message);
        // A page from another version would misread what it is sent.
        if (msg.v !== undefined && msg.v !== PROTOCOL) {
          ws.send(JSON.stringify({ type: 'reload' } satisfies ServerMessage));
          ws.close(1000, 'reload');
          return;
        }
        const wanted = invitedTo ?? msg.world ?? MAIN_WORLD;
        // The same game coming back takes up its player again: after a cut, or while its old connection still stands.
        let back: readonly [Room, Player] | undefined;
        if (msg.session) {
          for (const [where, old] of rooms.inSession(msg.session)) {
            if (old.guest !== (invitedTo !== undefined) || old.away !== away) continue;
            if (!back && where.id === wanted && !old.removed && resumeMs > 0) back = [where, old];
            else end(where, old, { type: 'error', message: ELSEWHERE }, where.id === wanted);
          }
        }
        if (back) {
          [room, player] = back;
          const before = player.ws;
          clearTimeout(held.get(player));
          held.delete(player);
          if (before.readyState === before.OPEN) {
            // Another window, or a connection that hasn't noticed it is dead.
            before.send(JSON.stringify({ type: 'error', message: ELSEWHERE } satisfies ServerMessage));
            before.removeAllListeners('message');
            before.close(1000, 'gone');
            const gone = setTimeout(() => before.terminate(), TURNED_AWAY_MS);
            before.on('close', () => clearTimeout(gone));
          }
          Object.assign(player, { ws, from, activeAt: Date.now() });
          welcome(room, player, true);
          // What they missed of the others and of the world, as for somebody new. Nobody else is told anything.
          // `gone` stays set meanwhile, so that features only tell, and don't start the player afresh.
          room.game.joined(player);
          player.gone = false;
          // Another character was picked meanwhile.
          change(room, player, msg.name, msg.look ?? player.look);
          return;
        }
        if (rooms.count() >= settings.maxPlayers) { full(ws, FULL_WORDS.players); return; }
        if (rooms.busy(wanted) >= settings.maxWorldsOpen) { full(ws, FULL_WORDS.worlds); return; }
        try {
          const found = rooms.open(wanted);
          if (!found) { refuse('That world is not here any more.'); return; }
          room = found;
        } catch (err) {
          // The file is left as it is, so it can still be rescued.
          console.error(`could not open world ${msg.world}:`, err);
          refuse("That world couldn't be opened. Its save file may be damaged.");
          return;
        }
        const { players, spawn } = room;
        if (players.size >= settings.maxPerWorld) { full(ws, FULL_WORDS.world); return; }
        const id = `p${nextPlayer++}`;
        player = { id, session: msg.session ?? id, name: uniqueName(room, msg.name), wanted: msg.name, look: msg.look ?? writeLook(lookFor(id)), pos: [...spawn] as Vec3, yaw: 0, pitch: 0, ws, agentBusy: false, from, budget: 40, budgetAt: Date.now(), hasState: false, away, guest: invitedTo !== undefined, vitals: freshVitals(), activeAt: Date.now() };
        rooms.joined(room, player);
        welcome(room, player, false);
        rooms.broadcast(room, { type: 'player_join', player: rooms.info(player) }, id);
        rooms.broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${player.name} joined.` }, id);
        enter(room, player);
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
      // Standing still is not doing anything.
      if (msg.type !== 'state' || msg.yaw !== player.yaw || msg.pitch !== player.pitch || msg.pos.some((n, i) => n !== player!.pos[i])) player.activeAt = Date.now();
      switch (msg.type) {
        case 'state':
          // Someone who is out of health stays where they fell.
          if (player.vitals.dead) break;
          player.pos = msg.pos; player.yaw = msg.yaw; player.pitch = msg.pitch; player.hasState = true;
          rooms.broadcast(room, { type: 'player_state', id: player.id, pos: msg.pos, yaw: msg.yaw, pitch: msg.pitch }, player.id);
          break;
        case 'character': if (spend()) change(room, player, msg.name, msg.look); break;
        case 'edit': {
          const d = Math.hypot(msg.x + 0.5 - player.pos[0], msg.y + 0.5 - player.pos[1] - 1.6, msg.z + 0.5 - player.pos[2]);
          const blocked = d <= 10 && blockFull(room.state, msg.x, msg.y, msg.z);
          if (blocked && Date.now() - (player.toldFull ?? 0) > 10_000) {
            player.toldFull = Date.now();
            rooms.send(player, { type: 'chat', role: 'system', from: 'game', text: `${FULL.world}.` });
          }
          if (d <= 10 && !blocked && spend() && msg.y > 1 && room.game.edit(player, [msg.x, msg.y, msg.z, msg.block])) rooms.flushEdits(room, 'player');
          else {
            // Rejected: put the sender's copy back.
            rooms.send(player, { type: 'edits', edits: [[msg.x, msg.y, msg.z, room.state.wet(msg.x, msg.y, msg.z)]], source: 'player' });
          }
          break;
        }
        case 'chat': {
          if (!spend()) break;
          if (!parents.switches.chat) { rooms.send(player, { type: 'chat', role: 'system', from: 'game', text: OFF.chat }); break; }
          const reason = moderate(msg.text);
          if (!reason) { rooms.broadcast(room, { type: 'chat', role: 'user', from: player.name, text: msg.text }); break; }
          rooms.broadcast(room, { type: 'chat', role: 'system', from: 'game', text: HIDDEN }, player.id);
          rooms.send(player, {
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
        case 'interact': if (spend()) room.game.interact(player, msg); rooms.flushEdits(room, 'player'); break;
        case 'respawn': room.game.respawn(player); break;
        case 'remove': if (isHost(player)) remove(room, msg.id); break;
        case 'settings': if (spend()) room.game.changeSettings(isHost(player) ? msg.patch : guestPatch(msg.patch)); break;
        case 'feature': if (spend()) room.game.message(player, msg.name, msg.data); break;
      }
    });
    ws.on('close', (code) => {
      // Not ours any more: another connection took the player up, or they were taken out.
      if (!player || player.ws !== ws || room.players.get(player.id) !== player) return;
      // A page that says goodbye has left. One that is cut off (1006: it never said so) may come back, if it can say who it was.
      const cut = code === 1006;
      if (cut && !stopping && resumeMs > 0 && player.session !== player.id && !player.removed) hold(room, player);
      else rooms.leave(room, player);
    });
  }

  /** Takes the game's connections from the web server: the page's own, and the ways out to a friend's game and to the online worlds. */
  function attach(http: Server): void {
    http.on('upgrade', (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      const url = urlOf(req);
      if (url?.pathname === '/ws' && access.sameOrigin(req)) {
        sockets.accept(req, socket, head, (ws) => {
          const may = access.mayEnter(req);
          const from = access.addressOf(req);
          if (may !== 'ok') turnAway(ws, may === 'off' ? OFF.friendsHere : may === 'wait' ? CODE_WAIT : CODE_PLEASE);
          else if (from !== undefined && !sockets.roomFor(from)) turnAway(ws, BUSY);
          else {
            if (from !== undefined) sockets.count(ws, from);
            connect(ws, { from, owner: access.isOwner(req) });
          }
        });
      } else if (url?.pathname === '/join' && !settings.hosted && access.isOwner(req)) sockets.accept(req, socket, head, (ws) => relay(ws, url.searchParams.get('code') ?? '', parents));
      else if (url?.pathname === '/online' && online && access.isOwner(req)) sockets.accept(req, socket, head, (ws) => online.join(ws));
      else rejectUpgrade(socket, '403 Forbidden');
    });
  }

  return { connect, attach, changeCode, stop };
}
