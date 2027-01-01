import { useEffect, useRef } from 'react';
import {
  Bold, Italic, Underline, Strikethrough, List, ListOrdered, Quote, Link2, ImagePlus, Minus, Eraser, Loader2,
} from 'lucide-react';
import { useState } from 'react';
import { uploadFile } from './api';
import { useToast } from './toast';
import { friendlyError } from './utils';

/**
 * Lightweight rich text editor on top of contentEditable. The value is HTML
 * that the server sanitizes again before storing.
 */
export function RichTextEditor({
  value, onChange, placeholder = 'Start writing…', itemType = 'journal', itemId = null, minHeight,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  itemType?: string;
  itemId?: string | null;
  minHeight?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // null until the first value has been placed into the DOM, so loaded content shows up on mount.
  const lastEmitted = useRef<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.innerHTML === value) {
      lastEmitted.current = value;
      return;
    }
    // Pull in external changes (initial load, reset). Never overwrite while the user is typing here.
    if (lastEmitted.current === null || (value !== lastEmitted.current && document.activeElement !== el)) {
      el.innerHTML = value;
      lastEmitted.current = value;
    }
  }, [value]);

  const emit = () => {
    const html = ref.current?.innerHTML ?? '';
    lastEmitted.current = html;
    onChange(html);
  };

  const exec = (cmd: string, arg?: string) => {
    ref.current?.focus();
    try {
      document.execCommand(cmd, false, arg);
    } catch { /* older browsers */ }
    emit();
  };

  const addLink = () => {
    const url = window.prompt('Link URL (https://…)');
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !url.startsWith('mailto:')) {
      toast('Links must start with http:// or https://', { error: true });
      return;
    }
    exec('createLink', url);
  };

  const addImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const item = await uploadFile(file, itemType, itemId);
      exec('insertImage', item.url);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="richtext-toolbar" role="toolbar" aria-label="Text formatting">
        <button type="button" title="Bold" aria-label="Bold" onClick={() => exec('bold')}><Bold size={15} /></button>
        <button type="button" title="Italic" aria-label="Italic" onClick={() => exec('italic')}><Italic size={15} /></button>
        <button type="button" title="Underline" aria-label="Underline" onClick={() => exec('underline')}><Underline size={15} /></button>
        <button type="button" title="Strikethrough" aria-label="Strikethrough" onClick={() => exec('strikeThrough')}><Strikethrough size={15} /></button>
        <span className="sep" />
        <button type="button" title="Heading" onClick={() => exec('formatBlock', '<h2>')}>H2</button>
        <button type="button" title="Subheading" onClick={() => exec('formatBlock', '<h3>')}>H3</button>
        <button type="button" title="Paragraph" onClick={() => exec('formatBlock', '<p>')}>¶</button>
        <button type="button" title="Quote" aria-label="Quote" onClick={() => exec('formatBlock', '<blockquote>')}><Quote size={15} /></button>
        <span className="sep" />
        <button type="button" title="Bullet list" aria-label="Bullet list" onClick={() => exec('insertUnorderedList')}><List size={15} /></button>
        <button type="button" title="Numbered list" aria-label="Numbered list" onClick={() => exec('insertOrderedList')}><ListOrdered size={15} /></button>
        <span className="sep" />
        <button type="button" title="Link" aria-label="Add link" onClick={addLink}><Link2 size={15} /></button>
        <button type="button" title="Insert image" aria-label="Insert image" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void addImage(e.target.files?.[0])} />
        <button type="button" title="Divider" aria-label="Insert divider" onClick={() => exec('insertHorizontalRule')}><Minus size={15} /></button>
        <button type="button" title="Clear formatting" aria-label="Clear formatting" onClick={() => exec('removeFormat')}><Eraser size={15} /></button>
      </div>
      <div
        ref={ref}
        className="richtext"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Entry content"
        data-placeholder={placeholder}
        style={minHeight ? { minHeight } : undefined}
        onInput={emit}
        onBlur={emit}
      />
    </div>
  );
}
