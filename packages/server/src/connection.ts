/** One connection: getting in as a player, and what each of their messages does. */
import type { Server } from 'node:http';
import type { WebSocket } from 'ws';
import { PROTOCOL, freshVitals, guestPatch, parseClientMessage, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import type { Access } from './access';
import { PERSONA, type Moderate } from './agent';
import { FULL, blockFull } from './caps';
import { BrowserCode, messageLimit, onlyHere } from './door';
import { relay } from './friends';
import { isHost } from './game';
import type { HostingHooks } from './hosting';
import { remembered } from './inventory';
import { OFF, type Parents } from './parents';
import type { Party } from './party';
import type { AgentRequest, PipStatus } from './pip-turn';
import type { Player, Room, Rooms } from './rooms';
import { FULL_WORDS, type Settings } from './settings';
import { rejectUpgrade, turnAway, urlOf, type Sockets } from './sockets';
import { MAIN_WORLD } from './worlds';

const HIDDEN = "(Pip hid a message. Let's keep it friendly!)";
/** A connection that says nothing for this long is closed. */
const HELLO_MS = 20_000;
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
  /** What the game listens on. */
  host: string;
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

export function makeConnections({ settings, rooms, sockets, parents, access, browserCode, pip, moderate, hooks, host, party, handleAgent }: ConnectionDeps) {
  let nextPlayer = 1;

  /** There is no room: says so in a way the page understands, then in words. */
  const full = (ws: WebSocket, message: string) => {
    hooks.turnedAway?.();
    ws.send(JSON.stringify({ type: 'closing', why: 'full' } satisfies ServerMessage));
    turnAway(ws, message);
  };

  function uniqueName({ players }: Room, wanted: string): string {
    const base = wanted && wanted.toLowerCase() !== PERSONA.name.toLowerCase() && !RESERVED.test(wanted) && !moderate(wanted) ? wanted : 'Builder';
    let name = base;
    // Whatever the capitals: bags are saved by name.
    for (let i = 2; [...players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
    return name;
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
        // A game that comes back while its old connection still stands takes that one's place.
        if (msg.session) {
          for (const [where, old] of rooms.inSession(msg.session)) {
            if (old.guest === (invitedTo !== undefined) && old.away === away) rooms.drop(where, old, { type: 'error', message: ELSEWHERE }, where.id === wanted);
          }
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
        const { state, players, spawn } = room;
        if (players.size >= settings.maxPerWorld) { full(ws, FULL_WORDS.world); return; }
        const id = `p${nextPlayer++}`;
        player = { id, session: msg.session ?? id, name: uniqueName(room, msg.name), pos: [...spawn] as Vec3, yaw: 0, pitch: 0, ws, agentBusy: false, from, budget: 40, budgetAt: Date.now(), hasState: false, away, guest: invitedTo !== undefined, vitals: freshVitals() };
        rooms.joined(room, player);
        rooms.send(player, {
          type: 'welcome', id, name: player.name, world: room.id, seed: state.seed, gen: state.gen, spawn, time: state.time,
          edits: [...state.world.serializeEdits(), ...state.world.flowCells()], players: [...players.values()].filter((p) => p.id !== id).map((p) => rooms.info(p)),
          ...room.game.welcome(player), safety: pip.safety(), host: isHost(player),
        });
        rooms.broadcast(room, { type: 'player_join', player: rooms.info(player) }, id);
        rooms.broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${player.name} joined.` }, id);
        room.game.joined(player);
        if (isHost(player)) rooms.tellUnsaved(room);
        if (room.game.settings.mode === 'survival' && !remembered(room.game, player)) rooms.send(player, { type: 'chat', role: 'system', from: 'game', text: FULL.names });
        if (pip.state().mode !== 'full') room.game.tell('pip:state', pip.state(), player);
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
          rooms.broadcast(room, { type: 'player_state', id: player.id, pos: msg.pos, yaw: msg.yaw, pitch: msg.pitch }, player.id);
          break;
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
    ws.on('close', () => { if (player) rooms.leave(room, player); });
  }

  /** Takes the game's connections from the web server: the page's own, and the way out to a friend's game. */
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
      else rejectUpgrade(socket, '403 Forbidden');
    });
  }

  return { connect, attach, changeCode };
}
