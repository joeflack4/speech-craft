/** Who may come in from another computer: the browser's invite code, the limits on wrong guesses, and limits on messages. */
import { randomInt, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { LETTERS, tidyCode } from './friends';

/** Codes no longer good that are remembered, so that a browser still holding one isn't taken for a guesser. */
const OLD_KEPT = 50;
export const CODE_COOKIE = 'speech-craft-code';

export const newCode = (): string => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('').match(/.{4}/g)!.join('-');

/** Wrong codes in the last minute: so many from one address, and so many from everyone. */
export class Guesses {
  private wrong: [number, string][] = [];
  constructor(private readonly each = 30, private readonly all = 30) {}
  tooMany(from = ''): boolean {
    const now = Date.now();
    this.wrong = this.wrong.filter(([t]) => now - t < 60_000);
    return this.wrong.length >= this.all || this.wrong.filter(([, who]) => who === from).length >= this.each;
  }
  miss(from = ''): void { this.wrong.push([Date.now(), from]); }
}

/** The browser's code, kept in the data folder so that it is the same after a restart. */
export class BrowserCode {
  private saved: { code: string; old: string[] };
  private readonly file: string;

  /** `fixed`: the code is set from outside, so it is neither kept in a file nor changed here. */
  constructor(private readonly dir: string, readonly fixed?: string) {
    this.file = join(dir, 'browser-code.json');
    if (fixed) { this.saved = { code: fixed, old: [] }; return; }
    try {
      const { code, old } = JSON.parse(readFileSync(this.file, 'utf8'));
      if (!/^[0-9A-Z]{4}(-[0-9A-Z]{4}){2}$/.test(code)) throw new Error('not a code');
      this.saved = { code, old: Array.isArray(old) ? old.filter((c) => typeof c === 'string') : [] };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('the invite code is new, as the saved one could not be read:', (err as Error).message);
      this.saved = { code: newCode(), old: [] };
      this.write();
    }
  }

  get code(): string { return this.saved.code; }
  /** Whether this was the code once. */
  was(given: string): boolean { return this.saved.old.some((c) => tidyCode(c) === tidyCode(given)); }
  renew(): void {
    if (this.fixed) return;
    this.saved = { code: newCode(), old: [...this.saved.old, this.saved.code].slice(-OLD_KEPT) };
    this.write();
  }

  private write(): void {
    try {
      mkdirSync(this.dir, { recursive: true });
      // For its owner only, where the system has such a thing.
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved), { mode: 0o600 });
      chmodSync(`${this.file}.tmp`, 0o600);
      renameSync(`${this.file}.tmp`, this.file);
    } catch (err) {
      console.error('the invite code could not be saved:', (err as Error).message);
    }
  }
}

/** The code a browser was given, kept in a cookie so that it stays out of addresses. */
export const cookieCode = (req: IncomingMessage): string => new RegExp(`(?:^|;)\\s*${CODE_COOKIE}=([0-9A-Z]{8,40})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1] ?? '';

/** `secure`: only over HTTPS, as at a host. */
export const codeCookie = (code: string, secure = false): string => `${CODE_COOKIE}=${tidyCode(code)}; Path=/; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Strict`;

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(tidyCode(a)), Buffer.from(tidyCode(b))];
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Whether what was typed or remembered is the code. The right one gets in however much others are guessing: it is far
 * too long to be found by trying. A wrong one counts as a guess. None at all, or one that was good before, doesn't.
 */
/** Whether this is the code, without counting a guess. */
export const isCode = (given: string, code: BrowserCode): boolean => !!given && same(given, code.code);

export function tryCode(guesses: Guesses, given: string, code: BrowserCode): 'ok' | 'none' | 'wrong' | 'wait' {
  if (given && same(given, code.code)) return 'ok';
  if (!given || code.was(given)) return 'none';
  if (guesses.tooMany()) return 'wait';
  guesses.miss();
  return 'wrong';
}

/** So many messages to Pip in a minute: from one game, and from one address if it is another computer's. */
export class AskLimit {
  private readonly times = new Map<string, number[]>();
  constructor(private readonly each = 20, private readonly address = 80) {}
  get size(): number { return this.times.size; }
  take(session: string, from?: string): boolean {
    const now = Date.now();
    for (const [key, list] of this.times) {
      const recent = list.filter((t) => now - t < 60_000);
      if (recent.length) this.times.set(key, recent);
      else this.times.delete(key);
    }
    const keys: [string, number][] = [[`${from ?? ''} ${session}`, this.each], ...(from === undefined ? [] : [[from, this.address] as [string, number]])];
    if (keys.some(([key, most]) => (this.times.get(key)?.length ?? 0) >= most)) return false;
    for (const [key] of keys) this.times.set(key, [...(this.times.get(key) ?? []), now]);
    return true;
  }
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
