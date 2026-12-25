/** The connection to the server, with nothing about drawing or the page in it. */
import type { ClientMessage, ServerMessage } from '@speech-craft/shared';

/** As much of a WebSocket as is used here, so that tests can make one up. */
export interface NetSocket {
  readonly readyState: number;
  send(data: string): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: (() => void) | null;
}
const OPEN = 1;

/** `back`: the connection was lost. `refused`: the server would not let us in, and said why. */
export type NetState = 'idle' | 'connecting' | 'in' | 'back' | 'refused';
export type Handlers = { [T in ServerMessage['type']]?: (msg: Extract<ServerMessage, { type: T }>) => void };

export interface NetOptions {
  open(url: string): NetSocket;
  handlers: Handlers;
  /** Every message, before its handler. */
  before?(msg: ServerMessage): void;
  /** The connection ended. `wasIn`: we had been let in. `refusal`: what the server said, if it turned us away. */
  closed(how: { wasIn: boolean; refusal: string }): void;
}

export class Net {
  state: NetState = 'idle';
  private socket: NetSocket | null = null;
  private refusal = '';

  constructor(private readonly options: NetOptions) {}

  /** `hello` is what to say once the line is open. */
  connect(url: string, hello: () => ClientMessage): void {
    this.stop();
    this.refusal = '';
    this.state = 'connecting';
    const socket = (this.socket = this.options.open(url));
    socket.onopen = () => this.send(hello());
    socket.onmessage = (e) => this.receive(JSON.parse(e.data));
    socket.onclose = () => {
      const wasIn = this.state === 'in';
      this.state = this.refusal ? 'refused' : 'back';
      this.options.closed({ wasIn, refusal: this.refusal });
    };
  }

  /** What can't be sent now is dropped: it would be stale later. */
  send(msg: ClientMessage): void {
    if (this.socket?.readyState === OPEN) this.socket.send(JSON.stringify(msg));
  }

  /** Stops listening, such as when the page is about to be left. */
  stop(): void {
    if (this.socket) this.socket.onopen = this.socket.onmessage = this.socket.onclose = null;
    this.socket = null;
    this.state = 'idle';
  }

  private receive(msg: ServerMessage): void {
    if (msg.type === 'welcome') this.state = 'in';
    else if (msg.type === 'error' && this.state !== 'in') this.refusal = msg.message;
    this.options.before?.(msg);
    (this.options.handlers[msg.type] as ((m: ServerMessage) => void) | undefined)?.(msg);
  }
}
