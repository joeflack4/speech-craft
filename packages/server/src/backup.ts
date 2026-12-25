/**
 * Keeps a copy of DATA_DIR somewhere that outlives the server: a hosted server's own disk is wiped whenever it sleeps.
 * The saves themselves stay as they are (written to the disk, at once). This fetches the folder when the server wakes,
 * copies changed files up in the background, and once more when the server is told to stop.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Where the copies are kept. Names use `/`, whatever the disk uses. */
export interface Store {
  list(): Promise<{ name: string; md5?: string }[]>;
  get(name: string): Promise<Buffer>;
  put(name: string, data: Buffer): Promise<void>;
  remove(name: string): Promise<void>;
}

export interface BackupOptions {
  dir: string;
  store: Store;
  /** How often to look for changed files. */
  everyMs?: number;
  /** How long after `changed()` to copy. */
  soonMs?: number;
  /** Told once for each round that failed. Never given names or contents. */
  onError?: (err: Error) => void;
}

/** Half-written files (`x.tmp`, then renamed over `x`) are never copied. */
const skip = (name: string) => name.endsWith('.tmp');
const md5 = (data: Buffer) => createHash('md5').update(data).digest('base64');

export class Backup {
  readonly #dir: string;
  readonly #store: Store;
  readonly #everyMs: number;
  readonly #soonMs: number;
  readonly #onError: (err: Error) => void;
  /** What the store holds, as far as this server knows: name to md5. Only these are ever removed from it. */
  readonly #known = new Map<string, string>();
  /** Size and time of each file when it was last read, so unchanged files aren't read again. */
  readonly #seen = new Map<string, string>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #soon: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<boolean> | undefined;
  #again = false;
  #restored = false;

  constructor(options: BackupOptions) {
    this.#dir = options.dir;
    this.#store = options.store;
    this.#everyMs = options.everyMs ?? 30_000;
    this.#soonMs = options.soonMs ?? 2_000;
    this.#onError = options.onError ?? (() => {});
  }

  /** Fetches every kept file into the folder. Throws if it can't: starting with an empty folder would write a new world over the kept one. */
  async restore(tries = 3): Promise<number> {
    let last: unknown;
    for (let i = 0; i < tries; i++) {
      try {
        const items = (await this.#store.list()).filter((item) => !skip(item.name) && safe(item.name));
        for (const item of items) {
          const data = await this.#store.get(item.name);
          const file = join(this.#dir, ...item.name.split('/'));
          await mkdir(dirname(file), { recursive: true });
          await writeFile(`${file}.tmp`, data);
          await rename(`${file}.tmp`, file);
          this.#known.set(item.name, md5(data));
        }
        this.#restored = true;
        return items.length;
      } catch (err) {
        last = err;
        if (i < tries - 1) await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
    throw new Error(`could not fetch the saved worlds: ${(last as Error)?.message ?? last}`);
  }

  /** Starts copying in the background. Only after `restore()`. */
  start(): void {
    if (!this.#restored) throw new Error('fetch the saved worlds before backing up');
    if (this.#timer) return;
    this.#timer = setInterval(() => { void this.sync(); }, this.#everyMs);
    this.#timer.unref?.();
  }

  /** Something was saved: copy it up in a moment, not now. Costs nothing on the game's beat. */
  changed(): void {
    if (!this.#restored || this.#soon) return;
    this.#soon = setTimeout(() => { this.#soon = undefined; void this.sync(); }, this.#soonMs);
    this.#soon.unref?.();
  }

  /** Copies up what changed and removes what is gone. One round at a time; a call during a round waits for one more. True if all went well. */
  sync(): Promise<boolean> {
    if (!this.#restored) return Promise.resolve(false);
    if (this.#running) { this.#again = true; return this.#running; }
    const run = async (): Promise<boolean> => {
      let ok = true;
      do {
        this.#again = false;
        try {
          await this.#round();
        } catch (err) {
          ok = false;
          try { this.#onError(err as Error); } catch { /* the game goes on */ }
        }
      } while (this.#again);
      return ok;
    };
    this.#running = run().finally(() => { this.#running = undefined; });
    return this.#running;
  }

  /** Stops the timers and copies one last time. Call after the last save. */
  async stop(): Promise<boolean> {
    if (this.#timer) clearInterval(this.#timer);
    if (this.#soon) clearTimeout(this.#soon);
    this.#timer = this.#soon = undefined;
    if (!this.#restored) return false;
    if (this.#running) await this.#running;
    return this.sync();
  }

  async #round(): Promise<void> {
    const here = new Set<string>();
    let failed: Error | undefined;
    for (const name of await walk(this.#dir)) {
      here.add(name);
      try {
        const file = join(this.#dir, ...name.split('/'));
        const before = await stat(file);
        const mark = `${before.size}:${before.mtimeMs}`;
        if (this.#seen.get(name) === mark && this.#known.has(name)) continue;
        const data = await readFile(file);
        const after = await stat(file);
        // Written while it was read: leave it for the next round.
        if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) { this.#again = true; continue; }
        const sum = md5(data);
        if (this.#known.get(name) !== sum) {
          await this.#store.put(name, data);
          this.#known.set(name, sum);
        }
        this.#seen.set(name, mark);
      } catch (err) {
        // Gone between the listing and the read (a save renames files): the next round sees it right.
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') { here.delete(name); this.#again = true; continue; }
        failed ??= err as Error;
      }
    }
    for (const name of [...this.#known.keys()]) {
      if (here.has(name)) continue;
      try {
        await this.#store.remove(name);
        this.#known.delete(name);
        this.#seen.delete(name);
      } catch (err) {
        failed ??= err as Error;
      }
    }
    if (failed) throw failed;
  }
}

/** No climbing out of the folder, whatever the store says its files are called. */
function safe(name: string): boolean {
  return name.length > 0 && !name.startsWith('/') && !name.includes('\\') && !name.split('/').some((part) => part === '' || part === '.' || part === '..');
}

async function walk(dir: string, under = ''): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(join(dir, ...under.split('/').filter(Boolean)), { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const out: string[] = [];
  for (const entry of entries) {
    const name = under ? `${under}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await walk(dir, name));
    else if (entry.isFile() && !skip(entry.name)) out.push(name);
  }
  return out;
}

type Fetch = typeof globalThis.fetch;

/**
 * A Cloud Storage bucket, spoken to over HTTPS with the server's own identity (no key, no library).
 * `token` is for tests; on Cloud Run it comes from the metadata server.
 */
export function bucketStore(bucket: string, prefix = '', options: { fetch?: Fetch; token?: () => Promise<string>; timeoutMs?: number } = {}): Store {
  const fetch: Fetch = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const base = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o`;
  const up = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o`;
  let cached: { token: string; until: number } | undefined;
  const token = options.token ?? (async () => {
    if (cached && cached.until > Date.now()) return cached.token;
    const res = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`no identity for storage (${res.status})`);
    const body = await res.json() as { access_token: string; expires_in: number };
    cached = { token: body.access_token, until: Date.now() + Math.max(0, body.expires_in - 60) * 1000 };
    return cached.token;
  });
  const call = async (url: string, init: RequestInit = {}, missingOk = false) => {
    const res = await fetch(url, { ...init, headers: { ...init.headers as Record<string, string>, Authorization: `Bearer ${await token()}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok && !(missingOk && res.status === 404)) throw new Error(`storage said ${res.status}`);
    return res;
  };
  return {
    async list() {
      const out: { name: string; md5?: string }[] = [];
      let page = '';
      do {
        const query = new URLSearchParams({ prefix, fields: 'items(name,md5Hash),nextPageToken' });
        if (page) query.set('pageToken', page);
        const body = await (await call(`${base}?${query}`)).json() as { items?: { name: string; md5Hash?: string }[]; nextPageToken?: string };
        for (const item of body.items ?? []) if (item.name.length > prefix.length) out.push({ name: item.name.slice(prefix.length), md5: item.md5Hash });
        page = body.nextPageToken ?? '';
      } while (page);
      return out;
    },
    async get(name) {
      return Buffer.from(await (await call(`${base}/${encodeURIComponent(prefix + name)}?alt=media`)).arrayBuffer());
    },
    async put(name, data) {
      await call(`${up}?uploadType=media&name=${encodeURIComponent(prefix + name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(data) });
    },
    async remove(name) {
      await call(`${base}/${encodeURIComponent(prefix + name)}`, { method: 'DELETE' }, true);
    },
  };
}
