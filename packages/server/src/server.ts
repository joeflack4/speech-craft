/** Puts the server together: the web routes, who may come in, the open worlds, the connections, Pip and the friends' party. */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { Agent } from '@speech-craft/shared';
import { makeAccess } from './access';
import { loadModeration, makeHelper, type Helper } from './agent';
import { makeConnections } from './connection';
import { BrowserCode, browserAddresses, onlyHere } from './door';
import { useNameCheck } from './features/animals';
import { useMarkerCheck } from './features/map';
import './features';
import { villagerRoom } from './features/villager-room';
import { TICK } from './game';
import type { HostingHooks } from './hosting';
import { Online, onlineAddress, type SecretBox } from './online';
import { Parents } from './parents';
import { Party } from './party';
import type { PipHealth } from './pip-health';
import { makePipTurn, pipStatus } from './pip-turn';
import { Pulse } from './pulse';
import { Rooms } from './rooms';
import { makeRoutes } from './routes';
import { readSettings } from './settings';
import { Sockets } from './sockets';
import { Worlds } from './worlds';

export interface ServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  clientDir?: string;
  seed?: number;
  agent?: Agent;
  /** Where the helper's keys, the kind of access and the limits come from. By default the process's variables. */
  env?: NodeJS.ProcessEnv;
  /** The helper for those whose words may not go to a model. By default `agent`. */
  offlineAgent?: Agent;
  /** The daily limits to watch for a given `agent`. */
  health?: PipHealth;
  /** Where "Invite friends" listens. Tests use 127.0.0.1. */
  friendsHost?: string;
  /** How often each connection is asked whether it is still there. */
  pingMs?: number;
  /** How long a player whose connection dropped is kept for coming back. By default `RESUME_MS`. */
  resumeMs?: number;
  /** What a hosted version wants to hear about: players, saves, those turned away. Each is cheap and never throws. */
  hosting?: HostingHooks;
  /** Encrypts what is kept for the online worlds. 'memory': it is not kept at all. Neither: it is kept as it is. */
  secretBox?: SecretBox | 'memory';
}

export async function startServer(options: ServerOptions = {}) {
  const dataDir = options.dataDir ?? 'data';
  const host = options.host ?? '127.0.0.1';
  const hooks = options.hosting ?? {};
  const settings = readSettings(options.env);
  // The developer's villager room (docs/villager-room.md). Never at a host.
  villagerRoom.on = (options.env ?? process.env).VILLAGER_ROOM === '1' && !settings.hosted;
  const worlds = new Worlds(dataDir, options.seed ?? 1337, settings.hosted ? 'Starter world' : 'My world');
  const helper: Helper = options.agent ? { agent: options.agent, offline: options.offlineAgent ?? options.agent, online: options.offlineAgent ? ['a model'] : [], kind: 'custom', deciders: [], health: options.health } : await makeHelper(dataDir, options.env);
  const parents = new Parents(dataDir);
  // At a host there is nothing to go on to.
  const online = settings.hosted ? undefined : await Online.load({ address: onlineAddress(options.env), file: join(dataDir, 'online.json'), parents, box: options.secretBox });
  const moderate = await loadModeration();
  useNameCheck(moderate);
  useMarkerCheck(moderate);

  const pulse = new Pulse(TICK * 1000);
  const rooms = new Rooms(worlds, hooks, pulse);
  const pip = pipStatus(parents, helper, rooms);
  /** What a browser on another computer has to type. The host can change it, and removing a player does. */
  const browserCode = new BrowserCode(dataDir, settings.inviteCode);
  const access = makeAccess(settings, parents, browserCode);
  const sockets = new Sockets(options.pingMs);
  const connections = makeConnections({
    settings, rooms, sockets, parents, access, browserCode, pip, moderate, hooks, online, host, resumeMs: options.resumeMs,
    party: () => party,
    handleAgent: makePipTurn({ rooms, parents, helper, pip, moderate }),
  });
  const party: Party = new Party({
    rooms, sockets, parents, access, browserCode, host,
    port: () => (http.address() as AddressInfo).port,
    friendsHost: (options.friendsHost ?? process.env.FRIENDS_HOST) || '0.0.0.0',
    connect: (ws, world, from) => connections.connect(ws, { from, owner: false, invitedTo: world }),
  });
  const http = createServer(makeRoutes({ settings, rooms, worlds, parents, access, browserCode, helper, pip, party, moderate, hooks, online, pulse, clientDir: options.clientDir, changeCode: connections.changeCode, dataDir, env: options.env ?? process.env }));
  connections.attach(http);

  // A limit ends with its day, with nobody asking anything.
  const autosave = setInterval(() => { void rooms.saveAll(); pip.tell(); }, 10_000);
  const ticker = setInterval(() => pulse.beat(() => rooms.tick(), !rooms.count()), TICK * 1000);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port ?? 8080, host, () => { http.off('error', reject); resolve(); });
  });

  return {
    port: (http.address() as AddressInfo).port,
    address: (http.address() as AddressInfo).address,
    /** For browsers on other computers, and where they go if they may come. */
    get code() { return browserCode.code; },
    /** Writes out what has changed, as the timer does. */
    saveAll: () => rooms.saveAll(),
    /** How the server keeps up. */
    pulse,
    /** For the random player (packages/bot): the open worlds, and a way in for a connection with no network under it. */
    rooms, connect: connections.connect,
    addresses: onlyHere(host) ? [] : browserAddresses(host, (http.address() as AddressInfo).port),
    async close(): Promise<void> {
      clearInterval(autosave);
      clearInterval(ticker);
      await connections.stop();
      party.uninvite();
      sockets.close();
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
      // After one that is still being written, so that the newest is the last.
      await rooms.saveAll();
    },
  };
}
