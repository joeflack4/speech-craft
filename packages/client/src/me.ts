/** What this page may do, as the server says it (`GET /api/me`). */
import type { Me } from '@speech-craft/shared';

/** For a server from before `/api/me`: the game on this computer is its owner's. */
const byAddress = (): Me => ({ owner: typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname), hosted: false, needsCode: false });

/** The last answer. Ask with `whoAmI` where it matters that there has been one. */
export const me: Me = byAddress();
let asked: Promise<Me> | undefined;
/** Whether the server has answered `/api/me`. One that does can also take a player up again. */
export let newServer = false;

/** Asked afresh, such as after the server restarted. */
export function askAgain(): Promise<Me> {
  asked = undefined;
  return whoAmI();
}

export function whoAmI(): Promise<Me> {
  return (asked ??= (async () => {
    try {
      const res = await fetch('/api/me');
      if (res.ok) {
        const { owner, hosted, needsCode } = (await res.json()) as Me;
        newServer = true;
        return Object.assign(me, { owner: owner === true, hosted: hosted === true, needsCode: needsCode === true });
      }
    } catch { /* The server is away: ask again next time. */ }
    asked = undefined;
    return Object.assign(me, byAddress());
  })());
}
