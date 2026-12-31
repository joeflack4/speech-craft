/** The worlds that are open right now and who is in them: opening, sending, leaving and saving. */
import type { WebSocket } from 'ws';
import { findSpawn, type PlayerInfo, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import { Game, isHost, type GamePlayer } from './game';
import type { HostingHooks } from './hosting';
import type { Pulse } from './pulse';
import type { GameState } from './state';
import type { Worlds } from './worlds';

export interface Player extends GamePlayer {
  ws: WebSocket;
  /** Whose memory the helper uses for "it". */
  session: string;
  agentBusy: boolean;
  /** The address the limits count by, or undefined for this computer itself. */
  from?: string;
  budget: number;
  budgetAt: number;
  hasState: boolean;
  away: boolean;
  /** The host ended this visit. */
  removed?: boolean;
  /** When they were last told the world is full. */
  toldFull?: number;
  /** When they last did anything. */
  activeAt: number;
  look: string;
  /** The name they asked for, which may be taken here. */
  wanted: string;
  /** The character they want to be next, until there is time for it. */
  next?: { name: string; look: string; timer: NodeJS.Timeout };
  changedAt?: number;
}

/** What was said to Pip and back. */
export interface Said {
  role: 'user' | 'agent';
  speaker: string;
  text: string;
  /** May go to a model with later messages: it did already. */
  online: boolean;
  /** Not for other players: only the one with this id gets it as context. */
  only?: string;
}

/** A world that is open right now: its state and who is in it. */
export interface Room {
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
  /** It is being written now. */
  saving?: boolean;
  /** A save that waits for its turn. It takes the world as it is then. */
  toSave?: Promise<void>;
}

/** How long one whose connection is ended has to go. */
export const TURNED_AWAY_MS = 1000;
/** Somebody this far behind on what was sent to them is let go. */
export const MAX_WAITING = 128 * 1024 * 1024;
const NOT_SAVED = "I can't save your world just now. Keep the game open, and ask a grown-up to check that the computer has room.";
const SAVED_AGAIN = 'Your world is saved again.';

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly leavers: ((room: Room, player: Player, replaced: boolean) => void)[] = [];

  /** Saves are written one after another, so that none is overtaken by an older one. */
  private lastSave = Promise.resolve();
  private writing = 0;

  constructor(private readonly worlds: Worlds, private readonly hooks: HostingHooks = {}, private readonly pulse?: Pulse) {}

  all(): IterableIterator<Room> { return this.rooms.values(); }
  get(id: string): Room | undefined { return this.rooms.get(id); }
  /** Players in all worlds together. */
  count(): number { return [...this.rooms.values()].reduce((n, room) => n + room.players.size, 0); }
  /** Worlds with somebody in them, not counting `besides`. */
  busy(besides: string): number { return [...this.rooms.values()].filter((r) => r.players.size && r.id !== besides).length; }
  /** Everybody in every world whose game is this session. */
  inSession(session: string): (readonly [Room, Player])[] {
    return [...this.rooms.values()].flatMap((room) => [...room.players.values()].filter((p) => p.session === session).map((p) => [room, p] as const));
  }

  /** Opens a saved world, or joins the one already open. */
  open(id: string): Room | undefined {
    const open = this.rooms.get(id);
    if (open || !this.worlds.get(id)) return open;
    const state = this.worlds.open(id);
    const spawn = findSpawn(state.seed, state.gen);
    const players: Room['players'] = new Map();
    const game = new Game(state, spawn, {
      players: () => players.values(),
      send: (p, msg) => this.send(p as Player, msg),
      // Not through `room`, which doesn't exist yet while saved entities are put back.
      broadcast: (msg) => { for (const p of players.values()) this.send(p, msg); },
      flushEdits: () => this.flushEdits(room, 'player'),
    });
    const room: Room = { id, state, game, spawn, players, history: [], working: 0 };
    this.rooms.set(id, room);
    return room;
  }

  send(p: Player, msg: ServerMessage): void {
    if (p.ws.readyState !== p.ws.OPEN) return;
    if (p.ws.bufferedAmount > MAX_WAITING) p.ws.terminate();
    else p.ws.send(JSON.stringify(msg));
  }
  broadcast(room: Room, msg: ServerMessage, except?: string): void { for (const p of room.players.values()) if (p.id !== except) this.send(p, msg); }
  info(p: Player): PlayerInfo { return { id: p.id, name: p.name, look: p.look, pos: p.pos, yaw: p.yaw, pitch: p.pitch, ...(isHost(p) ? { host: true } : {}) }; }
  flushEdits(room: Room, source: 'player' | 'agent'): void {
    const edits = room.state.drainEdits();
    if (edits.length) this.broadcast(room, { type: 'edits', edits, source });
  }
  remember({ history }: Room, said: Said): void {
    history.push(said);
    if (history.length > 30) history.shift();
  }

  /** Somebody came in: the others are told, and the game. */
  joined(room: Room, player: Player): void {
    room.players.set(player.id, player);
    try { this.worlds.played(room.id); } catch (err) { console.error('could not note the time played:', err); }
    this.hooks.players?.(this.count());
    this.hooks.visitor?.(player.session);
  }

  /** Called whenever somebody has left. `replaced`: the same game is coming straight back. */
  whenLeft(listener: (room: Room, player: Player, replaced: boolean) => void): void { this.leavers.push(listener); }

  /** `replaced`: the same game is coming straight back, so an invitation stays. */
  leave(room: Room, player: Player, replaced = false): void {
    if (!room.players.delete(player.id)) return;
    room.game.left(player);
    this.broadcast(room, { type: 'player_leave', id: player.id });
    this.broadcast(room, { type: 'chat', role: 'system', from: 'game', text: `${player.name} left.` });
    if (!room.players.size) {
      // Whatever they did, the time of day and the weather have moved on.
      room.state.dirty = true;
      void this.save(room);
    }
    for (const listener of this.leavers) listener(room, player, replaced);
    this.hooks.players?.(this.count());
  }

  /** Stops a player's connection at once and takes them out. */
  drop(room: Room, player: Player, tell: ServerMessage, replaced = false): void {
    this.send(player, tell);
    player.ws.removeAllListeners('message');
    player.ws.close(1000, 'gone');
    const gone = setTimeout(() => player.ws.terminate(), TURNED_AWAY_MS);
    player.ws.on('close', () => clearTimeout(gone));
    this.leave(room, player, replaced);
  }

  private tellHost(player: Player, text: string): void { this.send(player, { type: 'chat', role: 'system', from: 'game', text }); }
  /** Once for each host. */
  tellUnsaved(room: Room): void {
    if (!room.unsaved) return;
    for (const p of room.players.values()) {
      if (!isHost(p) || room.unsaved.has(p)) continue;
      room.unsaved.add(p);
      this.tellHost(p, NOT_SAVED);
    }
  }

  /**
   * Writes the world, if it has changed, as it is when its turn comes: at once, unless another is being written. Done
   * when it is on the disk, or could not be. Never fails.
   */
  save(room: Room): Promise<void> {
    if (room.toSave) return room.toSave;
    const now = !this.writing;
    this.writing++;
    const run = now ? this.write(room) : this.lastSave.then(() => { room.toSave = undefined; return this.write(room); });
    if (!now) room.toSave = run;
    this.lastSave = run.finally(() => { this.writing--; });
    return this.lastSave;
  }

  private async write(room: Room): Promise<void> {
    if (!room.state.dirty) return;
    room.saving = true;
    try {
      // With nobody to hold up it is done in one go: a host stops the clock soon after the last player has left.
      const times = this.count() ? await this.worlds.saveAside(room.id, room.state) : this.worlds.save(room.id, room.state);
      this.pulse?.saved(times);
    } catch (err) {
      console.error('autosave failed:', err);
      room.unsaved ??= new Set();
      this.tellUnsaved(room);
      this.hooks.saveFailed?.();
      return;
    } finally { room.saving = false; }
    this.hooks.saved?.();
    if (!room.unsaved) return;
    room.unsaved = undefined;
    for (const p of room.players.values()) if (isHost(p)) this.tellHost(p, SAVED_AGAIN);
  }

  /** Writes out what has changed, as the timer does. */
  async saveAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].map(async (room) => { await this.save(room); this.letGo(room); }));
  }

  /** Closes a world if nobody is there, the helper has finished (a leaver's request can still be running) and it is saved. */
  private letGo(room: Room): boolean {
    if (room.players.size || room.working || room.saving || room.toSave || room.state.dirty) return false;
    if (this.rooms.get(room.id) === room) this.rooms.delete(room.id);
    return true;
  }

  /** Lets go of a world that nobody has open, so that its folder can be moved. */
  async shut(id: string): Promise<boolean> {
    const room = this.rooms.get(id);
    if (!room) return true;
    if (room.players.size || room.working) return false;
    await this.save(room);
    return this.letGo(room);
  }

  tick(): void { for (const room of this.rooms.values()) if (room.players.size) room.game.tick(); }
}
