/** Who may come in from another computer: the browser's invite code, the limit on wrong guesses, and limits on messages. */
import { randomInt } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { LETTERS, tidyCode } from './friends';

/** Wrong codes allowed in a minute, over everyone. */
const MAX_WRONG = 30;
const COOKIE = 'speech-craft-code';

export const newCode = (): string => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('').match(/.{4}/g)!.join('-');

export class Guesses {
  private wrong: number[] = [];
  /** True when there have been too many: even the right code waits then. */
  get tooMany(): boolean {
    const now = Date.now();
    this.wrong = this.wrong.filter((t) => now - t < 60_000);
    return this.wrong.length >= MAX_WRONG;
  }
  miss(): void { this.wrong.push(Date.now()); }
}

/** The code a browser was given, kept in a cookie so that it stays out of addresses. */
export const cookieCode = (req: IncomingMessage): string => new RegExp(`(?:^|;)\\s*${COOKIE}=([0-9A-Z]{12})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1] ?? '';

export const codeCookie = (code: string): string => `${COOKIE}=${tidyCode(code)}; Path=/; HttpOnly; SameSite=Strict`;

/** Whether what was typed or remembered is the code. A wrong one counts as a guess; none at all doesn't. */
export function tryCode(guesses: Guesses, given: string, code: string): 'ok' | 'none' | 'wrong' | 'wait' {
  if (!given) return 'none';
  if (guesses.tooMany) return 'wait';
  if (tidyCode(given) === tidyCode(code)) return 'ok';
  guesses.miss();
  return 'wrong';
}

/** True if only this computer can reach a server listening on `host`. */
export const onlyHere = (host: string): boolean => /^(127\.|localhost$|::1$)/.test(host);

/** What others type into their browser to reach a server listening on `host`. */
export function browserAddresses(host: string, port: number): string[] {
  const all = host === '0.0.0.0' || host === '::'
    ? Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => i.address)
    : [host];
  return all.map((address) => `http://${address}:${port}`);
}

/** How fast one connection may send anything at all: far more than a game does. */
export function messageLimit(most = 300, each = 100): () => boolean {
  let left = most;
  let at = Date.now();
  return () => {
    const now = Date.now();
    left = Math.min(most, left + ((now - at) / 1000) * each);
    at = now;
    if (left < 1) return false;
    left--;
    return true;
  };
}
