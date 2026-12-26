/**
 * /api/help/* passed on to the help service's /v1/help/*. Only what is listed here goes through, with the app's
 * key and a user id made here; whatever the browser said about who it is, is dropped.
 */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { cookie, cookies, readBody, send, sendJson } from './http.mjs';
import { createDaily, createLimiter } from './limits.mjs';

export const ORG = 'speech-craft';
export const KEEPER = 'Wiki keeper';
const VISITOR = 'wiki_visitor';
const SCRIPTS_FOR = 5 * 60_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const AWAY = 'The help service does not answer right now.';

const text = (value, max) => (typeof value === 'string' && value.trim() && value.length <= max ? value : null);
const number = (value, low, high) => (/^\d{1,6}$/.test(value ?? '') ? String(Math.min(high, Math.max(low, Number(value)))) : null);

/** The query with only these names, each put right. */
function query(params, rules) {
  const out = new URLSearchParams();
  for (const [name, rule] of Object.entries(rules)) {
    const value = params.has(name) ? rule(params.get(name)) : null;
    if (value !== null) out.set(name, value);
  }
  return out.size ? `?${out}` : '';
}

const wait = { wait: (v) => number(v, 0, 25) };
const ID = '([A-Za-z0-9_-]{1,80})';

/** body() gives what is sent on, or null for a body that can't be right. `user`: the request is somebody's own. */
const ROUTES = [
  { method: 'GET', path: /^config$/ },
  { method: 'GET', path: /^search$/, query: { q: (v) => v.slice(0, 500), limit: (v) => number(v, 1, 20), mode: (v) => (['both', 'words', 'meaning'].includes(v) ? v : null) }, kind: 'search' },
  { method: 'GET', path: /^articles$/ },
  { method: 'GET', path: /^articles\/([A-Za-z0-9][A-Za-z0-9_-]{0,100})$/ },
  {
    method: 'POST', path: /^questions$/, query: wait, user: true, kind: 'question',
    body(sent) {
      const kind = sent.kind === 'reply' ? 'reply' : 'answer';
      // A customer's message, which a reply is drafted for, is longer than a question.
      const question = text(sent.question, kind === 'reply' ? 8000 : 2000);
      if (!question || (sent.kind !== undefined && sent.kind !== kind)) return null;
      const id = typeof sent.request_id === 'string' && /^[A-Za-z0-9._:-]{1,100}$/.test(sent.request_id) ? sent.request_id : randomUUID();
      return { request_id: id, question, kind, history: Array.isArray(sent.history) ? sent.history.slice(-20) : [] };
    },
  },
  { method: 'GET', path: new RegExp(`^questions/${ID}$`), query: wait, user: true },
  { method: 'POST', path: new RegExp(`^questions/${ID}/rating$`), user: true, body: (sent) => (typeof sent.helpful === 'boolean' ? { helpful: sent.helpful } : null) },
  {
    method: 'POST', path: new RegExp(`^questions/${ID}/decision$`), user: true, staff: true,
    body(sent) {
      if (!['used', 'edited', 'discarded'].includes(sent.decision)) return null;
      return { decision: sent.decision, text: typeof sent.text === 'string' ? sent.text : null, by: KEEPER };
    },
  },
  { method: 'GET', path: /^report$/, query: { days: (v) => number(v, 1, 365) }, staff: true },
  {
    method: 'POST', path: /^unanswered\/close$/, staff: true,
    body: (sent) => (Array.isArray(sent.ids) && sent.ids.length <= 500 && sent.ids.every((id) => ['string', 'number'].includes(typeof id)) ? { ids: sent.ids, by: KEEPER } : null),
  },
];

export function createProxy({ helpUrl, appKey, fetch = globalThis.fetch, now = Date.now, log = console.warn }) {
  const limiter = createLimiter(now);
  const today = createDaily(300, now);
  const scripts = new Map(); // file -> { body, etag, at }

  const upstream = (path, init, ms) => fetch(`${helpUrl}/v1/help/${path}`, {
    ...init,
    // The key goes to the service and nowhere it might send us on to.
    redirect: 'error',
    signal: AbortSignal.timeout(ms),
    headers: { Authorization: `Bearer ${appKey}`, 'X-Org-Id': ORG, ...init.headers },
  });

  /** The robot's and the desk's own JavaScript, fetched from the service and held for a few minutes. */
  async function script(req, res, file) {
    let held = scripts.get(file);
    if (!held || now() - held.at > SCRIPTS_FOR) {
      try {
        const got = await upstream(`static/${file}`, { method: 'GET' }, 10_000);
        if (!got.ok) throw new Error(`status ${got.status}`);
        const body = Buffer.from(await got.arrayBuffer());
        held = { body, at: now(), etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"` };
        scripts.set(file, held);
      } catch (err) {
        log(`help: ${file} could not be fetched (${err.message})`);
        if (!held) return sendJson(res, 502, { error: AWAY });
      }
    }
    const headers = { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300', ETag: held.etag };
    if (req.headers['if-none-match'] === held.etag) return send(res, 304, '', headers);
    return send(res, 200, held.body, headers);
  }

  /** @param {{ owner: boolean, address: string }} who */
  return async function handle(req, res, url, who) {
    if (!helpUrl || !appKey) return sendJson(res, 503, { error: 'The help assistant is not set up.' });
    const path = url.pathname.slice('/api/help/'.length);
    const get = req.method === 'GET' || req.method === 'HEAD';
    if (!limiter.take([`all:${who.address}`, 300, MINUTE])) return sendJson(res, 429, { error: 'Too many requests. Wait a minute.' }, { 'Retry-After': '60' });

    const file = /^static\/(widget|desk|pages|markdown)\.js$/.exec(path);
    if (file && get) return script(req, res, `${file[1]}.js`);

    const method = get ? 'GET' : req.method;
    const route = ROUTES.find((r) => r.method === method && r.path.test(path));
    if (!route) return sendJson(res, 404, { error: 'No such request.' });
    if (route.staff && !who.owner) return sendJson(res, 403, { error: 'Only the wiki\'s keepers can do that.' });

    let body;
    if (route.body) {
      // JSON only, so that another site's form can't send anything here.
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return sendJson(res, 415, { error: 'Send JSON.' });
      const raw = await readBody(req);
      if (raw === null) return sendJson(res, 413, { error: 'That is too long.' }, { Connection: 'close' });
      let sent;
      try { sent = JSON.parse(raw); } catch { sent = null; }
      body = sent && typeof sent === 'object' && !Array.isArray(sent) ? route.body(sent) : null;
      if (!body) return sendJson(res, 400, { error: 'That request can\'t be read.' });
      if (body.kind === 'reply' && !who.owner) return sendJson(res, 403, { error: 'Only the wiki\'s keepers can do that.' });
    }

    if (route.kind === 'search' && !limiter.take([`search:${who.address}`, 120, MINUTE])) {
      return sendJson(res, 429, { error: 'Too many searches. Wait a minute.' }, { 'Retry-After': '60' });
    }
    if (route.kind === 'question') {
      if (!limiter.take([`ask:${who.address}`, 10, MINUTE], [`ask:${who.address}`, 60, HOUR])) {
        return sendJson(res, 429, { error: 'That is a lot of questions. Wait a while, then ask again.' }, { 'Retry-After': '60' });
      }
      if (!today.take()) return sendJson(res, 429, { error: 'The assistant has answered all it can for today. The search still works.' });
    }

    const headers = { Accept: 'application/json' };
    const extra = {};
    if (route.user) {
      let visitor = cookies(req)[VISITOR];
      if (!/^[A-Za-z0-9_-]{22}$/.test(visitor ?? '')) {
        visitor = randomBytes(16).toString('base64url');
        extra['Set-Cookie'] = cookie(VISITOR, visitor, 365 * 86_400);
      }
      const user = createHmac('sha256', appKey).update(`wiki-visitor:${visitor}`).digest('hex').slice(0, 32);
      headers['X-User-Id'] = user;
      if (route.kind === 'question') body.user_id = user;
    }
    if (body) headers['Content-Type'] = 'application/json';

    // The path is one of the patterns above, so it can't climb out of /v1/help/.
    const target = path + query(url.searchParams, route.query ?? {});
    try {
      const got = await upstream(target, { method, headers, body: body && JSON.stringify(body) }, route.query?.wait ? 35_000 : 10_000);
      const answer = await got.text();
      // 401 and 403 are about this site's key, which is not the visitor's business.
      if (got.status >= 500 || got.status === 401 || got.status === 403) {
        log(`help: ${method} ${path.split('/')[0]} was answered ${got.status}`);
        return sendJson(res, 502, { error: AWAY }, extra);
      }
      return send(res, got.status, answer, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    } catch (err) {
      log(`help: ${method} ${path.split('/')[0]} failed (${err.message})`);
      return sendJson(res, 502, { error: AWAY }, extra);
    }
  };
}
