/** What this page may do, as the server says it (`GET /api/me`). */
import type { Me } from '@speech-craft/shared';

/** The last answer: nothing is allowed until the server says so. Ask with `whoAmI` where it matters that it has. */
export const me: Me = { owner: false, hosted: false, needsCode: false };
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
    // An old answer must not send a player back for the code while the server is away.
    return { ...me, needsCode: false };
  })());
}
