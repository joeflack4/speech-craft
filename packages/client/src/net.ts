/** The connection to the server, with nothing about drawing or the page in it. */
import type { ClientMessage, ServerMessage } from '@speech-craft/shared';

/** As much of a WebSocket as is used here, so that tests can make one up. */
export interface NetSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: ((e?: { reason?: string }) => void) | null;
}
const OPEN = 1;

/** How long to wait before each try at coming back. The last one is used from then on. */
export const WAITS = [500, 1000, 2000, 4000, 8000, 10_000];
/** A try that gets nowhere in this long is given up. */
export const TRY_MS = 10_000;
/** A goodbye the server doesn't answer in this long is not waited for. */
export const GOODBYE_MS = 1000;
export const NO_ROOM = 'There is no room just now. Try again in a while.';
export const IDLE = 'You were away for a while. Press Play to come back.';

/** `back`: the connection was lost. `refused`: the server would not let us in, and said why. */
export type NetState = 'idle' | 'connecting' | 'in' | 'back' | 'refused';
export type Handlers = { [T in ServerMessage['type']]?: (msg: Extract<ServerMessage, { type: T }>) => void };

export interface NetOptions {
  open(url: string): NetSocket;
  handlers: Handlers;
  /** Every message, before its handler. */
  before?(msg: ServerMessage): void;
  /** Whether a lost connection should be made again from here. If not, `closed` hears of it. */
  comesBack?(): boolean;
  /** The line dropped and is being made again. */
  lost?(): void;
  /** Another try failed; `tries` of them so far. */
  failed?(tries: number): void;
  /** The connection ended for good. `wasIn`: we had been let in. `refusal`: what the server said, if it turned us away. */
  closed(how: { wasIn: boolean; refusal: string }): void;
}

export class Net {
  state: NetState = 'idle';
  private socket: NetSocket | null = null;
  private url = '';
  private hello: (() => ClientMessage) | null = null;
  private refusal = '';
  private lastError = '';
  /** The server has said it is ending this for good: its next words say why. */
  private ending = false;
  private wasIn = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private heard = 0;

  constructor(private readonly options: NetOptions) {}

  /** `hello` is what to say once the line is open, each time. */
  connect(url: string, hello: () => ClientMessage): void {
    this.stop();
    this.url = url;
    this.hello = hello;
    this.wasIn = false;
    this.tries = 0;
    this.state = 'connecting';
    this.attempt();
  }

  /** What can't be sent now is dropped: it would be stale later. */
  send(msg: ClientMessage): void {
    if (this.state === 'in' && this.socket?.readyState === OPEN) this.socket.send(JSON.stringify(msg));
  }

  /** Try again at once, such as when the computer says it is online again. */
  now(): void {
    if (this.state === 'back' && !this.socket && this.timer !== undefined) this.attempt();
  }

  /** Gives up on a line that has gone silent. */
  drop(): void {
    if (this.socket) this.ended();
  }

  /** How long since the server said anything. */
  quietFor(): number { return Date.now() - this.heard; }

  /** Stops listening, such as when the page is about to be left. */
  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.release();
    this.state = 'idle';
  }

  /**
   * Says goodbye, and resolves once the server has heard it. A page that is only loaded again may go without a word when
   * the computer is busy: the server takes that for a cut line and keeps the player in the world for half a minute.
   */
  leave(): Promise<void> {
    const { socket } = this;
    this.stop();
    if (socket?.readyState !== OPEN) return Promise.resolve();
    return new Promise((done) => {
      const late = setTimeout(done, GOODBYE_MS);
      socket.onclose = () => { clearTimeout(late); done(); };
      socket.close();
    });
  }

  private release(): void {
    const socket = this.socket;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    this.socket = null;
  }

  private attempt(): void {
    clearTimeout(this.timer);
    this.refusal = this.lastError = '';
    this.ending = false;
    const socket = (this.socket = this.options.open(this.url));
    this.timer = this.wasIn ? setTimeout(() => this.drop(), TRY_MS) : undefined;
    socket.onopen = () => socket.send(JSON.stringify(this.hello!()));
    socket.onmessage = (e) => this.receive(JSON.parse(e.data));
    socket.onclose = (e) => this.ended(e?.reason);
  }

  private ended(reason?: string): void {
    const socket = this.socket!;
    this.release();
    // An open line that has gone silent is left as it is. Closing it would be a goodbye, if that got through, and the
    // server would not keep our place; the next connection takes it over instead.
    if (socket.readyState !== OPEN) socket.close();
    clearTimeout(this.timer);
    this.timer = undefined;
    // The server put us out on purpose, such as for a join from somewhere else: coming back would undo that.
    if (reason === 'gone') this.refusal ||= this.lastError;
    if (this.refusal) {
      this.state = 'refused';
      this.options.closed({ wasIn: this.wasIn, refusal: this.refusal });
      return;
    }
    const first = this.state === 'in';
    this.state = 'back';
    if (!this.wasIn || !this.options.comesBack?.()) {
      this.options.closed({ wasIn: this.wasIn, refusal: '' });
      return;
    }
    this.timer = setTimeout(() => this.attempt(), WAITS[Math.min(this.tries, WAITS.length - 1)]);
    if (first) this.options.lost?.();
    else this.options.failed?.(this.tries);
    this.tries++;
  }

  private receive(msg: ServerMessage): void {
    this.heard = Date.now();
    if (msg.type === 'welcome') {
      this.state = 'in';
      this.wasIn = true;
      this.tries = 0;
      clearTimeout(this.timer);
      this.timer = undefined;
    } else if (msg.type === 'error') {
      this.lastError = msg.message;
      if (this.state !== 'in' || this.ending) this.refusal = msg.message;
    } else if (msg.type === 'closing' && msg.why !== 'restart') {
      this.ending = true;
      this.refusal = msg.why === 'full' ? NO_ROOM : IDLE;
    }
    this.options.before?.(msg);
    (this.options.handlers[msg.type] as ((m: ServerMessage) => void) | undefined)?.(msg);
  }
}
