import { describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@speech-craft/shared';
import { Net, type NetSocket } from '../src/net';

class FakeSocket implements NetSocket {
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string): void { this.sent.push(JSON.parse(data)); }
  open(): void { this.readyState = 1; this.onopen?.(); }
  say(msg: object): void { this.onmessage?.({ data: JSON.stringify(msg) }); }
  drop(): void { this.readyState = 3; this.onclose?.(); }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const seen: string[] = [];
  const closed = vi.fn();
  const net = new Net({
    open: (url) => { const s = new FakeSocket(url); sockets.push(s); return s; },
    handlers: { time: (m) => seen.push(`time ${m.time}`), welcome: () => seen.push('welcome') },
    before: (m: ServerMessage) => seen.push(`before ${m.type}`),
    closed,
  });
  const join = () => net.connect('ws://x/ws', () => ({ type: 'hello', name: 'Ann' }));
  return { net, sockets, seen, closed, join };
}

describe('net', () => {
  it('says hello when the line opens, and is in once welcomed', () => {
    const { net, sockets, seen, join } = setup();
    expect(net.state).toBe('idle');
    join();
    expect(net.state).toBe('connecting');
    sockets[0].open();
    expect(sockets[0].sent).toEqual([{ type: 'hello', name: 'Ann' }]);
    sockets[0].say({ type: 'welcome' });
    expect(net.state).toBe('in');
    sockets[0].say({ type: 'time', time: 0.5 });
    sockets[0].say({ type: 'removed' });
    expect(seen).toEqual(['before welcome', 'welcome', 'before time', 'time 0.5', 'before removed']);
  });

  it('drops what cannot be sent', () => {
    const { net, sockets, join } = setup();
    net.send({ type: 'respawn' });
    join();
    net.send({ type: 'respawn' });
    sockets[0].open();
    expect(sockets[0].sent).toHaveLength(1);
  });

  it('tells being turned away from losing the line', () => {
    const { net, sockets, closed, join } = setup();
    join();
    sockets[0].open();
    sockets[0].say({ type: 'error', message: 'That world is full.' });
    sockets[0].drop();
    expect(closed).toHaveBeenLastCalledWith({ wasIn: false, refusal: 'That world is full.' });
    expect(net.state).toBe('refused');
    join();
    sockets[1].open();
    sockets[1].say({ type: 'welcome' });
    sockets[1].say({ type: 'error', message: 'Slow down' });
    sockets[1].drop();
    expect(closed).toHaveBeenLastCalledWith({ wasIn: true, refusal: '' });
    expect(net.state).toBe('back');
  });

  it('hears nothing more once stopped', () => {
    const { net, sockets, closed, join } = setup();
    join();
    net.stop();
    sockets[0].drop();
    expect(closed).not.toHaveBeenCalled();
    expect(net.state).toBe('idle');
  });
});
