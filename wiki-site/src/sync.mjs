/**
 * Gives the help service the wiki's pages when its own are of another revision. Tried when the server starts and,
 * until it has worked, again at most every few minutes while requests come. It never holds a request up.
 */
import { ORG } from './proxy.mjs';

export const AGAIN_AFTER = 3 * 60_000;

export function createSync({ helpUrl, appKey, revision, pages, fetch = globalThis.fetch, now = Date.now, log = console.log }) {
  let state = helpUrl && appKey ? 'pending' : 'off';
  let last = -Infinity;
  let running = null;

  async function call(method, body, ms) {
    const got = await fetch(`${helpUrl}/v1/help/docs`, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(ms),
      headers: { Authorization: `Bearer ${appKey}`, 'X-Org-Id': ORG, Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body,
    });
    const answer = await got.text();
    if (!got.ok) throw new Error(`${method} answered ${got.status}`);
    return answer ? JSON.parse(answer) : {};
  }

  async function run() {
    try {
      const there = await call('GET', undefined, 15_000);
      if (there.revision !== revision) {
        // The first time, the service works through every page.
        await call('PUT', JSON.stringify({ revision, section_url: '{url}#{anchor}', image_url: '/images/{name}', pages }), 180_000);
        log(`help: sent ${pages.length} pages of wiki ${revision}`);
      }
      state = 'synced';
    } catch (err) {
      state = 'failed';
      log(`help: the pages could not be given to the service (${err.message})`);
    }
  }

  return {
    get state() { return state; },
    /** Starts a try if one is due; gives it, for a test to wait on. */
    tick() {
      if (state === 'off' || state === 'synced' || running || now() - last < AGAIN_AFTER) return running;
      last = now();
      running = run().finally(() => { running = null; });
      return running;
    },
  };
}
