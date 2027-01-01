/** HTML sanitizing for rich text and a plain-text derivation for search. */
import sanitizeHtml from 'sanitize-html';

const RICH_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li',
    'blockquote', 'a', 'code', 'pre', 'hr', 'img', 'div', 'span',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        rel: 'noopener noreferrer',
        ...(attribs.target === '_blank' ? { target: '_blank' } : {}),
      },
    }),
  },
};

export function sanitizeRichText(html: unknown): string {
  if (typeof html !== 'string') return '';
  return sanitizeHtml(html, RICH_OPTIONS).slice(0, 500_000);
}

export function htmlToText(html: string): string {
  // Keep words apart where block elements and line breaks used to separate them.
  const spaced = html.replace(/<\/(p|div|li|h[1-6]|blockquote|tr|pre|td|th)>|<br\s*\/?>/gi, '$& ');
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sanitize note markdown: strip raw HTML but keep markdown syntax. */
export function sanitizeMarkdown(md: unknown): string {
  if (typeof md !== 'string') return '';
  return md.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, '').slice(0, 500_000);
}
