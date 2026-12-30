import type { MetaParam } from './metaApi';

/**
 * Text editor fields (render_type "editor", a text column): formatted text kept as HTML of a few
 * tags. The server cleans what is saved (backend: RichText); it is cleaned again here before it is
 * drawn, as rows can come from anywhere. Text without any of the tags is plain text.
 */
export const isRichText = (p: { render_type?: string | null }) => p.render_type === 'editor';

const TAGS = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'a', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td'];
/** Left out with what is in them; any other tag gives way to its content. */
const DROPPED = ['script', 'style', 'head', 'title', 'template', 'noscript', 'iframe', 'object', 'svg', 'math', 'textarea', 'select'];
const ALIGNED = ['p', 'h1', 'h2', 'h3', 'h4', 'li', 'blockquote', 'th', 'td'];
const BLOCKS = 'p, h1, h2, h3, h4, ul, ol, blockquote, pre, table, div';
const HAS_TAGS = new RegExp(`</?(${TAGS.join('|')}|div|span)\\b[^>]*>`, 'i');
const SAFE_LINK = /^(https?:|mailto:|tel:)/i;

const escaped = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function attributes(el: Element, tag: string): string {
  const given = (name: string) => (el.getAttribute(name) ?? '').trim();
  let out = '';
  if (tag === 'a' && SAFE_LINK.test(given('href'))) out += ` href="${escaped(given('href'))}" target="_blank" rel="noopener noreferrer"`;
  if (ALIGNED.includes(tag)) {
    const align = (/text-align:\s*(center|right|justify)\b/i.exec(given('style'))?.[1] ?? given('align')).toLowerCase();
    if (['center', 'right', 'justify'].includes(align)) out += ` style="text-align: ${align}"`;
  }
  if (tag === 'td' || tag === 'th') for (const span of ['colspan', 'rowspan']) if (/^[1-9]\d?$/.test(given(span))) out += ` ${span}="${given(span)}"`;
  return out;
}

const children = (node: Node): string =>
  [...node.childNodes]
    .map((child) => {
      if (child.nodeType === Node.TEXT_NODE) return escaped(child.nodeValue ?? '');
      if (!(child.nodeType === Node.ELEMENT_NODE)) return '';
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (DROPPED.includes(tag)) return '';
      if (tag === 'br') return '<br>';
      // Browsers put a list made inside a paragraph in it, and a line of pasted text in a div.
      const holdsBlocks = !!el.querySelector(BLOCKS);
      if (tag === 'div' && !holdsBlocks) return `<p${attributes(el, 'p')}>${children(el)}</p>`;
      return TAGS.includes(tag) && !(tag === 'p' && holdsBlocks) ? `<${tag}${attributes(el, tag)}>${children(el)}</${tag}>` : children(el);
    })
    .join('');

/** An editor's content as it is kept: '' without any text, else always in a tag, so it never reads as plain text. */
export function htmlOf(root: Element): string {
  if (!root.textContent?.trim()) return '';
  return root.querySelector(BLOCKS) ? children(root) : `<p>${children(root)}</p>`;
}

/** A kept value as HTML that is safe to draw. */
export function cleanHtml(value: string): string {
  if (!value.trim()) return '';
  if (!HAS_TAGS.test(value)) return value.trim().split(/\r?\n\s*\n/).map((p) => `<p>${escaped(p).replace(/\r?\n/g, '<br>')}</p>`).join('');
  // Parsed apart from the page: nothing in it loads or runs.
  return children(new DOMParser().parseFromString(value, 'text/html').body);
}

/** The text alone, a line per paragraph. */
export function plainText(value: string): string {
  if (!HAS_TAGS.test(value)) return value;
  const html = cleanHtml(value).replace(/<li\b[^>]*>/g, '• ').replace(/<\/t[dh]>/g, ' ').replace(/<br>|<\/(p|h[1-4]|li|blockquote|pre|tr)>/g, '\n');
  return (new DOMParser().parseFromString(`<pre>${html}`, 'text/html').body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** A field's value as text: a text editor's without its tags. */
export const textOf = (p: MetaParam | undefined, value: unknown): string => (p && isRichText(p) ? plainText(String(value)) : String(value));
