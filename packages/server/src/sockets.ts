/** The connections themselves, before anybody is a player: taking them up, counting them, pinging them, turning them away. */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '@speech-craft/shared';
import { TURNED_AWAY_MS } from './rooms';

/** Counted connections (all but those of this computer itself), together and from one address. */
const MAX_CONNECTIONS = 64;
const PER_ADDRESS = 16;
const PING_MS = 30_000;

export function rejectUpgrade(socket: Duplex, status: string): void {
  socket.on('error', () => {});
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/** Null for an address that can't be read. */
export const urlOf = (req: IncomingMessage) => URL.parse(req.url ?? '/', 'http://x');

/** Says why, then ends the connection. */
export function turnAway(ws: WebSocket, message: string): void {
  ws.send(JSON.stringify({ type: 'error', message } satisfies ServerMessage));
  ws.close(1008, 'refused');
  const gone = setTimeout(() => ws.terminate(), TURNED_AWAY_MS);
  ws.on('close', () => clearTimeout(gone));
}

export class Sockets {
  // Large messages, such as everything built so far, go compressed.
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: { threshold: 64 * 1024, serverNoContextTakeover: true, clientNoContextTakeover: true, zlibDeflateOptions: { level: 1 } } });
  /** Counted connections, with their addresses, and those of them that haven't said hello. */
  private readonly others = new Map<WebSocket, string>();
  private readonly unnamed = new Set<WebSocket>();
  /** Those that were pinged and haven't been heard from since. */
  private readonly unheard = new WeakSet<WebSocket>();
  private readonly pinger: NodeJS.Timeout;

  constructor(pingMs = PING_MS) {
    /** Ends what no longer answers, such as a computer that dropped off the Wi-Fi. */
    this.pinger = setInterval(() => {
      for (const ws of this.wss.clients) {
        if (this.unheard.has(ws)) ws.terminate();
        else if (ws.readyState === ws.OPEN) { this.unheard.add(ws); ws.ping(); }
      }
    }, pingMs);
  }

  get clients(): Set<WebSocket> { return this.wss.clients; }
  /** Is there room for one more from this address? */
  roomFor(from: string): boolean { return this.others.size < MAX_CONNECTIONS && [...this.others.values()].filter((a) => a === from).length < PER_ADDRESS; }

  /** Every socket hears its errors from the start: an error that nobody listens for would end the program. */
  accept(req: IncomingMessage, socket: Duplex, head: Buffer, use: (ws: WebSocket) => void): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => ws.terminate());
      ws.on('pong', () => this.unheard.delete(ws));
      ws.on('message', () => this.unheard.delete(ws));
      use(ws);
    });
  }

  count(ws: WebSocket, from: string): void {
    this.others.set(ws, from);
    this.unnamed.add(ws);
    ws.on('close', () => { this.others.delete(ws); this.unnamed.delete(ws); });
  }
  /** It said hello. */
  named(ws: WebSocket): void { this.unnamed.delete(ws); }
  /** Ends those still at the door, such as when the code changes. */
  endUnnamed(): void { for (const ws of this.unnamed) ws.terminate(); }

  close(): void {
    clearInterval(this.pinger);
    for (const client of this.wss.clients) client.terminate();
    this.wss.close();
  }
}
