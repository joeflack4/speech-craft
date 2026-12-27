/** The HTML around the wiki's text. No inline script or style: the site's policy refuses both. */
import { escape } from './markdown.mjs';

const ICON = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.4"/><circle cx="9" cy="17" r="2.4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

function header(site, menu) {
  return `<a class="skip" href="#ui-main">Skip to the page</a>
<header class="top">
  ${menu ? `<button type="button" class="icon menu-button" id="ui-menu" aria-controls="ui-nav" aria-expanded="false" aria-label="Menu">${icon('menu')}</button>` : ''}
  <a class="brand" href="/"><img src="${site.assets['favicon.svg']}" alt="" width="32" height="32"><span>Speech Craft <small>Wiki</small></span></a>
  <form class="search" role="search" action="/" autocomplete="off">
    ${icon('search')}
    <input id="ui-search" type="search" name="q" placeholder="Search the wiki" aria-label="Search the wiki" role="combobox" aria-expanded="false" aria-controls="ui-results" aria-autocomplete="list" maxlength="200">
    <kbd aria-hidden="true">/</kbd>
    <div class="results" id="ui-results-box" hidden>
      <p class="note" id="ui-search-note" role="status"></p>
      <ul id="ui-results" role="listbox" aria-label="Search results"></ul>
    </div>
  </form>
  <button type="button" class="icon" id="ui-settings-button" aria-haspopup="dialog" aria-label="Settings">${icon('gear')}</button>
</header>
<dialog class="settings" id="ui-settings" aria-labelledby="ui-settings-title">
  <form method="dialog">
    <div class="settings-head"><h2 id="ui-settings-title">Settings</h2><button class="icon" aria-label="Close">${icon('close')}</button></div>
    <fieldset>
      <legend>Theme</legend>
      <div class="choices">
        <label><input type="radio" name="theme" value="auto"><span>Auto</span></label>
        <label><input type="radio" name="theme" value="light"><span>Light</span></label>
        <label><input type="radio" name="theme" value="dark"><span>Dark</span></label>
      </div>
    </fieldset>
    <label class="switch" id="ui-help-setting"><span><strong>Help assistant</strong><br>The little robot at the bottom right answers questions from the wiki.</span><input type="checkbox" role="switch" id="ui-help-switch"></label>
    <p class="note">Kept in this browser only.</p>
  </form>
</dialog>`;
}

function document(site, { title, description, body, kind, menu = true, head = '', scripts = '' }) {
  return `<!doctype html>
<html lang="en" data-help="off">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${description ? `<meta name="description" content="${escape(description)}">` : ''}
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${site.assets['favicon.svg']}" type="image/svg+xml">
<link rel="stylesheet" href="${site.assets['style.css']}">
<script src="${site.assets['theme.js']}"></script>
<script type="module" src="${site.assets['app.js']}"></script>
${head}</head>
<body class="${kind}">
${header(site, menu)}
${body}
${scripts}</body>
</html>
`;
}

function nav(site, current) {
  const link = (item) => `<a href="${escape(item.href)}"${current && item.slug === current.slug ? ' aria-current="page"' : ''}>${escape(item.title)}</a>`;
  const sections = site.sidebar.sections.map((section) => {
    const here = current && (section.slug === current.slug || section.slug === current.parent) ? ' class="here"' : '';
    const items = section.items.length ? `<ul>${section.items.map((i) => `<li>${link(i)}</li>`).join('')}</ul>` : '';
    return `<li${here}>${link(section)}${items}</li>`;
  }).join('\n');
  return `<nav class="side" id="ui-nav" aria-label="Wiki pages"><ul>\n${sections}\n</ul></nav>\n<div class="scrim" id="ui-scrim" hidden></div>`;
}

const footer = (site) => `<footer class="foot"><div>${site.footer}</div><a class="keepers" href="/help-desk" rel="nofollow">For the wiki's keepers</a></footer>`;

/** The words of a page's first paragraph, for its description. */
const summary = (html) => (/<p>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '').replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/g, ' ').slice(0, 160).trim();

export function wikiPage(site, page) {
  const home = page.slug === 'Home';
  const at = site.pages.indexOf(page);
  const step = (other, label, rel) => other ? `<a class="${rel}" rel="${rel}" href="${other.url}"><small>${label}</small><span>${escape(other.title)}</span></a>` : '<span></span>';
  const contents = page.headings.filter((h) => h.level <= 3);
  const toc = contents.length > 1 ? `<aside class="toc"><details id="ui-toc"><summary>On this page</summary><nav aria-label="On this page"><ul>
${contents.map((h) => `<li class="level-${h.level}"><a href="#${escape(encodeURIComponent(h.anchor))}">${escape(h.text)}</a></li>`).join('\n')}
</ul></nav></details></aside>` : '';

  let text = page.html;
  let top;
  if (home) {
    // Home's own picture leads the page.
    const picture = /<p>(<img [^>]*>)<\/p>\n?/.exec(text);
    if (picture) text = text.replace(picture[0], '');
    top = `<div class="hero">${picture ? picture[1] : ''}<div><p>Player wiki</p><h1>Speech Craft</h1></div></div>`;
  } else {
    const parent = site.pages.find((p) => p.slug === page.parent);
    top = `<p class="crumbs"><a href="/">Home</a>${parent ? ` <span aria-hidden="true">/</span> <a href="${parent.url}">${escape(parent.title)}</a>` : ''}</p>\n<h1>${escape(page.title)}</h1>`;
  }

  return document(site, {
    title: home ? 'Speech Craft Wiki' : `${page.title} · Speech Craft Wiki`,
    description: summary(page.html),
    kind: home ? 'home' : 'page',
    body: `<div class="frame${toc ? ' with-toc' : ''}">
${nav(site, page)}
<main id="ui-main" tabindex="-1">
<article>
${top}
${toc}
<div class="text">
${text}</div>
</article>
<nav class="steps" aria-label="Previous and next page">${step(site.pages[at - 1], 'Previous', 'prev')}${step(site.pages[at + 1], 'Next', 'next')}</nav>
${footer(site)}
</main>
</div>`,
  });
}

export const notFoundPage = (site) => document(site, {
  title: 'Not found · Speech Craft Wiki',
  kind: 'page lost',
  body: `<div class="frame">${nav(site)}<main id="ui-main" tabindex="-1"><article><h1>There's no page here</h1>
<div class="text"><p>The page may have moved or been renamed. Search above, choose a page from the list, or go to <a href="/">the front page</a>.</p></div></article>${footer(site)}</main></div>`,
});

export const deskPage = (site) => document(site, {
  title: 'Help desk · Speech Craft Wiki',
  kind: 'page desk',
  menu: false,
  body: `<main id="ui-main" class="wide" tabindex="-1">
<div class="desk-head"><h1>For the wiki's keepers</h1><form method="post" action="/help-desk/logout"><button class="button quiet">Sign out</button></form></div>
<div id="ui-desk"><p>Loading the help desk…</p></div>
</main>`,
  scripts: `<script type="module" src="${site.assets['desk.js']}"></script>\n`,
});

export const loginPage = (site) => document(site, {
  title: 'For the wiki\'s keepers · Speech Craft Wiki',
  kind: 'page desk',
  menu: false,
  body: `<main id="ui-main" class="narrow" tabindex="-1">
<h1>For the wiki's keepers</h1>
<p>Type the owner code to open the help desk.</p>
<!--message-->
<form class="login" method="post" action="/help-desk/login">
<label for="ui-code">Owner code</label>
<input id="ui-code" name="code" type="password" autocomplete="current-password" required maxlength="200">
<button class="button">Open the help desk</button>
</form>
</main>`,
});
