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
  /**
   * Passes bytes on late, and always in the order they came. One queue and one timer for each direction: a timer for
   * each piece could let a later one overtake, which would swap whole messages.
   */
  const pass = (from: Socket, to: Socket) => {
    const queue: { at: number; act: () => void }[] = [];
    let timer: NodeJS.Timeout | undefined;
    const drain = () => {
      timer = undefined;
      while (queue.length && queue[0].at <= Date.now()) queue.shift()!.act();
      if (queue.length) timer = setTimeout(drain, queue[0].at - Date.now());
    };
    const send = (act: () => void) => {
      if (!delayMs && !jitterMs) { act(); return; }
      queue.push({ at: Math.max(queue.at(-1)?.at ?? 0, Date.now() + delayMs + Math.random() * jitterMs), act });
      timer ??= setTimeout(drain, queue[0].at - Date.now());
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
