// The menu, the settings, the search box, "On this page" and the help assistant's robot.
const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const kept = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* not kept */ } };

// --- settings ---
const dialog = $('ui-settings');
const helpSwitch = $('ui-help-switch');
const served = root.dataset.help === 'on'; // the server has a help service to ask
let robot = null;

const theme = () => (['light', 'dark'].includes(kept('wiki-theme')) ? kept('wiki-theme') : 'auto');
const helpWanted = () => kept('wiki-help') !== 'off';

function applyTheme(value) {
  if (value === 'auto') delete root.dataset.theme;
  else root.dataset.theme = value;
  robot?.setAttribute('theme', value);
}

async function showRobot() {
  const wanted = served && helpWanted() && !document.body.classList.contains('desk');
  if (!wanted) { robot?.remove(); robot = null; return; }
  if (robot) return;
  try { await import('/api/help/static/widget.js'); } catch { return; } // the service is away: no robot
  if (robot || !helpWanted()) return;
  robot = document.createElement('multipaas-help');
  robot.setAttribute('base', '/api/help');
  robot.setAttribute('theme', theme());
  robot.setAttribute('accent', getComputedStyle(root).getPropertyValue('--robot').trim());
  robot.addEventListener('help-hide', () => setHelp(false));
  document.body.append(robot);
}

function setHelp(on) {
  keep('wiki-help', on ? 'on' : 'off');
  helpSwitch.checked = on;
  showRobot();
}

$('ui-help-setting').hidden = !served;
$('ui-settings-button').addEventListener('click', () => {
  dialog.querySelector(`input[name="theme"][value="${theme()}"]`).checked = true;
  helpSwitch.checked = helpWanted();
  dialog.showModal();
});
dialog.addEventListener('change', (event) => {
  if (event.target === helpSwitch) return setHelp(helpSwitch.checked);
  keep('wiki-theme', event.target.value);
  applyTheme(event.target.value);
});
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); }); // beside the panel
addEventListener('storage', () => { applyTheme(theme()); showRobot(); }); // changed in another tab
showRobot();

// --- the menu drawer on small screens ---
const menu = $('ui-menu');
const side = $('ui-nav');
const scrim = $('ui-scrim');
const narrow = matchMedia('(max-width: 899px)');

function openMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', String(open));
  scrim.hidden = !open;
  $('ui-main').inert = open;
  if (open) (side.querySelector('[aria-current]') ?? side.querySelector('a'))?.focus();
}

if (menu) {
  menu.addEventListener('click', () => openMenu(menu.getAttribute('aria-expanded') !== 'true'));
  scrim.addEventListener('click', () => openMenu(false));
  side.addEventListener('click', (event) => { if (event.target.closest('a')) openMenu(false); });
  narrow.addEventListener('change', () => openMenu(false));
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { openMenu(false); menu.focus(); }
  });
}

// The current page is in view in a long list, without moving the page.
const current = side?.querySelector('[aria-current]');
if (current) side.scrollTop = Math.max(0, current.offsetTop - side.clientHeight / 2);

// --- "On this page" ---
const toc = $('ui-toc');
if (toc) {
  const wide = matchMedia('(min-width: 1180px)');
  const fit = () => { toc.open = wide.matches; };
  wide.addEventListener('change', fit);
  fit();
  const marks = new Map([...toc.querySelectorAll('a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
  const headings = [...marks.keys()].map($).filter(Boolean);
  let waiting = false;
  const mark = () => {
    waiting = false;
    let at = headings[0];
    for (const heading of headings) if (heading.getBoundingClientRect().top < 120) at = heading;
    for (const [id, a] of marks) a.classList.toggle('now', id === at?.id);
  };
  addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(mark); } }, { passive: true });
  mark();
}

// --- search ---
const input = $('ui-search');
const box = $('ui-results-box');
const list = $('ui-results');
const note = $('ui-search-note');
let index = null;
let timer = 0;
let running = null;
let chosen = -1;

function close() {
  box.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  chosen = -1;
}

/** Plain words of a section's Markdown, from around the first word that was asked for. */
function snippet(markdown, words) {
  const plain = String(markdown ?? '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[-: |]+\|?\s*$/gm, '').replace(/[#*`>|]/g, '').replace(/\s+/g, ' ').trim();
  const at = Math.max(0, plain.toLowerCase().indexOf(words[0]) - 40);
  return (at ? '…' : '') + plain.slice(at, at + 140) + (plain.length > at + 140 ? '…' : '');
}

/** Titles and headings only: what the page can do by itself when the search service is away. */
async function local(words) {
  index ??= fetch('/search-index.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('no index'))));
  const entries = await index.catch(() => { index = null; return []; });
  return entries
    .map((entry) => {
      const page = entry.page.toLowerCase();
      const heading = entry.heading.toLowerCase();
      const hits = words.filter((w) => w.length > 2 && (page.includes(w) || heading.includes(w))).length;
      if (!hits) return null;
      const score = words.reduce((sum, w) => sum + (page.startsWith(w) ? 3 : 0) + (heading.includes(w) ? 2 : 0), hits * 10 + (heading ? 0 : 1));
      return { article: entry.page, heading: entry.heading, url: entry.url, score };
    })
    .filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
}

function show(results, words, more = false) {
  list.replaceChildren(...results.map((result, i) => {
    const item = document.createElement('li');
    item.setAttribute('role', 'option');
    item.id = `ui-result-${i}`;
    const link = document.createElement('a');
    // Only addresses on this site are followed.
    link.href = /^\/(?!\/)/.test(result.url) ? result.url : '/';
    link.tabIndex = -1;
    const where = document.createElement('strong');
    where.textContent = result.heading && result.heading !== result.article ? `${result.article} › ${result.heading}` : result.article;
    link.append(where);
    if (result.markdown) {
      const text = document.createElement('span');
      text.textContent = snippet(result.markdown, words);
      link.append(text);
    }
    item.append(link);
    return item;
  }));
  note.textContent = more ? 'Searching…' : results.length ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Nothing found. Try other words.';
  note.classList.toggle('quiet', !more && results.length > 0);
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  input.removeAttribute('aria-activedescendant');
  chosen = -1;
}

async function search() {
  const q = input.value.trim();
  running?.abort();
  if (q.length < 2) return close();
  const words = q.toLowerCase().split(/\s+/);
  const mine = (running = new AbortController());
  const current = () => mine === running && !mine.signal.aborted;
  // The service sleeps when nobody asks, and takes a few seconds to wake. Until it answers, titles and headings do.
  let results = null;
  const asked = served && fetch(`/api/help/search?q=${encodeURIComponent(q)}&mode=both`, { signal: AbortSignal.any([mine.signal, AbortSignal.timeout(12_000)]) })
    .then((response) => (response.ok ? response.json() : null))
    .then((found) => { results = found?.results ?? null; }, () => {});
  if (asked && await Promise.race([asked.then(() => false), new Promise((done) => { setTimeout(done, 900, true); })])) {
    const near = await local(words);
    if (current() && !results) show(near, words, true);
    await asked;
  }
  if (!Array.isArray(results) || !results.length) results = await local(words);
  if (current()) show(results, words);
}

function choose(to) {
  const items = [...list.children];
  if (!items.length) return;
  chosen = (to + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === chosen)));
  input.setAttribute('aria-activedescendant', items[chosen].id);
  items[chosen].scrollIntoView({ block: 'nearest' });
}

input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 140); });
input.addEventListener('focus', () => { if (input.value.trim().length >= 2) search(); });
input.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') { event.preventDefault(); choose(chosen + 1); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); choose(chosen - 1); }
  else if (event.key === 'Escape') { close(); }
});
input.form.addEventListener('submit', (event) => {
  event.preventDefault();
  list.children[Math.max(0, chosen)]?.querySelector('a').click();
});
list.addEventListener('click', (event) => { if (event.target.closest('a')) { close(); input.blur(); } });
document.addEventListener('pointerdown', (event) => { if (!input.form.contains(event.target)) close(); });
input.form.addEventListener('focusout', (event) => { if (!input.form.contains(event.relatedTarget) && event.relatedTarget) close(); });
addEventListener('keydown', (event) => {
  if (event.key === '/' && !dialog.open && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) && !event.target.isContentEditable && !event.target.shadowRoot) {
    event.preventDefault();
    input.focus();
  }
});
