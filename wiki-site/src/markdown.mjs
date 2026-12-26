/** A wiki page's Markdown as HTML, with GitHub's heading anchors. Raw HTML in a page is shown as text. */
import { Marked } from 'marked';

export const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name]);

/** The anchor GitHub gives a heading with these words. `seen` counts the repeats within a page. */
export function anchorFor(words, seen) {
  const slug = words.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M} _-]/gu, '').replace(/ /g, '-');
  const again = seen.get(slug) ?? 0;
  seen.set(slug, again + 1);
  return again ? `${slug}-${again}` : slug;
}

/**
 * @param {string} markdown
 * @param {{ link: (target: string) => { href: string, outside?: boolean } | null, image: (target: string) => { src: string, width?: number, height?: number } | null }} to
 *   what a link and an image point at; null for one that leads nowhere (the builder notes it and fails).
 */
export function renderMarkdown(markdown, to) {
  const seen = new Map();
  const headings = [];
  let images = 0;
  const marked = new Marked({
    gfm: true,
    renderer: {
      html({ text }) {
        return /^\s*<!--[\s\S]*-->\s*$/.test(text) ? '' : escape(text);
      },
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const words = decode(inner.replace(/<[^>]*>/g, ''));
        const anchor = anchorFor(words, seen);
        headings.push({ level: depth, text: words, anchor });
        // The page's title is its h1, so a "#" heading in the text is a level below it.
        const level = Math.max(depth, 2);
        return `<h${level} id="${escape(anchor)}">${inner}<a class="anchor" href="#${escape(encodeURIComponent(anchor))}" aria-label="Link to the section ${escape(words)}">#</a></h${level}>\n`;
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const found = to.link(href);
        if (!found) return inner;
        const extra = (title ? ` title="${escape(title)}"` : '') + (found.outside ? ' class="outside" rel="noopener"' : '');
        return `<a href="${escape(found.href)}"${extra}>${inner}</a>`;
      },
      image({ href, title, text }) {
        const found = to.image(href);
        if (!found) return escape(text);
        const size = found.width ? ` width="${found.width}" height="${found.height}"` : '';
        const lazy = images++ ? ' loading="lazy"' : '';
        return `<img src="${escape(found.src)}" alt="${escape(text)}"${title ? ` title="${escape(title)}"` : ''}${size}${lazy} decoding="async">`;
      },
    },
  });
  const html = marked.parse(markdown)
    // A wide table scrolls by itself on a phone, also with the keyboard.
    .replace(/<table>/g, '<div class="table" tabindex="0" role="region" aria-label="Table"><table>')
    .replace(/<\/table>/g, '</table></div>');
  return { html, headings };
}
