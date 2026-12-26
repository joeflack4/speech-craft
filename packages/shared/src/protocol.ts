import type { CallResult, Emote } from './agent-contract';
import { isBlockId } from './blocks';
import type { Safety } from './parents';
import { readLook, writeLook } from './person';
import { HEIGHT } from './terrain';
import type { EntityChange, EntityView, Vitals } from './entities';
import type { Edit, Vec3 } from './types';
import type { SettingsPatch, WorldSettings } from './world-settings';

export const MAX_TEXT = 300;
export const MAX_NAME = 20;
export const DAY_SECONDS = 600;

export interface PlayerState { pos: Vec3; yaw: number; pitch: number }
/** `host`: plays on the computer that runs the game, so can't be removed. `look` is written as in person.ts. */
export interface PlayerInfo extends PlayerState { id: string; name: string; look?: string; host?: boolean }

/** What the player is looking at when they talk to the helper. */
export interface PlayerView extends PlayerState { hit?: { block: Vec3; adjacent: Vec3 } | null }

/** A saved world, as the title screen lists it. `lastPlayed` is in milliseconds, 0 for never. */
export interface WorldInfo {
  id: string;
  name: string;
  lastPlayed: number;
  /** Whose it is, for the one who asks: `made` came with the game, `mine` they made, `other` somebody else did. */
  kind?: 'made' | 'mine' | 'other';
  /** The name its maker played under when it was made. */
  by?: string;
  /** How many are in it right now. */
  players?: number;
}
/** A world that was deleted and can still be brought back. */
export interface DeletedWorld { id: string; name: string; deletedAt: number }

/** Goes up when messages or blocks change, so that two versions that don't fit together say so. */
export const PROTOCOL = 39;

/** A code that lets friends join, and the network it works on. */
export interface InviteCode { network: string; code: string }
/** What "Invite friends" is doing: which world is open to others, if any. */
export interface Hosting {
  world: string | null;
  codes: InviteCode[];
  /** When browsers on other computers may join: where they go, and what they type. */
  browser?: { addresses: string[]; code: string };
}

/** How long a player whose connection dropped is kept, so that the same `session` can take them up again. */
export const RESUME_MS = 30_000;
export type ClosingWhy = 'restart' | 'idle' | 'full';

/**
 * The answer of `GET /api/me`, so that the page never guesses from its address. `owner`: may use the grown-up
 * switches, the world list's rename and delete, and "Invite friends". `hosted`: the server runs at a host, behind its
 * proxy, not on somebody's own computer. `needsCode`: type the invite code (`POST /api/code`) before anything else.
 * A hosted owner types the owner code at `POST /api/owner` with `{ code }`. `protocol` is the server's `PROTOCOL`, for an
 * app that comes to play online; servers from before that don't say it.
 */
export interface Me { owner: boolean; hosted: boolean; needsCode: boolean; protocol?: number }

/**
 * The app's way to the web version's worlds, `GET /api/online`. `joined`: the invite code is kept. `allowed`: "Playing with
 * friends" is on. `delay`: how long the online game takes to answer while playing there, in milliseconds.
 */
export interface OnlineState { joined: boolean; allowed: boolean; delay: number | null }
/** `GET /api/online/worlds`. */
export interface OnlineList { worlds: WorldInfo[]; deleted: DeletedWorld[] }

export type ClientMessage =
  /**
   * `session` is a random id the client keeps for its tab, so the helper remembers "it" across reconnects, and so that
   * coming back within `RESUME_MS` takes up the same player. `v` is the page's `PROTOCOL`: a page whose `v` is not the
   * server's is told to `reload`. A hello without `v` is let in.
   */
  | { type: 'hello'; name: string; look?: string; session?: string; world?: string; v?: number }
  | ({ type: 'state' } & PlayerState)
  /** Carry on as another character. A new name has its own bag, bed and pets, as if that player had joined here. */
  | { type: 'character'; name: string; look: string }
  | { type: 'edit'; x: number; y: number; z: number; block: number }
  | { type: 'chat'; text: string }
  /** `online`: a grown-up has read the notice, so models may see this. `quiet`: other players may not. */
  | { type: 'agent_request'; text: string; view: PlayerView; online?: boolean; quiet?: boolean }
  | { type: 'attack'; id: string }
  /** The use button (right click) on an entity or a block. */
  | { type: 'interact'; id?: string; block?: Vec3 }
  | { type: 'respawn' }
  /** The host ends another player's visit. */
  | { type: 'remove'; id: string }
  | { type: 'settings'; patch: SettingsPatch }
  /** For a feature's own messages; see registerClientMessage. The data is untrusted. */
  | { type: 'feature'; name: string; data?: unknown };

/** Something going on in the whole world, such as a raid. `elapsed` is in seconds, for those who join in the middle. */
export interface WorldEvent { name: string; payload: Record<string, unknown>; elapsed: number }

export type AgentEvent =
  | { type: 'agent_event'; requesterId: string; stage: 'thinking'; detail?: string }
  /** What the helper thinks is meant, sent before anything changes so it can look there. */
  | { type: 'agent_event'; requesterId: string; stage: 'focus'; focusPosition: Vec3 }
  | {
      type: 'agent_event'; requesterId: string; stage: 'result'; reply: string; emote: Emote;
      focusPosition?: Vec3; results: CallResult[]; trace: unknown[]; blocked?: { reason: string };
    };

export type ServerMessage =
  /** `resumed`: the same player as before the connection dropped (same id, place, health and bag). Others saw nothing. */
  | { type: 'welcome'; id: string; name: string; world: string; seed: number; gen: number; spawn: Vec3; edits: Edit[]; players: PlayerInfo[]; time: number; settings: WorldSettings; entities: EntityView[]; vitals: Vitals; events: WorldEvent[]; safety: Safety; host: boolean; resumed?: boolean }
  | { type: 'player_join'; player: PlayerInfo }
  | ({ type: 'player_state'; id: string } & PlayerState)
  | { type: 'player_leave'; id: string }
  /** Somebody is another character now. Sent to that player too, with the name they really got. */
  | { type: 'character'; id: string; name: string; look: string }
  | { type: 'edits'; edits: Edit[]; source: 'player' | 'agent' }
  | { type: 'chat'; role: 'user' | 'agent' | 'system'; from: string; text: string }
  | AgentEvent
  | { type: 'teleport'; pos: Vec3 }
  | { type: 'give'; block: number }
  | { type: 'time'; time: number }
  | { type: 'error'; message: string }
  /** The host has ended your visit. */
  | { type: 'removed' }
  /** This page is from another version than the server. Load it again; the connection closes. */
  | { type: 'reload' }
  /** The server is about to end this connection on purpose. After `restart` and `idle`, try again; `full` means there is no room. */
  | { type: 'closing'; why: ClosingWhy }
  | { type: 'entity_spawn'; entities: EntityView[] }
  | { type: 'entity_update'; changes: EntityChange[] }
  | { type: 'entity_remove'; ids: string[]; died: boolean }
  | { type: 'entity_damage'; id: string; amount: number; hp: number }
  /** Your own health. */
  | { type: 'vitals'; vitals: Vitals }
  /** Someone was hurt. `push` is a shove in blocks a second, for that player's own game to apply. */
  | { type: 'player_damage'; id: string; amount: number; cause: string; push?: Vec3 }
  | { type: 'player_death'; id: string; name: string; cause: string }
  | { type: 'player_respawn'; id: string }
  | { type: 'settings'; settings: WorldSettings }
  /** A parent changed a switch. */
  | { type: 'safety'; safety: Safety }
  | ({ type: 'world_event'; active: boolean } & WorldEvent)
  | { type: 'feature'; name: string; data?: unknown };

const num = (v: unknown, limit = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit;
const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => num(n));
const intVec = (v: unknown): v is Vec3 => vec(v) && v.every(Number.isInteger);
const entityId = (v: unknown): v is string => typeof v === 'string' && /^e\d{1,12}$/.test(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export function cleanText(s: string, max = MAX_TEXT): string {
  // Strip control characters and collapse whitespace.
  return s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Parses and validates an incoming client message; returns null for anything malformed. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let m: any;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'hello':
      if (typeof m.name !== 'string') return null;
      return {
        type: 'hello', name: cleanText(m.name, MAX_NAME),
        ...(typeof m.look === 'string' ? { look: writeLook(readLook(m.look)) } : {}),
        ...(typeof m.session === 'string' && /^[a-z0-9-]{8,40}$/i.test(m.session) ? { session: m.session } : {}),
        ...(typeof m.world === 'string' && /^[a-z0-9-]{1,40}$/i.test(m.world) ? { world: m.world } : {}),
        ...(Number.isInteger(m.v) && m.v >= 0 && m.v < 1e6 ? { v: m.v } : {}),
      };
    case 'state':
      return vec(m.pos) && num(m.yaw) && num(m.pitch) ? { type: 'state', pos: m.pos, yaw: m.yaw, pitch: m.pitch } : null;
    case 'character':
      return typeof m.name === 'string' ? { type: 'character', name: cleanText(m.name, MAX_NAME), look: writeLook(readLook(m.look)) } : null;
    case 'edit':
      return intVec([m.x, m.y, m.z]) && m.y > 0 && m.y < HEIGHT && isBlockId(m.block)
        ? { type: 'edit', x: m.x, y: m.y, z: m.z, block: m.block } : null;
    case 'chat':
      return text(m.text, MAX_TEXT) ? { type: 'chat', text: cleanText(m.text) } : null;
    case 'agent_request': {
      const v = m.view;
      if (!text(m.text, MAX_TEXT) || !v || !vec(v.pos) || !num(v.yaw) || !num(v.pitch)) return null;
      const hit = v.hit && intVec(v.hit.block) && intVec(v.hit.adjacent) ? { block: v.hit.block, adjacent: v.hit.adjacent } : null;
      return {
        type: 'agent_request', text: cleanText(m.text), view: { pos: v.pos, yaw: v.yaw, pitch: v.pitch, hit },
        ...(m.online === true ? { online: true } : {}), ...(m.quiet === true ? { quiet: true } : {}),
      };
    }
    case 'attack':
      return entityId(m.id) ? { type: 'attack', id: m.id } : null;
    case 'interact':
      if (entityId(m.id)) return { type: 'interact', id: m.id };
      return intVec(m.block) ? { type: 'interact', block: m.block } : null;
    case 'respawn':
      return { type: 'respawn' };
    case 'remove':
      return typeof m.id === 'string' && /^p\d{1,12}$/.test(m.id) ? { type: 'remove', id: m.id } : null;
    case 'settings':
      return m.patch && typeof m.patch === 'object' ? { type: 'settings', patch: m.patch } : null;
    case 'feature':
      return typeof m.name === 'string' && /^[a-z0-9:_-]{1,40}$/.test(m.name) ? { type: 'feature', name: m.name, data: m.data } : null;
    default:
      return null;
  }
}
