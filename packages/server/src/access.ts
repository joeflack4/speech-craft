/**
 * Who may come in, who runs the game, and where a request really comes from. Two kinds: on somebody's own computer
 * the owner is whoever sits at it; at a host nobody is, and the owner is whoever typed the owner code.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Me } from '@speech-craft/shared';
import { BrowserCode, Guesses, codeCookie, cookieCode, isCode, tryCode } from './door';
import type { Parents } from './parents';
import type { Settings } from './settings';

/** `none`: no code yet. `off`: nobody may come in from elsewhere. */
export type May = 'ok' | 'none' | 'wrong' | 'wait' | 'off';
export interface Typed { may: May; cookie?: string }

export interface Access {
  readonly hosted: boolean;
  /** The one who runs the game: the grown-up switches, the worlds, "Invite friends", removing a player. */
  isOwner(req: IncomingMessage): boolean;
  /** What the limits count by. Undefined for this computer itself, which has none. */
  addressOf(req: IncomingMessage): string | undefined;
  /** May this request come in? A wrong code counts as a guess. */
  mayEnter(req: IncomingMessage): May;
  /** For the page, so that it never guesses from its address. Counts no guesses. */
  me(req: IncomingMessage): Me;
  /** Somebody typed the invite code. `cookie` goes back in `Set-Cookie`. */
  typedCode(given: string): Typed;
  /** Somebody typed the owner code. `none`: there is no owner code here. */
  typedOwnerCode(given: string): Typed;
  /** Takes the owner's cookie away again. */
  readonly forgetOwner: string;
  /** Is this one of ours? Stops another site from using a visitor's cookies. */
  sameOrigin(req: IncomingMessage): boolean;
  /** Where others open the game, as far as this request shows. Empty when only this computer can. */
  publicAddress(req: IncomingMessage): string | undefined;
  /** A mark of this browser, to know whose world is whose. `cookie` is set when it had none yet. There are no accounts: clearing the cookies makes a new one. */
  browser(req: IncomingMessage): { mark: string; cookie?: string };
}

export const ME_COOKIE = 'speech-craft-me';
/** What is kept with a world is a mark made from the cookie, so that a look at the saves doesn't let anybody pose as its maker. */
const markOf = (id: string) => createHash('sha256').update(`${ME_COOKIE}:${id}`).digest('hex').slice(0, 24);

export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // non-browser clients
  try { return new URL(origin).host === host; } catch { return false; }
}

/** True for a page on this computer. The Host check stops a web site whose name points at 127.0.0.1. */
function isLocal(req: IncomingMessage): boolean {
  const from = req.socket.remoteAddress ?? '';
  return /^(::1|(::ffff:)?127\.)/.test(from) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '') && sameOrigin(req.headers.origin, req.headers.host);
}

/** The last hop of `X-Forwarded-For` is the one the host's proxy wrote; the ones before it are whatever the sender said. */
export function forwardedFor(req: IncomingMessage): string {
  const header = req.headers['x-forwarded-for'];
  const last = (Array.isArray(header) ? header.join(',') : header ?? '').split(',').map((part) => part.trim()).filter(Boolean).pop();
  return last && /^[0-9a-f.:]{2,45}$/i.test(last) ? last : req.socket.remoteAddress ?? '';
}

const OWNER_COOKIE = 'speech-craft-owner';
const digest = (text: string) => createHash('sha256').update(text).digest();
const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

/** What differs between the two kinds. */
interface Kind {
  hosted: boolean;
  isOwner(req: IncomingMessage): boolean;
  addressOf(req: IncomingMessage): string | undefined;
  typedOwnerCode(given: string): Typed;
  publicAddress(req: IncomingMessage): string | undefined;
}

function thisComputer(): Kind {
  return {
    hosted: false,
    isOwner: isLocal,
    addressOf: (req) => (isLocal(req) ? undefined : req.socket.remoteAddress ?? ''),
    typedOwnerCode: () => ({ may: 'none' }),
    publicAddress: () => undefined,
  };
}

function atHost(ownerCode: string | undefined): Kind {
  // The cookie holds a mark made from the code, not the code. It is the same after a restart.
  const mark = ownerCode ? createHash('sha256').update(`${OWNER_COOKIE}:${ownerCode}`).digest('hex') : '';
  const guesses = new Guesses();
  const given = (req: IncomingMessage) => new RegExp(`(?:^|;)\\s*${OWNER_COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1] ?? '';
  return {
    hosted: true,
    isOwner: (req) => !!mark && sameText(given(req), mark) && sameOrigin(req.headers.origin, req.headers.host),
    addressOf: forwardedFor,
    typedOwnerCode: (typed) => {
      if (!ownerCode) return { may: 'none' };
      // As with the invite code: the right one gets in however much others are guessing.
      if (typed && sameText(typed.trim(), ownerCode)) return { may: 'ok', cookie: `${OWNER_COOKIE}=${mark}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict` };
      if (!typed) return { may: 'none' };
      if (guesses.tooMany()) return { may: 'wait' };
      guesses.miss();
      return { may: 'wrong' };
    },
    publicAddress: (req) => (req.headers.host ? `https://${req.headers.host}` : undefined),
  };
}

export function makeAccess(settings: Settings, parents: Parents, code: BrowserCode): Access {
  const kind = settings.hosted ? atHost(settings.ownerCode) : thisComputer();
  const guesses = new Guesses();
  return {
    ...kind,
    mayEnter: (req) => (kind.isOwner(req) ? 'ok' : parents.switches.friends ? tryCode(guesses, cookieCode(req), code) : 'off'),
    me: (req) => {
      const owner = kind.isOwner(req);
      return { owner, hosted: kind.hosted, needsCode: !owner && !(parents.switches.friends && isCode(cookieCode(req), code)) };
    },
    typedCode: (given) => {
      if (!parents.switches.friends) return { may: 'off' };
      const may = tryCode(guesses, given, code);
      return may === 'ok' ? { may, cookie: codeCookie(given, kind.hosted) } : { may };
    },
    forgetOwner: `${OWNER_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
    browser: (req) => {
      const had = new RegExp(`(?:^|;)\\s*${ME_COOKIE}=([0-9a-f]{32})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1];
      if (had) return { mark: markOf(had) };
      const id = randomBytes(16).toString('hex');
      return { mark: markOf(id), cookie: `${ME_COOKIE}=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict${kind.hosted ? '; Secure' : ''}` };
    },
    sameOrigin: (req) => sameOrigin(req.headers.origin, req.headers.host),
  };
}
