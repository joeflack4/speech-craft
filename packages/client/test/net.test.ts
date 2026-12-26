import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@speech-craft/shared';
import { GOODBYE_MS, IDLE, NO_ROOM, Net, TRY_MS, type NetSocket } from '../src/net';

class FakeSocket implements NetSocket {
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e?: { reason?: string }) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string): void { this.sent.push(JSON.parse(data)); }
  open(): void { this.readyState = 1; this.onopen?.(); }
  say(msg: object): void { this.onmessage?.({ data: JSON.stringify(msg) }); }
  close(): void { this.readyState = 3; }
  drop(reason = ''): void { this.readyState = 3; this.onclose?.({ reason }); }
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

  it('says goodbye before the page is left, so that the player is gone at once', async () => {
    vi.useFakeTimers();
    try {
      const { net, sockets, closed, join } = setup();
      const left = vi.fn();
      join();
      sockets[0].open();
      sockets[0].say({ type: 'welcome' });
      void net.leave().then(left);
      // Asked to close, and waited for.
      expect(sockets[0].readyState).toBe(3);
      await vi.advanceTimersByTimeAsync(0);
      expect(left).not.toHaveBeenCalled();
      sockets[0].drop();
      await vi.advanceTimersByTimeAsync(0);
      expect(left).toHaveBeenCalledTimes(1);
      // It is meant, so nothing tries to come back or says that the line was lost.
      await vi.advanceTimersByTimeAsync(60_000);
      expect([sockets.length, closed.mock.calls.length]).toEqual([1, 0]);

      // A server that doesn't answer is not waited for long, and with no line there is nobody to tell.
      join();
      sockets[1].open();
      void net.leave().then(left);
      await vi.advanceTimersByTimeAsync(GOODBYE_MS);
      await net.leave();
      expect(left).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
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

describe('coming back', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function joined() {
    const sockets: FakeSocket[] = [];
    const closed = vi.fn();
    const lost = vi.fn();
    const net = new Net({ open: (url) => { const s = new FakeSocket(url); sockets.push(s); return s; }, handlers: {}, comesBack: () => true, lost, closed });
    net.connect('ws://x/ws', () => ({ type: 'hello', name: 'Ann', session: 'abcdefgh' }));
    const welcome = () => { sockets.at(-1)!.open(); sockets.at(-1)!.say({ type: 'welcome' }); };
    welcome();
    return { net, sockets, closed, lost, welcome };
  }

  it('tries by itself, waiting longer each time, with the same session', () => {
    const { net, sockets, lost, closed, welcome } = joined();
    sockets[0].drop();
    expect(net.state).toBe('back');
    for (const [i, wait] of [500, 1000, 2000].entries()) {
      vi.advanceTimersByTime(wait - 1);
      expect(sockets).toHaveLength(i + 1);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(i + 2);
      if (i < 2) sockets.at(-1)!.drop();
    }
    welcome();
    expect(net.state).toBe('in');
    expect(sockets.at(-1)!.sent[0].session).toBe('abcdefgh');
    expect(lost).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    // The waits start over.
    sockets.at(-1)!.drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(5);
  });

  it('queues nothing while away', () => {
    const { net, sockets, welcome } = joined();
    sockets[0].drop();
    net.send({ type: 'respawn' });
    vi.advanceTimersByTime(500);
    sockets[1].open();
    net.send({ type: 'respawn' });
    welcome();
    expect(sockets[1].sent.every((m) => m.type === 'hello')).toBe(true);
  });

  it('gives up a try that gets nowhere, and can be hurried', () => {
    const { net, sockets } = joined();
    sockets[0].drop();
    net.now();
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(TRY_MS + 1000);
    expect(sockets).toHaveLength(3);
  });

  it('does not come back by itself after being idle, and leaves a silent line unclosed', () => {
    const idle = joined();
    idle.sockets[0].say({ type: 'closing', why: 'idle' });
    idle.sockets[0].drop();
    expect(idle.closed).toHaveBeenCalledWith({ wasIn: true, refusal: IDLE });
    vi.advanceTimersByTime(60_000);
    expect(idle.sockets).toHaveLength(1);

    const silent = joined();
    silent.net.drop();
    expect(silent.sockets[0].readyState).toBe(1);
    expect(silent.net.state).toBe('back');
  });

  it('stops kindly when refused, when there is no room, or when put out', () => {
    const turned = joined();
    turned.sockets[0].drop();
    vi.advanceTimersByTime(500);
    turned.sockets[1].open();
    turned.sockets[1].say({ type: 'error', message: 'That world is full.' });
    turned.sockets[1].drop();
    expect(turned.closed).toHaveBeenCalledWith({ wasIn: true, refusal: 'That world is full.' });

    const full = joined();
    full.sockets[0].say({ type: 'closing', why: 'full' });
    full.sockets[0].drop();
    expect(full.closed).toHaveBeenCalledWith({ wasIn: true, refusal: NO_ROOM });

    const out = joined();
    out.sockets[0].say({ type: 'error', message: 'You joined again from somewhere else.' });
    out.sockets[0].drop('gone');
    expect(out.net.state).toBe('refused');
    vi.advanceTimersByTime(60_000);
    expect(out.sockets).toHaveLength(1);
  });
});
