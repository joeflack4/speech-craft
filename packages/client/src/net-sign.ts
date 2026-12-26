/** "Coming back…", and how long the server takes to answer. */
import type { OnlineState } from '@speech-craft/shared';
import { registerDeveloperSection } from './hooks';
import { note } from './menu';
import type { Net } from './net';
import { ONLINE_API } from './online';

const EVERY_MS = 4000;

/** `online`: our own server answers for the online game, and measures the way there. */
export function netSign(net: Net, show: () => { ping: boolean; measure: boolean; online: boolean }): void {
  const sign = document.createElement('div');
  sign.id = 'netsign';
  sign.setAttribute('role', 'status');
  sign.hidden = true;
  document.getElementById('hud')!.append(sign);
  const inMenu = note('Not measured yet.');
  let delay: number | null = null;
  let missed = 0;
  let asking = false;

  const draw = () => {
    const back = net.state === 'back';
    const text = back ? 'coming back…' : delay === null ? '' : `${delay} ms`;
    inMenu.textContent = back ? 'Coming back…' : delay === null ? 'Not measured here.' : `The server answers in ${delay} ms.`;
    sign.textContent = text;
    sign.hidden = !text || (!back && !show().ping);
  };

  const measure = async () => {
    if (net.state !== 'in' || !show().measure) { delay = null; missed = 0; return draw(); }
    if (asking || document.visibilityState !== 'visible') return;
    asking = true;
    const from = performance.now();
    try {
      const { online } = show();
      const res = await fetch(online ? ONLINE_API : '/api/health', { cache: 'no-store', signal: AbortSignal.timeout(EVERY_MS) });
      delay = online ? ((await res.json()) as OnlineState).delay : Math.round(performance.now() - from);
      missed = 0;
    } catch {
      // A line that has died without saying so: nothing from the server, and no answer to two asks.
      if (++missed >= 2 && net.quietFor() > 2 * EVERY_MS) { missed = 0; net.drop(); }
    } finally {
      asking = false;
    }
    draw();
  };

  setInterval(() => void measure(), EVERY_MS);
  setInterval(draw, 500);
  addEventListener('online', () => net.now());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') net.now(); });
  registerDeveloperSection({ id: 'connection', title: 'Connection', order: 5, render: (root) => { root.append(inMenu); draw(); } });
}
