/** The wiki's keepers: whoever typed the owner code. The cookie holds a mark made from the code, never the code. */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookie, cookies } from './http.mjs';

const NAME = 'wiki_owner';
const DAYS = 30;
const digest = (text) => createHash('sha256').update(String(text)).digest();
/** In the same time whatever differs. */
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

export function createOwner(code, now = Date.now) {
  const enabled = typeof code === 'string' && code.length >= 8;
  const mark = (until) => createHmac('sha256', code).update(`wiki-owner:${until}`).digest('base64url');
  return {
    enabled,
    right: (given) => enabled && same(given, code),
    signIn() {
      const until = now() + DAYS * 86_400_000;
      return cookie(NAME, `${until}.${mark(until)}`, DAYS * 86_400);
    },
    signOut: () => cookie(NAME, '', 0),
    is(req) {
      const [until, given] = (cookies(req)[NAME] ?? '').split('.');
      return enabled && Number(until) > now() && !!given && same(given, mark(until));
    },
  };
}
