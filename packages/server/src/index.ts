import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { startHosting } from './hosting';
import { startServer } from './server';
import { readSettings } from './settings';

if (existsSync('.env')) process.loadEnvFile('.env');

const { hosted } = readSettings();
const clientDir = process.env.CLIENT_DIR
  || [resolve('packages/client/dist'), resolve(dirname(process.argv[1] ?? '.'), '../../client/dist')].find((p) => existsSync(p));

const dataDir = resolve(process.env.DATA_DIR || 'data');

// At a host the saved worlds are fetched first: the disk there is empty whenever the server wakes.
startHosting(hosted ? { ...process.env, HOSTED: '1' } : process.env, dataDir).then(async (hosting) => {
  const server = await startServer({
    port: Number(process.env.PORT || 8080),
    // At a host, its proxy has to reach the server.
    host: process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    clientDir,
    seed: Number(process.env.WORLD_SEED || 1337),
    ...({ hosting: hosting.hooks } as object),
  });
  console.log(`Speech Craft server on http://localhost:${server.port}`);
  // What a host prints is kept, so the code stays out of it.
  if (hosted) console.log('Hosted: friends open the link and type the invite code.');
  else if (server.addresses.length) console.log(`Others on your network open ${server.addresses.join(' or ')} and type the code ${server.code}`);
  else console.log('Only this computer can open it. To let others in, set HOST=0.0.0.0 (see the README).');
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    // A host gives ten seconds. Save, then copy the saves away, and leave before it pulls the plug.
    setTimeout(() => process.exit(1), 9_000).unref();
    void server.close().then(() => hosting.stop()).then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch((err) => { console.error(err); process.exit(1); });
