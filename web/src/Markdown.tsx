import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { useNavigate } from 'react-router-dom';

/**
 * Render sanitized markdown. `[[Note title]]` becomes a link when the title
 * exists in `noteIndex` (title -> id); otherwise it renders as a muted hint.
 */
export function MarkdownView({ content, noteIndex }: { content: string; noteIndex?: Map<string, string> }) {
  const navigate = useNavigate();
  const html = useMemo(() => {
    const withWiki = content.replace(/\[\[([^\]|#]+)(?:[|#]([^\]]*))?\]\]/g, (_m, title: string, alias?: string) => {
      const clean = title.trim();
      const lower = clean.toLowerCase();
      const targetId = noteIndex?.get(lower);
      const label = (alias || clean).replace(/[<>]/g, '');
      if (targetId) return `<a href="/notes/${targetId}" class="wikilink" data-note-id="${targetId}">${label}</a>`;
      return `<a href="#" class="wikilink missing" data-note-title="${label.replace(/"/g, '&quot;')}">${label}</a>`;
    });
    const raw = marked.parse(withWiki, { async: false, gfm: true, breaks: true }) as string;
    const clean = DOMPurify.sanitize(raw, { ADD_ATTR: ['target', 'data-note-id', 'data-note-title'] });
    return clean;
  }, [content, noteIndex]);

  return (
    <div
      className="prose"
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a');
        if (!a) return;
        const noteId = a.getAttribute('data-note-id');
        const noteTitle = a.getAttribute('data-note-title');
        if (noteId) {
          e.preventDefault();
          navigate(`/notes/${noteId}`);
        } else if (noteTitle !== null) {
          e.preventDefault();
          navigate(`/notes/new?title=${encodeURIComponent(noteTitle)}`);
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Simple wrapper for rendering a markdown string (same sanitising as MarkdownView). */
export function Markdown({ text }: { text: string }) {
  return <MarkdownView content={text} />;
}
