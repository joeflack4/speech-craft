/** A player without a browser: it speaks the game's messages and keeps its own copy of the world. */
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { PROTOCOL, World, type ClientMessage, type EntityState, type ServerMessage, type Vec3 } from '@speech-craft/shared';

export type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
export type Welcome = Of<'welcome'>;

export interface BotOptions {
  name?: string;
  look?: string;
  world?: string;
  /** Kept by a browser for its tab. Give the same one to come back as the same player. */
  session?: string;
  /** The invite code, when the server is not this computer's. */
  code?: string;
  headers?: Record<string, string>;
  /** Where the socket is, such as `/join?code=…` for a friend's game. */
  path?: string;
  /** Show your own edits at once, as the game in a browser does. */
  optimistic?: boolean;
  /** Keep messages for `next`. Turn off for long runs, or they pile up. */
  keep?: boolean;
  timeout?: number;
}

/** Far outside anything built. An edit there is always refused, and only the sender hears of it. */
const BARRIER_X = 900_000;
let barriers = 0;

/** `http://host:port`, from a port on this computer or an address. */
export const addressOf = (where: number | string): string => (typeof where === 'number' ? `http://127.0.0.1:${where}` : where.replace(/\/+$/, ''));

/** The cookie that lets a browser on another computer in. */
export async function enterCode(where: number | string, code: string): Promise<string> {
  const res = await fetch(`${addressOf(where)}/api/code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  if (!res.ok) throw new Error(`the invite code was not accepted (${res.status})`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('the invite code was accepted but no cookie came back');
  return cookie;
}

export class Bot {
  /** Messages not yet taken by `next`. */
  readonly messages: ServerMessage[] = [];
  welcome!: Welcome;
  id = '';
  name = '';
  pos: Vec3 = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  /** The land with every change this player has been told of. */
  world!: World;
  /** The cells that were ever changed, as "x,y,z". */
  readonly changed = new Set<string>();
  readonly players = new Map<string, { name: string; pos: Vec3 }>();
  readonly entities = new Map<string, { kind: string; pos: Vec3; hp: number; state: EntityState }>();
  /** Messages received, and when the last change to the world arrived. */
  received = 0;
  lastEditAt = 0;
  /** Set once the connection has ended. */
  closed = false;
  /** Called for every message, after the bot has taken note of it. */
  onMessage?: (msg: ServerMessage) => void;
  private waiters: (() => void)[] = [];

  private constructor(readonly ws: WebSocket, readonly session: string, readonly options: BotOptions) {
    ws.on('message', (data) => this.take(JSON.parse(data.toString()) as ServerMessage));
    ws.on('close', () => { this.closed = true; this.wake(); });
    ws.on('error', () => {});
  }

  /** Connects and says hello, without waiting to be let in. */
  static async connect(where: number | string, options: BotOptions = {}): Promise<Bot> {
    const session = options.session ?? randomUUID();
    const headers = { ...options.headers, ...(options.code ? { Cookie: await enterCode(where, options.code) } : {}) };
    const ws = new WebSocket(`${addressOf(where).replace(/^http/, 'ws')}${options.path ?? '/ws'}`, { headers });
    const bot = new Bot(ws, session, options);
    await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
    return bot.hello();
  }

  /** A player over a connection that is open already, such as one with no network under it. */
  static over(ws: WebSocket, options: BotOptions = {}): Bot { return new Bot(ws, options.session ?? randomUUID(), options).hello(); }

  private hello(): this {
    const { name = 'Bot', look, world } = this.options;
    // `v` is the version of the messages; a server from before it was asked for takes no notice.
    this.send({ type: 'hello', name, look, world, session: this.session, v: PROTOCOL } as ClientMessage);
    return this;
  }

  static async join(where: number | string, options: BotOptions = {}): Promise<Bot> {
    const bot = await Bot.connect(where, options);
    await bot.next('welcome');
    return bot;
  }

  private take(msg: ServerMessage): void {
    this.received++;
    switch (msg.type) {
      case 'welcome':
        this.welcome = msg; this.id = msg.id; this.name = msg.name; this.pos = [...msg.spawn];
        this.world = new World(msg.seed, msg.gen);
        this.changed.clear();
        this.apply(msg.edits);
        for (const p of msg.players) this.players.set(p.id, { name: p.name, pos: p.pos });
        for (const e of msg.entities) this.entities.set(e.id, { kind: e.kind, pos: e.pos, hp: e.hp, state: e.state });
        break;
      case 'edits': this.apply(msg.edits); break;
      case 'player_join': this.players.set(msg.player.id, { name: msg.player.name, pos: msg.player.pos }); break;
      case 'player_state': { const p = this.players.get(msg.id); if (p) p.pos = msg.pos; break; }
      case 'player_leave': this.players.delete(msg.id); break;
      case 'teleport': this.pos = [...msg.pos]; break;
      case 'entity_spawn': for (const e of msg.entities) this.entities.set(e.id, { kind: e.kind, pos: e.pos, hp: e.hp, state: e.state }); break;
      case 'entity_update': for (const c of msg.changes) { const e = this.entities.get(c.id); if (e) { e.pos = c.pos ?? e.pos; e.hp = c.hp ?? e.hp; e.state = c.state ?? e.state; } } break;
      case 'entity_remove': for (const id of msg.ids) this.entities.delete(id); break;
    }
    // A barrier's answer is not news.
    const barrier = msg.type === 'edits' && msg.edits[0]?.[0] >= BARRIER_X;
    if (this.options.keep !== false || msg.type === 'welcome' || barrier) this.messages.push(msg);
    this.onMessage?.(msg);
    this.wake();
  }

  private apply(edits: readonly (readonly [number, number, number, number])[]): void {
    for (const [x, y, z, b] of edits) {
      if (x >= BARRIER_X) continue;
      this.world.setBlock(x, y, z, b);
      this.changed.add(`${x},${y},${z}`);
      this.lastEditAt = Date.now();
    }
  }

  private wake(): void { this.waiters.splice(0).forEach((w) => w()); }

  send(msg: ClientMessage): void { if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(msg)); }

  /** The first message of a kind that matches, waiting for it if need be. */
  async next<T extends ServerMessage['type']>(type: T, match: (m: Of<T>) => boolean = () => true, timeout = this.options.timeout ?? 15_000): Promise<Of<T>> {
    const until = Date.now() + timeout;
    for (;;) {
      const i = this.messages.findIndex((m) => m.type === type && match(m as Of<T>));
      if (i >= 0) return this.messages.splice(i, 1)[0] as Of<T>;
      const left = until - Date.now();
      const why = this.closed ? 'the connection closed' : left <= 0 ? `nothing in ${timeout} ms` : '';
      if (why) throw new Error(`${this.name || 'bot'} waited for ${type}, but ${why}. Got: ${this.messages.slice(-8).map((m) => (m.type === 'error' ? `error "${m.message}"` : m.type)).join(', ') || 'nothing'}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiters.push(() => { clearTimeout(timer); resolve(); });
      });
    }
  }
  /** A feature's message, by name. */
  async told(name: string): Promise<any> { return (await this.next('feature', (m) => m.name === name)).data; }

  /**
   * Returns once the server has handled everything sent so far, and everything it had sent back has arrived.
   * After every bot has done this once, doing it again brings each one what the others changed.
   */
  async barrier(): Promise<void> {
    const x = BARRIER_X + (barriers++ % 90_000);
    this.send({ type: 'edit', x, y: 20, z: 0, block: 0 });
    await this.next('edits', (m) => m.edits[0]?.[0] === x);
  }

  // ---- doing things ----

  moveTo(pos: Vec3, yaw = this.yaw, pitch = this.pitch): void {
    this.pos = [...pos]; this.yaw = yaw; this.pitch = pitch;
    this.send({ type: 'state', pos: this.pos, yaw, pitch });
  }

  /** Walks in a straight line, telling the server where it is along the way. */
  async walk(to: Vec3, steps = 5, everyMs = 20): Promise<void> {
    const from = this.pos;
    for (let i = 1; i <= steps; i++) {
      this.moveTo(from.map((v, k) => v + ((to[k] - v) * i) / steps) as Vec3);
      await new Promise((r) => setTimeout(r, everyMs));
    }
  }

  /** `block` 0 breaks what is there. */
  edit(x: number, y: number, z: number, block: number): void {
    if (this.options.optimistic) this.apply([[x, y, z, block]]);
    this.send({ type: 'edit', x, y, z, block });
  }
  place(x: number, y: number, z: number, block: number): void { this.edit(x, y, z, block); }
  break(x: number, y: number, z: number): void { this.edit(x, y, z, 0); }
  chat(text: string): void { this.send({ type: 'chat', text }); }
  attack(id: string): void { this.send({ type: 'attack', id }); }
  /** Asks Pip, and waits for the answer. */
  async ask(text: string): Promise<Extract<Of<'agent_event'>, { stage: 'result' }>> {
    this.send({ type: 'agent_request', text, view: { pos: this.pos, yaw: this.yaw, pitch: this.pitch } });
    return (await this.next('agent_event', (m) => m.stage === 'result' && m.requesterId === this.id)) as Extract<Of<'agent_event'>, { stage: 'result' }>;
  }

  leave(): Promise<void> {
    if (this.ws.readyState === this.ws.CLOSED) return Promise.resolve();
    return new Promise((resolve) => { this.ws.once('close', () => resolve()); this.ws.close(); });
  }
  close(): Promise<void> { return this.leave(); }
  /** The same game again: the same session, and by default the same name and world. */
  comeBack(where: number | string, options: BotOptions = {}): Promise<Bot> {
    return Bot.join(where, { ...this.options, name: this.name, world: this.welcome?.world, session: this.session, ...options });
  }
}

export interface Difference { at: string; a: number; b: number }

/** Where two bots' copies of one world disagree. */
export function differences(a: Bot, b: Bot): Difference[] {
  const out: Difference[] = [];
  for (const at of new Set([...a.changed, ...b.changed])) {
    const [x, y, z] = at.split(',').map(Number);
    const [mine, theirs] = [a.world.getBlock(x, y, z), b.world.getBlock(x, y, z)];
    if (mine !== theirs) out.push({ at, a: mine, b: theirs });
  }
  return out;
}

/** Waits until no bot has been told of a change for `quietMs`, so that flowing water has settled too. */
export async function settle(bots: Bot[], quietMs = 0, limitMs = 20_000): Promise<void> {
  const until = Date.now() + limitMs;
  for (;;) {
    for (let i = 0; i < 2; i++) await Promise.all(bots.map((b) => b.barrier()));
    if (Date.now() - Math.max(0, ...bots.map((b) => b.lastEditAt)) >= quietMs) return;
    if (Date.now() > until) throw new Error('the world did not stop changing');
    await new Promise((r) => setTimeout(r, Math.min(quietMs, 100)));
  }
}
