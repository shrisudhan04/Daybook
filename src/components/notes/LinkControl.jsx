import { useEffect, useRef, useState } from 'react';
import { getMarkRange } from '@tiptap/core';
import { Link2 } from 'lucide-react';
import { cx } from '../../utils/cx';
import { linkAddress } from '../../utils/textLinks';

export function ToolButton({ icon: Icon, label, active, onClick, disabled }) {
  return (
    <button
      type="button"
      className={cx('tool', active && 'is-active')}
      aria-label={label}
      title={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}

/** What the Link button works on: the link the cursor or selection is in, or else the selected words. */
function target({ state }) {
  const { from, to, $from, $to } = state.selection;
  const type = state.schema.marks.link;
  const link = getMarkRange($from, type) || getMarkRange($to, type);
  const range = link ? { from: Math.min(from, link.from), to: Math.max(to, link.to) } : { from, to };
  const href = link ? (state.doc.nodeAt(link.from)?.marks.find((m) => m.type === type)?.attrs.href ?? '') : '';
  const oneLine = $from.sameParent($to);
  return { range, href, oneLine, text: state.doc.textBetween(range.from, range.to, ' ') };
}

/** The Link button of a text editor: an address and the words that show for it. An empty address takes the link off. */
export function LinkControl({ editor }) {
  const [at, setAt] = useState(null); // what the link goes on, while the form is open
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const open = !!at;

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const start = () => {
    const now = target(editor);
    setUrl(now.href.replace(/^mailto:/i, ''));
    setText(now.text);
    setError('');
    setAt(now);
  };
  const close = () => setAt(null);
  const apply = (e) => {
    e.preventDefault();
    e.stopPropagation(); // the form around the editor (Add a question) isn't sent
    const { range } = at;
    if (!url.trim()) {
      editor.chain().focus().setTextSelection(range).unsetMark('link').setTextSelection(range.to).run();
      return close();
    }
    const href = linkAddress(url);
    if (!href) return setError('Enter a valid web address.');
    const shown = text.trim() ? text : url.trim();
    if (shown === at.text) {
      // The same words: their bold, colour and so on stay.
      editor.chain().focus().setTextSelection(range).setMark('link', { href }).setTextSelection(range.to).run();
    } else {
      const kept = editor.state.doc.nodeAt(range.from)?.marks.filter((m) => at.text && m.type.name !== 'link').map((m) => m.toJSON()) || [];
      editor
        .chain()
        .focus()
        .insertContentAt(range, { type: 'text', text: shown, marks: [...kept, { type: 'link', attrs: { href } }] })
        .setTextSelection(range.from + shown.length)
        .run();
    }
    return close();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'Enter') apply(e);
  };

  return (
    <div className="menu-anchor">
      <ToolButton icon={Link2} label="Link" active={editor.isActive('link')} onClick={open ? close : start} />
      {open && (
        // Not a <form>: a question's editor can sit inside one.
        <div className="menu link-form" role="group" aria-label="Link">
          <input
            ref={inputRef}
            className="input input--sm"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="https://example.com"
            aria-label="Link address"
          />
          {at.oneLine && (
            <input
              className="input input--sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Text to show"
              aria-label="Text to show"
            />
          )}
          <button type="button" className="btn btn--primary btn--sm" onClick={apply}>
            <span>{url.trim() || !at.href ? 'Apply' : 'Remove link'}</span>
          </button>
          {error && <p className="field__error">{error}</p>}
        </div>
      )}
    </div>
  );
}
