import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { startHosting } from './hosting';
import { startServer } from './server';
import { readSettings } from './settings';

if (existsSync('.env')) process.loadEnvFile('.env');

const { hosted } = readSettings();
const clientDir = process.env.CLIENT_DIR
  || [resolve('packages/client/dist'), resolve(dirname(process.argv[1] ?? '.'), '../../client/dist')].find((p) => existsSync(p));

// The villager room has a throwaway world in a folder of its own, whatever DATA_DIR says.
const dataDir = resolve(process.env.VILLAGER_ROOM === '1' && !hosted ? process.env.VILLAGER_ROOM_DATA || '.villager-room/data' : process.env.DATA_DIR || 'data');

// At a host the saved worlds are fetched first: the disk there is empty whenever the server wakes.
/** Set once the server runs. Another copy taking the saves over stops this one, as a host's own stop does. */
let stop: () => void = () => { process.exit(0); };

startHosting(hosted ? { ...process.env, HOSTED: '1' } : process.env, dataDir, { onLost: () => stop() }).then(async (hosting) => {
  const server = await startServer({
    port: Number(process.env.PORT || 8080),
    // At a host, its proxy has to reach the server.
    host: process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    clientDir,
    seed: Number(process.env.WORLD_SEED || 1337),
    hosting: hosting.hooks,
  });
  console.log(`Speech Craft server on http://localhost:${server.port}`);
  // What a host prints is kept, so the code stays out of it.
  if (hosted) console.log('Hosted: friends open the link and type the invite code.');
  else if (server.addresses.length) console.log(`Others on your network open ${server.addresses.join(' or ')} and type the code ${server.code}`);
  else console.log('Only this computer can open it. To let others in, set HOST=0.0.0.0 (see the README).');
  let stopping = false;
  stop = () => {
    if (stopping) return;
    stopping = true;
    // A host gives ten seconds. Save, then copy the saves away, and leave before it pulls the plug.
    setTimeout(() => process.exit(1), 9_000).unref();
    void server.close().then(() => hosting.stop()).then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch((err) => { console.error(err); process.exit(1); });
