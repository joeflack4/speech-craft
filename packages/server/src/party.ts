/** The friends' party: one world opened to other computers on the network, on a port of its own, behind a short code. */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { WebSocket } from 'ws';
import { PROTOCOL, type Hosting } from '@speech-craft/shared';
import type { Access } from './access';
import { BrowserCode, Guesses, browserAddresses, onlyHere } from './door';
import { FRIEND_PORTS, decodeInvite, encodeInvite, inviteCodes, newKey } from './friends';
import { isHost } from './game';
import type { Parents } from './parents';
import type { Room, Rooms } from './rooms';
import { rejectUpgrade, urlOf, type Sockets } from './sockets';

export interface PartyDeps {
  rooms: Rooms;
  sockets: Sockets;
  parents: Parents;
  access: Access;
  browserCode: BrowserCode;
  /** What the game itself listens on, and its port once it does. */
  host: string;
  port(): number;
  /** Where the party listens. */
  friendsHost: string;
  /** A friend is in: `world` is the only one they can enter. */
  connect(ws: WebSocket, world: string, from: string): void;
}

export class Party {
  private party: { world: string; key: number; http: Server; codes: Hosting['codes']; sockets: Set<WebSocket> } | undefined;
  /** A friend's key is short enough to find by trying, so the limit holds even for the right one. */
  private readonly keyGuesses = new Guesses(30, 300);

  constructor(private readonly deps: PartyDeps) {
    // When the host goes, so does the invitation.
    deps.rooms.whenLeft((room, _player, replaced) => {
      if (!replaced && this.party?.world === room.id && ![...room.players.values()].some(isHost)) this.uninvite();
    });
  }

  /** What "Invite friends" is doing, and where browsers go. */
  hosting(req: IncomingMessage): Hosting {
    const { access, host, port, parents, browserCode } = this.deps;
    const here = access.publicAddress(req);
    const addresses = here ? [here] : onlyHere(host) ? [] : browserAddresses(host, port());
    return {
      world: this.party?.world ?? null, codes: this.party?.codes ?? [],
      ...(addresses.length && parents.switches.friends ? { browser: { addresses, code: browserCode.code } } : {}),
    };
  }

  async invite(room: Room): Promise<void> {
    const { sockets, parents } = this.deps;
    if (this.party?.world === room.id) return;
    this.uninvite();
    // Only the game itself is reachable here: no pages, no list of worlds.
    const server = createServer((_req, res) => { res.writeHead(404).end(); });
    const joined = new Set<WebSocket>();
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => socket.destroy());
      const url = urlOf(req);
      const from = req.socket.remoteAddress ?? '';
      const party = this.party;
      // Browsers always send an Origin; a friend's game never does.
      if (url?.pathname !== '/friend' || req.headers.origin || party?.http !== server || !sockets.roomFor(from)) { rejectUpgrade(socket, '403 Forbidden'); return; }
      if (this.keyGuesses.tooMany(from)) { rejectUpgrade(socket, '429 Too Many Requests'); return; }
      if (url.searchParams.get('key') !== String(party.key)) { this.keyGuesses.miss(from); rejectUpgrade(socket, '401 Unauthorized'); return; }
      if (url.searchParams.get('v') !== String(PROTOCOL)) { rejectUpgrade(socket, '426 Upgrade Required'); return; }
      sockets.accept(req, socket, head, (ws) => {
        joined.add(ws);
        ws.on('close', () => joined.delete(ws));
        sockets.count(ws, from);
        this.deps.connect(ws, room.id, from);
      });
    });
    let failure: unknown;
    for (const port of FRIEND_PORTS) {
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen({ port, host: this.deps.friendsHost, exclusive: true }, () => { server.off('error', reject); resolve(); });
        });
        failure = undefined;
        break;
      } catch (err) { failure = err; server.removeAllListeners('error'); }
    }
    if (failure) throw failure;
    server.on('error', (err) => console.error('friends server:', err));
    const key = newKey();
    const codes = await inviteCodes((server.address() as AddressInfo).port, key);
    if (this.party || !room.players.size || !parents.switches.friends) { server.close(); return; } // changed while we were starting
    this.party = { world: room.id, key, http: server, codes, sockets: joined };
  }

  uninvite(): void {
    if (!this.party) return;
    const { http: server, sockets } = this.party;
    this.party = undefined;
    for (const ws of sockets) ws.close(1000, 'closed');
    server.close();
    server.closeAllConnections();
  }

  /** New codes, so that the old ones don't let anybody back. Those who are in stay. */
  rekey(): void {
    if (!this.party) return;
    const key = (this.party.key = newKey());
    this.party.codes = this.party.codes.map((c) => ({ network: c.network, code: encodeInvite({ ...decodeInvite(c.code)!, key }) }));
  }
}
