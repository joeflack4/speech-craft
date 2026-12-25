/** What the environment says about where the server runs and how many it lets in. Read once, when the server starts. */
import { tidyCode } from './friends';

export interface Settings {
  /** At a host, behind its proxy: nobody is "on this computer". */
  hosted: boolean;
  /** What the owner types at a host. Undefined: there is no owner there. */
  ownerCode?: string;
  /** The invite code, if the environment fixes it. Without it the server makes its own and keeps it. */
  inviteCode?: string;
  /** Players in all worlds together. */
  maxPlayers: number;
  /** Players in one world. */
  maxPerWorld: number;
  /** Worlds with somebody in them at once. */
  maxWorldsOpen: number;
  /** A player who does nothing for this long is let go, so that an empty server can sleep. 0: never. */
  idleMinutes: number;
}

export const HOME = { maxPlayers: Infinity, maxPerWorld: 16, maxWorldsOpen: Infinity, idleMinutes: 0 };
export const HOSTED = { maxPlayers: 10, maxPerWorld: 6, maxWorldsOpen: 3, idleMinutes: 15 };

/** What a player is told when there is no room. Kind, and it says what to do. */
export const FULL_WORDS = {
  players: 'The game is full just now. Try again in a little while!',
  world: 'That world is full just now. Try another world, or come back in a little while!',
  idle: 'You were away for a while, so the game let you go. Come back whenever you like!',
  worlds: 'Too many worlds are open just now. Join a world that somebody is playing in, or come back in a little while!',
};

const on = (value: string | undefined) => !!value && !/^(0|false|no|off)$/i.test(value.trim());

function count(env: NodeJS.ProcessEnv, name: string, usual: number): number {
  const given = env[name]?.trim();
  if (!given) return usual;
  const n = Number(given);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a whole number of 1 or more.`);
  return n;
}

function minutes(env: NodeJS.ProcessEnv, name: string, usual: number): number {
  const given = env[name]?.trim();
  if (!given) return usual;
  const n = Number(given);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a number of minutes, or 0 for never.`);
  return n;
}

/** Throws for a setting that can't be right, so that a wrong one never runs unnoticed. Never repeats a code. */
export function readSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const hosted = on(env.HOSTED) || !!env.K_SERVICE;
  const usual = hosted ? HOSTED : HOME;
  const ownerCode = env.OWNER_CODE?.trim() || undefined;
  if (ownerCode && ownerCode.length < 8) throw new Error('OWNER_CODE must be at least 8 characters.');
  const inviteCode = env.INVITE_CODE?.trim() || undefined;
  if (inviteCode && !/^[0-9A-Z]{8,40}$/.test(tidyCode(inviteCode))) throw new Error('INVITE_CODE must be 8 to 40 letters and digits.');
  return {
    hosted, ownerCode, inviteCode,
    maxPlayers: count(env, 'MAX_PLAYERS', usual.maxPlayers),
    maxPerWorld: count(env, 'MAX_PLAYERS_PER_WORLD', usual.maxPerWorld),
    maxWorldsOpen: count(env, 'MAX_WORLDS_OPEN', usual.maxWorldsOpen),
    idleMinutes: minutes(env, 'IDLE_MINUTES', usual.idleMinutes),
  };
}
