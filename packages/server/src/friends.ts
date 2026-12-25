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
  unreachable: "Couldn't reach your friend's game. Check that you are both on the same Wi-Fi, and that your friend's game is open and allowed through the firewall.",
};

/**
 * Joins a friend's world: passes messages between our own page and the friend's game. Going through our own server
 * keeps the page, its settings and its microphone local.
 */
export function relay(page: WebSocket, code: string, parents: Parents): void {
  const refuse = (message: string) => {
    if (page.readyState !== page.OPEN) return;
    page.send(JSON.stringify({ type: 'error', message } satisfies ServerMessage));
    page.close(1008, 'refused');
  };
  page.on('error', () => page.terminate());
  if (!parents.switches.friends) { refuse(OFF.friends); return; }
  const invite = decodeInvite(code);
  if (!invite) { refuse(SAY.code); return; }
  const filter = new VisitFilter(parents);
  const friend = new WebSocket(`ws://${invite.address}:${invite.port}/friend?key=${invite.key}&v=${PROTOCOL}`, { handshakeTimeout: 7000, maxPayload: 64 * 1024 * 1024 });
  const waiting: string[] = [];
  let open = false;
  page.on('message', (data) => {
    const { send, answer } = filter.out(data.toString());
    if (answer) page.send(JSON.stringify(answer));
    if (send === undefined) return;
    if (open) friend.send(send);
    else if (waiting.length < 20) waiting.push(send);
  });
  page.on('close', () => { if (open) friend.close(); else friend.terminate(); });
  friend.on('open', () => { open = true; for (const m of waiting.splice(0)) friend.send(m); });
  friend.on('message', (data) => {
    const kept = page.readyState === page.OPEN ? filter.in(data.toString()) : null;
    if (kept !== null) page.send(kept);
  });
  friend.on('unexpected-response', (req, res) => { req.destroy(); refuse(res.statusCode === 426 ? SAY.version : SAY.old); });
  friend.on('error', () => { if (!open) refuse(SAY.unreachable); });
  friend.on('close', () => { if (open) page.close(1000, 'friend left'); });
}
