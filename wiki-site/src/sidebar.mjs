/** _Sidebar.md as sections: a line with a link heads a section, the list under it is its pages. */
import { lexer } from 'marked';

/** The links within some tokens, in order. */
function links(tokens, found = []) {
  for (const token of tokens ?? []) {
    if (token.type === 'link') found.push(token);
    else { links(token.tokens, found); links(token.items, found); }
  }
  return found;
}

/**
 * @param {string} markdown
 * @param {{ link: (target: string) => { href: string, outside?: boolean } | null }} to
 * @param {Set<string>} has the pages there are
 */
export function readSidebar(markdown, to, has) {
  const sections = [];
  const titles = new Map();
  const parents = new Map();
  const order = [];
  const entry = (link, parent) => {
    const found = to.link(link.href);
    if (!found) return null;
    const name = found.outside ? '' : decodeURIComponent(link.href.split('#')[0]).replace(/\.md$/, '');
    const slug = has.has(name) && !link.href.includes('#') ? name : null;
    if (slug && !titles.has(slug)) {
      titles.set(slug, link.text.replace(/[`*_]/g, ''));
      if (parent) parents.set(slug, parent);
      order.push(slug);
    }
    return { title: link.text.replace(/[`*_]/g, ''), href: found.href, slug };
  };
  let section = null;
  for (const token of lexer(markdown)) {
    if (token.type === 'list' && section) {
      for (const link of links([token])) {
        const item = entry(link, section.slug);
        if (item) section.items.push(item);
      }
      continue;
    }
    for (const link of links([token])) {
      const item = entry(link, null);
      if (!item) continue;
      section = { ...item, items: [] };
      sections.push(section);
    }
  }
  return { sections, titles, parents, order };
}
