/** A bad network in one process: it sits between a bot and the server and adds delay, stalls and cuts. */
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

export interface Link {
  /** Nothing more reaches the player; the server's sends back up as they would for a slow reader. */
  stall(): void;
  resume(): void;
  /** Ends it at once, with whatever was on the way lost. */
  cut(): void;
}

export async function startProxy(port: number, { delayMs = 0, jitterMs = 0 } = {}) {
  const links: Link[] = [];
  const sockets = new Set<Socket>();
  /** Passes bytes on late, and always in the order they came. */
  const pass = (from: Socket, to: Socket) => {
    let last = 0;
    const send = (act: () => void) => {
      if (!delayMs && !jitterMs) { act(); return; }
      last = Math.max(last, Date.now() + delayMs + Math.random() * jitterMs);
      setTimeout(act, last - Date.now());
    };
    from.on('data', (data) => send(() => { if (!to.destroyed) to.write(data); }));
    from.on('end', () => send(() => to.end()));
  };
  const server = createServer((down) => {
    const up = connect(port, '127.0.0.1');
    for (const s of [down, up]) {
      sockets.add(s);
      s.on('error', () => {});
      s.on('close', () => { sockets.delete(s); (s === down ? up : down).destroy(); });
    }
    pass(down, up);
    pass(up, down);
    links.push({ stall: () => up.pause(), resume: () => up.resume(), cut: () => { down.destroy(); up.destroy(); } });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    /** One for each connection, oldest first. */
    links,
    async close(): Promise<void> {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
