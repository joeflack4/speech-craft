import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { pickPort } from '../port.cjs';

const HOST = '127.0.0.1';
const open: Server[] = [];
const listen = () => new Promise<number>((resolve) => {
  const s = createServer();
  open.push(s);
  s.listen(0, HOST, () => resolve((s.address() as AddressInfo).port));
});
const closeAll = () => Promise.all(open.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
afterEach(closeAll);

describe('desktop port', () => {
  it('gives the same port every time, so saved settings are found again', async () => {
    const port = await listen();
    await closeAll();
    expect(await pickPort(HOST, [port])).toBe(port);
    expect(await pickPort(HOST, [port])).toBe(port);
  });

  it('moves on when a port is taken, and falls back to any free one', async () => {
    const a = await listen(), b = await listen(), c = await listen();
    await new Promise((resolve) => open.splice(2)[0].close(resolve));
    expect(await pickPort(HOST, [a, b, c])).toBe(c);
    expect(await pickPort(HOST, [a, b])).toBe(0);
  });
});
