import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { startServer } from './server';
import { readSettings } from './settings';

if (existsSync('.env')) process.loadEnvFile('.env');

const { hosted } = readSettings();
const clientDir = process.env.CLIENT_DIR
  || [resolve('packages/client/dist'), resolve(dirname(process.argv[1] ?? '.'), '../../client/dist')].find((p) => existsSync(p));

startServer({
  port: Number(process.env.PORT || 8080),
  // At a host, its proxy has to reach the server.
  host: process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1'),
  dataDir: resolve(process.env.DATA_DIR || 'data'),
  clientDir,
  seed: Number(process.env.WORLD_SEED || 1337),
}).then((server) => {
  console.log(`Speech Craft server on http://localhost:${server.port}`);
  // What a host prints is kept, so the code stays out of it.
  if (hosted) console.log('Hosted: friends open the link and type the invite code.');
  else if (server.addresses.length) console.log(`Others on your network open ${server.addresses.join(' or ')} and type the code ${server.code}`);
  else console.log('Only this computer can open it. To let others in, set HOST=0.0.0.0 (see the README).');
  const stop = () => { void server.close().then(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch((err) => { console.error(err); process.exit(1); });
