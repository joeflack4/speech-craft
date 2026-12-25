/**
 * Tells the owner's phone when the hosted server gets busy or can't save. One short push through ntfy.
 * The words are fixed: no names, no addresses, nothing a player typed. At most one of each kind an hour.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type AlertKind = 'busy' | 'full' | 'visitors' | 'save' | 'backup';

export const ALERT_TEXT: Record<AlertKind, string> = {
  busy: 'Speech Craft is busy: 8 or more players are on.',
  full: 'Speech Craft is full: somebody was turned away.',
  visitors: 'Speech Craft has had more than 30 different visitors today.',
  save: 'Speech Craft could not save a world.',
  backup: 'Speech Craft could not copy its saves to the backup.',
};

export interface AlertOptions {
  /** The ntfy topic. Without one, nothing is ever sent. */
  topic?: string;
  /** Only for tests. Anything but ntfy.sh is refused unless `anyServer` is set. */
  server?: string;
  anyServer?: boolean;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  /** Players at which "busy" is sent. */
  busyAt?: number;
  /** Different visitors in a day (UTC) above which "visitors" is sent. */
  visitorsOver?: number;
  /** The quiet time after an alert of one kind. */
  quietMs?: number;
  /** Where the day's count and the last sending times are kept, so a server that slept still knows. Kept in DATA_DIR. */
  file?: string;
}

interface Kept { day: string; salt: string; seen: string[]; last: Partial<Record<AlertKind, number>> }

export class Alerts {
  readonly #url: string | undefined;
  readonly #fetch: typeof globalThis.fetch;
  readonly #now: () => number;
  readonly #busyAt: number;
  readonly #visitorsOver: number;
  readonly #quietMs: number;
  readonly #file: string | undefined;
  #kept: Kept;
  #seen = new Set<string>();
  #writing: Promise<void> = Promise.resolve();
  #onKept: () => void = () => {};
  /** Every push that is still on its way, for tests and for stopping. */
  #sending = new Set<Promise<void>>();

  constructor(options: AlertOptions = {}) {
    const server = (options.server ?? 'https://ntfy.sh').replace(/\/+$/, '');
    if (!options.anyServer && server !== 'https://ntfy.sh') throw new Error('alerts only go to ntfy.sh');
    const topic = options.topic?.trim();
    this.#url = topic ? `${server}/${encodeURIComponent(topic)}` : undefined;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? Date.now;
    this.#busyAt = options.busyAt ?? 8;
    this.#visitorsOver = options.visitorsOver ?? 30;
    this.#quietMs = options.quietMs ?? 3_600_000;
    this.#file = options.file;
    this.#kept = this.#fresh();
  }

  /** Reads what an earlier run kept. A missing or spoiled file just starts the count again. */
  async load(): Promise<void> {
    if (!this.#file) return;
    try {
      const kept = JSON.parse(await readFile(this.#file, 'utf8')) as Kept;
      if (typeof kept?.day !== 'string' || typeof kept.salt !== 'string' || !Array.isArray(kept.seen)) return;
      const last: Kept['last'] = {};
      for (const kind of Object.keys(ALERT_TEXT) as AlertKind[]) if (typeof kept.last?.[kind] === 'number') last[kind] = kept.last[kind];
      this.#kept = { day: kept.day, salt: kept.salt, seen: kept.seen.filter((s) => typeof s === 'string').slice(0, 5000), last };
      this.#seen = new Set(this.#kept.seen);
    } catch { /* nothing kept yet */ }
  }

  /** Called after the kept file is written (the backup copies it up). */
  onKept(fn: () => void): void { this.#onKept = fn; }

  /** The number of players changed. */
  players(count: number): void { if (count >= this.#busyAt) this.#fire('busy'); }
  /** Somebody didn't fit. */
  turnedAway(): void { this.#fire('full'); }
  saveFailed(): void { this.#fire('save'); }
  backupFailed(): void { this.#fire('backup'); }

  /** Somebody came in. `id` is anything that stays the same for one person; only a salted hash is kept, for the day. */
  visitor(id: string): void {
    this.#today();
    const hash = createHash('sha256').update(this.#kept.salt).update(id).digest('base64url').slice(0, 16);
    if (this.#seen.has(hash)) return;
    this.#seen.add(hash);
    this.#kept.seen.push(hash);
    if (this.#seen.size > this.#visitorsOver) this.#fire('visitors');
    this.#keep();
  }

  /** Different visitors so far today. */
  get visitorsToday(): number { this.#today(); return this.#seen.size; }

  /** Waits for pushes and the kept file. */
  async settle(): Promise<void> {
    await Promise.all([...this.#sending]);
    await this.#writing;
  }

  #fresh(): Kept {
    return { day: new Date((this.#now ?? Date.now)()).toISOString().slice(0, 10), salt: randomBytes(16).toString('base64url'), seen: [], last: {} };
  }

  #today(): void {
    const day = new Date(this.#now()).toISOString().slice(0, 10);
    if (this.#kept.day === day) return;
    this.#kept = { ...this.#fresh(), last: this.#kept.last };
    this.#seen = new Set();
  }

  #fire(kind: AlertKind): void {
    const now = this.#now();
    const last = this.#kept.last[kind];
    if (last !== undefined && now - last < this.#quietMs) return;
    this.#kept.last[kind] = now;
    this.#keep();
    if (!this.#url) return;
    const sending = this.#fetch(this.#url, { method: 'POST', body: ALERT_TEXT[kind], headers: { Title: 'Speech Craft', Tags: 'video_game' }, signal: AbortSignal.timeout(10_000) })
      .then((res) => { if (!res.ok) console.error(`alert "${kind}" was not taken (${res.status})`); })
      // The address holds the topic, so the error itself is not printed.
      .catch(() => { console.error(`alert "${kind}" could not be sent`); })
      .finally(() => { this.#sending.delete(sending); });
    this.#sending.add(sending);
  }

  #keep(): void {
    const file = this.#file;
    if (!file) return;
    this.#writing = this.#writing.then(async () => {
      try {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify(this.#kept));
        await rename(`${file}.tmp`, file);
        this.#onKept();
      } catch (err) {
        console.error('could not keep the alert counts:', (err as Error).message);
      }
    });
  }
}
