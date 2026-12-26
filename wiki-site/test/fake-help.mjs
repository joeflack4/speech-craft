/**
 * A stand-in for the help service, for the tests and for looking at the site: it keeps the pages it is given and
 * answers from them by words alone. Its robot and desk are plain placeholders.
 *
 *   node test/fake-help.mjs [port]     then HELP_URL=http://127.0.0.1:<port> HELP_APP_KEY=made-up-app-key
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const WIDGET = `
const sheet = new CSSStyleSheet();
sheet.replaceSync('[hidden]{display:none!important} :host{position:fixed;right:16px;bottom:16px;z-index:60;font:14px system-ui} button{cursor:pointer} .open{width:54px;height:54px;border-radius:50%;border:0;background:var(--c);color:#fff;font-size:24px} .panel{display:flex;flex-direction:column;gap:8px;background:Canvas;color:CanvasText;border:1px solid var(--c);border-radius:12px;padding:12px;margin-bottom:8px}');
customElements.define('multipaas-help', class extends HTMLElement {
  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [sheet];
    this.style.setProperty('--c', this.getAttribute('accent') || 'green');
    const panel = document.createElement('div');
    panel.className = 'panel'; panel.hidden = true;
    const hide = document.createElement('button');
    hide.textContent = 'Hide the robot';
    hide.onclick = () => this.dispatchEvent(new CustomEvent('help-hide'));
    panel.append('Stand-in help assistant', hide);
    const open = document.createElement('button');
    open.className = 'open'; open.textContent = '\\u{1F916}'; open.setAttribute('aria-label', 'Help assistant');
    open.onclick = () => { panel.hidden = !panel.hidden; };
    root.append(panel, open);
  }
});
`;
const DESK = `
customElements.define('multipaas-help-desk', class extends HTMLElement {
  async connectedCallback() {
    const report = await (await fetch(this.getAttribute('base') + '/report?days=30')).json();
    this.textContent = 'Stand-in help desk for ' + this.getAttribute('staff') + ': ' + report.answers.asked + ' questions.';
  }
});
`;

export function createFake({ key = 'made-up-app-key' } = {}) {
  const fake = { seen: [], docs: { revision: null, pages: [] }, puts: 0, down: false };
  fake.server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fake');
    let raw = '';
    for await (const part of req) raw += part;
    const body = raw ? JSON.parse(raw) : undefined;
    fake.seen.push({ method: req.method, path: url.pathname, query: url.search, headers: req.headers, body });
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (fake.down) return json(500, { error: 'secret internal trouble' });
    if (req.headers.authorization !== `Bearer ${key}` || req.headers['x-org-id'] !== 'speech-craft') return json(401, { error: 'no' });
    const path = url.pathname.replace('/v1/help/', '');
    if (path.startsWith('static/')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(path === 'static/desk.js' ? DESK : WIDGET);
    }
    if (path === 'docs' && req.method === 'GET') return json(200, { revision: fake.docs.revision, articles: fake.docs.pages.length });
    if (path === 'docs' && req.method === 'PUT') { fake.docs = body; fake.puts++; return json(200, { revision: body.revision }); }
    if (path === 'search') {
      const words = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const results = fake.docs.pages.flatMap((page) => page.markdown.split(/^(?=##+ )/m).map((section) => {
        const heading = /^##+ (.*)/.exec(section)?.[1] ?? page.title;
        const all = `${page.title} ${section}`.toLowerCase();
        const score = words.every((w) => all.includes(w)) ? words.reduce((n, w) => n + all.split(w).length - 1 + (`${page.title} ${heading}`.toLowerCase().includes(w) ? 20 : 0), 0) : 0;
        const anchor = section.startsWith('##') ? `#${heading.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-')}` : '';
        return { score, article: page.title, heading, url: page.url + anchor, markdown: section.replace(/^##+ .*\n/, '').slice(0, 600) };
      })).filter((r) => r.score).sort((a, b) => b.score - a.score).slice(0, 6);
      return json(200, { results });
    }
    if (path === 'config') return json(200, { app: 'Speech Craft', greeting: 'Hi!', suggestions: [] });
    if (path === 'report') return json(200, { days: 30, answers: { asked: 0 } });
    return json(200, { ok: true });
  });
  fake.listen = (port = 0) => new Promise((done) => fake.server.listen(port, '127.0.0.1', () => done(`http://127.0.0.1:${fake.server.address().port}`)));
  return fake;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await createFake().listen(Number(process.argv[2]) || 8799));
}
