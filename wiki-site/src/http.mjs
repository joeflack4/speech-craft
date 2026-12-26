/** Small pieces the server's parts share. */
export function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

export const sendJson = (res, status, value, headers = {}) =>
  send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });

export function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie ?? '').split(';').map((part) => {
    const at = part.indexOf('=');
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  }).filter(([name]) => name));
}

export const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;

export const BODY_LIMIT = 32 * 1024;

/** The request's body as text; null when it is too long. */
export async function readBody(req, limit = BODY_LIMIT) {
  if (Number(req.headers['content-length']) > limit) return null;
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) return null;
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

/** Who is asking: behind the host's proxy, the last X-Forwarded-For hop, which the proxy wrote. */
export function addressOf(req, behindProxy) {
  const forwarded = behindProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}
