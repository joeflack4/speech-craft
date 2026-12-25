/**
 * What only the hosted version does: keeps a copy of the saves in a storage bucket, and tells the owner when it gets busy.
 * The server knows nothing of buckets or phones. It calls these hooks, and each is cheap and never throws.
 *
 * Environment (all optional; without HOSTED nothing here runs):
 * - HOSTED=1            this is the hosted version
 * - BACKUP_BUCKET       the storage bucket the saves are copied to
 * - BACKUP_PREFIX       a folder inside it (default `data/`)
 * - ALERT_NTFY_TOPIC    the ntfy topic for the owner's phone (a secret)
 */
import { join } from 'node:path';
import { Alerts } from './alerts';
import { Backup, bucketStore, type Store } from './backup';

export interface HostingHooks {
  /** After the number of players changes, with the new total across all worlds. */
  players?(count: number): void;
  /** Somebody was refused because the server, the worlds or a world was full. */
  turnedAway?(): void;
  /** Somebody got in. `id` is anything that stays the same for one person (a session id). Only a salted hash is kept, for a day. */
  visitor?(id: string): void;
  /** A world or a settings file was written to DATA_DIR. It is copied up a moment later, off the game's beat. */
  saved?(): void;
  /** A save threw. */
  saveFailed?(): void;
}

export interface Hosting {
  hooks: HostingHooks;
  /** Call after the server has closed and saved: copies the saves up one last time. */
  stop(): Promise<void>;
}

const quiet = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => { try { fn(...args); } catch (err) { console.error('hosting hook failed:', (err as Error).message); } };

/** Fetches the saves into `dataDir` (so call it before the worlds are read) and returns the hooks. */
export async function startHosting(env: NodeJS.ProcessEnv, dataDir: string, made: { store?: Store; alerts?: Alerts; log?: (line: string) => void } = {}): Promise<Hosting> {
  if (!env.HOSTED || env.HOSTED === '0') return { hooks: {}, stop: async () => {} };
  const log = made.log ?? ((line: string) => console.log(line));
  const alerts = made.alerts ?? new Alerts({ topic: env.ALERT_NTFY_TOPIC, file: join(dataDir, 'alerts.json') });

  const store = made.store ?? (env.BACKUP_BUCKET ? bucketStore(env.BACKUP_BUCKET, env.BACKUP_PREFIX ?? 'data/') : undefined);
  let backup: Backup | undefined;
  if (store) {
    backup = new Backup({ dir: dataDir, store, onError: (err) => { console.error('backup failed:', err.message); alerts.backupFailed(); } });
    try {
      log(`fetched ${await backup.restore()} saved files`);
    } catch (err) {
      alerts.backupFailed();
      await alerts.settle();
      throw err;
    }
    backup.start();
  } else {
    log('no BACKUP_BUCKET: saves stay on this disk only');
  }
  await alerts.load();
  alerts.onKept(() => backup?.changed());

  return {
    hooks: {
      players: quiet((count) => alerts.players(count)),
      turnedAway: quiet(() => alerts.turnedAway()),
      visitor: quiet((id) => alerts.visitor(id)),
      saved: quiet(() => backup?.changed()),
      saveFailed: quiet(() => alerts.saveFailed()),
    },
    async stop() {
      await alerts.settle();
      if (backup && !(await backup.stop())) log('the last backup did not finish');
      await alerts.settle();
    },
  };
}
