/**
 * What only the hosted version does: keeps a copy of the saves in a storage bucket, and tells the owner when it gets busy.
 * The server knows nothing of buckets or phones. It calls these hooks, and each is cheap and never throws.
 *
 * Environment (all optional; without HOSTED nothing here runs):
 * - HOSTED=1            this is the hosted version
 * - BACKUP_BUCKET       the storage bucket the saves are copied to
 * - BACKUP_PREFIX       a folder inside it (default `data/`)
 * - BACKUP_LEASE_PREFIX  where the file that says which copy owns the saves is kept (default `lease/`)
 * - ALERT_NTFY_TOPIC    the ntfy topic for the owner's phone (a secret)
 */
import { join } from 'node:path';
import { Alerts } from './alerts';
import { Backup, bucketStore, type Store } from './backup';
import { Lease } from './lease';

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
  /** Call after the server has closed and saved: copies the saves up one last time, and hands them to the next copy. */
  stop(): Promise<void>;
}

export interface HostingMade {
  store?: Store;
  /** Where the file that says which copy owns the saves is kept. Without it (and without a bucket) there is no such file. */
  leaseStore?: Store;
  lease?: Partial<ConstructorParameters<typeof Lease>[0]>;
  alerts?: Alerts;
  log?: (line: string) => void;
  /** Another copy of the server has taken over the saves: send the players away and stop. */
  onLost?: () => void;
}

const quiet = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => { try { fn(...args); } catch (err) { console.error('hosting hook failed:', (err as Error).message); } };

/** Fetches the saves into `dataDir` (so call it before the worlds are read) and returns the hooks. */
export async function startHosting(env: NodeJS.ProcessEnv, dataDir: string, made: HostingMade = {}): Promise<Hosting> {
  if (!env.HOSTED || env.HOSTED === '0') return { hooks: {}, stop: async () => {} };
  const log = made.log ?? ((line: string) => console.log(line));
  const alerts = made.alerts ?? new Alerts({ topic: env.ALERT_NTFY_TOPIC, file: join(dataDir, 'alerts.json') });

  const store = made.store ?? (env.BACKUP_BUCKET ? bucketStore(env.BACKUP_BUCKET, env.BACKUP_PREFIX ?? 'data/') : undefined);
  const leaseStore = made.leaseStore ?? (!made.store && env.BACKUP_BUCKET ? bucketStore(env.BACKUP_BUCKET, env.BACKUP_LEASE_PREFIX ?? 'lease/') : undefined);
  let backup: Backup | undefined;
  let lease: Lease | undefined;
  /** Another copy wrote over a save: this one has lost them, whatever the lease says. */
  let beaten = false;
  let told = false;
  let stopped = false;
  const lost = (why: string) => {
    if (told) return;
    told = true;
    log(`another copy of the server has the saves now (${why}): stopping`);
    try { made.onLost?.(); } catch (err) { console.error('could not stop:', (err as Error).message); }
  };
  if (store) {
    if (leaseStore) {
      lease = new Lease({ store: leaseStore, ...made.lease, onLost: (how) => lost(how === 'handover' ? 'it asked for them' : 'it took them') });
      // Not before the last owner has written its last save.
      log(`the saves are this copy's (${await lease.acquire()})`);
    }
    backup = new Backup({
      dir: dataDir,
      store,
      // A moment after a save, while the last player's connection is still closing: a host stops the clock soon after.
      soonMs: 300,
      mayWrite: () => !beaten && (lease ? lease.mayWrite() : true),
      onConflict: () => { beaten = true; alerts.backupFailed(); lost('it wrote a save'); },
      onError: (err) => { console.error('backup failed:', err.message); alerts.backupFailed(); },
    });
    try {
      log(`fetched ${await backup.restore()} saved files`);
    } catch (err) {
      alerts.backupFailed();
      await alerts.settle();
      await lease?.release();
      throw err;
    }
    backup.start();
    lease?.start();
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
      if (stopped) return;
      stopped = true;
      await alerts.settle();
      // Look once more before the last copy: a server that slept may have been replaced meanwhile.
      await lease?.renew();
      if (backup) {
        if (beaten || (lease && !(await lease.mayWrite()))) {
          // Another copy owns the saves now. Writing here would put an older world over its newer one.
          backup.halt();
          log('the last backup was left out: another copy has the saves');
        } else if (!(await backup.stop())) log('the last backup did not finish');
      }
      await lease?.release();
      await alerts.settle();
    },
  };
}
