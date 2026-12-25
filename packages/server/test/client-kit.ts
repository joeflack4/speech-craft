/** A player over a real connection, for tests. */
import WebSocket from 'ws';
import type { ClientMessage, ServerMessage } from '@speech-craft/shared';

export type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

export class Client {
  readonly messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => { this.messages.push(JSON.parse(d.toString())); this.waiters.splice(0).forEach((w) => w()); });
  }
  static async join(port: number, name: string, world?: string, session?: string) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const client = new Client(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    client.send({ type: 'hello', name, world, session });
    return { client, welcome: await client.next('welcome') };
  }
  send(msg: ClientMessage) { this.ws.send(JSON.stringify(msg)); }
  async next<T extends ServerMessage['type']>(type: T, match: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
    for (;;) {
      const i = this.messages.findIndex((m) => m.type === type && match(m as Of<T>));
      if (i >= 0) return this.messages.splice(i, 1)[0] as Of<T>;
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
  /** A feature's message, by name. */
  async told(name: string): Promise<any> { return (await this.next('feature', (m) => m.name === name)).data; }
  close(): Promise<void> {
    return new Promise((resolve) => { this.ws.once('close', () => resolve()); this.ws.close(); });
  }
}
