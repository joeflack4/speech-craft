/**
 * "Invite friends": opens one world to other computers on the same network, behind a short code. The code holds the
 * host's address and a random key, so there is nothing else to type. Nothing listens on the network until it is asked to.
 */
import { randomInt } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import WebSocket from 'ws';
import type { InviteCode, ServerMessage } from '@speech-craft/shared';
import { PROTOCOL } from '@speech-craft/shared';
import { OFF, VisitFilter, type Parents } from './parents';
import { MAX_WAITING, TURNED_AWAY_MS } from './rooms';

/** The code has room for four ports. The first free one is used. */
export const FRIEND_PORTS = [38420, 38421, 38422, 38423];
const KEY_BITS = 26;
/** No I, L, O or U, which are easy to misread. */
export const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;

export interface Invite { address: string; port: number; key: number }

export const newKey = () => randomInt(2 ** KEY_BITS);

export function encodeInvite({ address, port, key }: Invite): string {
  let n = address.split('.').reduce((sum, part) => sum * 256n + BigInt(part), 0n);
  n = (((n << 2n) | BigInt(FRIEND_PORTS.indexOf(port))) << BigInt(KEY_BITS)) | BigInt(key);
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++, n >>= 5n) out = LETTERS[Number(n & 31n)] + out;
  return out.match(/.{4}/g)!.join('-');
}

/** A typed code without small letters, spaces and look-alike letters. */
export const tidyCode = (text: string): string => text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

/** Null for anything that isn't a code. */
export function decodeInvite(text: string): Invite | null {
  const clean = tidyCode(text);
  if (clean.length !== CODE_LENGTH) return null;
  let n = 0n;
  for (const letter of clean) {
    const value = LETTERS.indexOf(letter);
    if (value < 0) return null;
    n = (n << 5n) | BigInt(value);
  }
  const key = Number(n & ((1n << BigInt(KEY_BITS)) - 1n));
  n >>= BigInt(KEY_BITS);
  const port = FRIEND_PORTS[Number(n & 3n)];
  n >>= 2n;
  const address = [24n, 16n, 8n, 0n].map((shift) => Number((n >> shift) & 255n)).join('.');
  return { address, port, key };
}

/** The address this computer uses to reach the rest of the network. Connecting a UDP socket sends nothing. */
function mainAddress(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const done = (address?: string) => { try { socket.close(); } catch { /* closed */ } resolve(address); };
    socket.once('error', () => done());
    socket.connect(53, '192.0.2.1', () => done(socket.address().address));
  });
}

/** A code for each network this computer is on, the usual one first. */
export async function inviteCodes(port: number, key: number): Promise<InviteCode[]> {
  const main = await mainAddress();
  const found = Object.entries(networkInterfaces())
    .flatMap(([network, list]) => (list ?? []).map((i) => ({ network, address: i.address, usable: i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.') })))
    .filter((i) => i.usable)
    .sort((a, b) => Number(b.address === main) - Number(a.address === main));
  return found.map(({ network, address }) => ({ network, code: encodeInvite({ address, port, key }) }));
}

const SAY = {
  code: "That code isn't right. Check it with your friend.",
  old: 'That code is not right any more. Ask your friend for a new one.',
  version: 'You and your friend need the same version of Speech Craft.',
  odd: "The other game sent something this one can't read, so your visit has ended.",
  unreachable: "Couldn't reach your friend's game. Check that you are both on the same Wi-Fi, and that your friend's game is open and allowed through the firewall.",
};

/** Tells our page why not, and ends it. `gone`: it was in, and must not come back by itself. */
export function refuse(page: WebSocket, message: string, reason: 'refused' | 'gone' = 'refused'): void {
  if (page.readyState !== page.OPEN) return;
  page.send(JSON.stringify({ type: 'error', message } satisfies ServerMessage));
  page.close(1008, reason);
}

/** How the two kinds of visit differ. */
export interface Visit {
  /** What to say when the other game can't be reached, or turned the line down with this status. Nothing: the page is only cut off. */
  unreachable(status?: number): string | undefined;
  /** The other game may keep the place of a page that is cut off. */
  resumes?: boolean;
  /** Sees each message first. An answer ends the visit, with those words. */
  ends?(raw: string): Promise<string> | undefined;
}

/**
 * Passes messages between our own page and a game elsewhere. Going through our own server keeps the page, its settings
 * and its microphone local, and holds the visit to this computer's switches.
 */
export function pass(page: WebSocket, there: WebSocket, parents: Parents, { unreachable, resumes, ends }: Visit): void {
  const filter = new VisitFilter(parents);
  const waiting: string[] = [];
  let open = false;
  /** Nothing is passed on any more, either way. */
  let over = false;
  const cut = (reason: string) => page.close(1000, reason);
  const fail = (status?: number) => { const why = unreachable(status); if (why) refuse(page, why); else cut('away'); };
  /** Ends it from here. Neither side is waited for longer than a moment. */
  const end = (why: string) => {
    if (over) return;
    over = true;
    refuse(page, why, 'gone');
    if (open) there.close(); else there.terminate();
    setTimeout(() => { page.terminate(); there.terminate(); }, TURNED_AWAY_MS).unref();
  };
  const off = () => end(OFF.friends);
  parents.visits.add(off);
  page.on('error', () => page.terminate());
  page.on('message', (data) => {
    if (over) return;
    if (!parents.switches.friends) { off(); return; }
    const { send, answer } = filter.out(data.toString());
    if (answer) page.send(JSON.stringify(answer));
    if (send === undefined) return;
    if (open) there.send(send);
    else if (waiting.length < 20) waiting.push(send);
  });
  // 1006: the page never said goodbye.
  page.on('close', (code) => { parents.visits.delete(off); if (open && !(resumes && code === 1006)) there.close(); else there.terminate(); });
  there.on('open', () => { open = true; for (const m of waiting.splice(0)) there.send(m); });
  there.on('message', (data) => {
    if (page.readyState !== page.OPEN || over) return;
    if (!parents.switches.friends) { off(); return; }
    // Too far behind on what was sent to it, as in `Rooms.send`.
    if (page.bufferedAmount > MAX_WAITING) { page.terminate(); return; }
    try {
      const raw = data.toString();
      const last = ends?.(raw);
      if (last) { over = true; void last.then((why) => refuse(page, why)); return; }
      const kept = filter.in(raw);
      if (kept !== null) page.send(kept);
    } catch { end(SAY.odd); }
  });
  there.on('unexpected-response', (req, res) => { req.destroy(); fail(res.statusCode); });
  there.on('error', () => { if (!open) fail(); });
  // 'gone': put out on purpose, so the page must not come back by itself.
  there.on('close', (_code, reason) => { if (open && !over) cut(reason.toString() === 'gone' ? 'gone' : 'left'); });
}

/** Joins a friend's world with their code. */
export function relay(page: WebSocket, code: string, parents: Parents): void {
  if (!parents.switches.friends) { refuse(page, OFF.friends); return; }
  const invite = decodeInvite(code);
  if (!invite) { refuse(page, SAY.code); return; }
  const friend = new WebSocket(`ws://${invite.address}:${invite.port}/friend?key=${invite.key}&v=${PROTOCOL}`, { handshakeTimeout: 7000, maxPayload: 64 * 1024 * 1024 });
  pass(page, friend, parents, { unreachable: (status) => (status === 426 ? SAY.version : status ? SAY.old : SAY.unreachable) });
}
