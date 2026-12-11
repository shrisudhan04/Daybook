import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import { Placeholder } from '@tiptap/extension-placeholder';
import {
  Bold, Code, Heading1, Heading2, Heading3, Italic, Link2, List, ListChecks, ListOrdered, Quote, Redo2,
  RemoveFormatting, Strikethrough, Underline, Undo2,
} from 'lucide-react';
import { cx } from '../../utils/cx';

function ToolButton({ icon: Icon, label, active, onClick, disabled }) {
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

function LinkControl({ editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const start = () => {
    setUrl(editor.getAttributes('link').href || '');
    setError('');
    setOpen(true);
  };
  const apply = (e) => {
    e.preventDefault();
    const value = url.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setOpen(false);
      return;
    }
    const href = /^(https?:|mailto:)/i.test(value) ? value : `https://${value}`;
    try {
      new URL(href);
    } catch {
      setError('Enter a valid web address.');
      return;
    }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      editor.chain().focus().insertContent({ type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setOpen(false);
  };

  return (
    <div className="menu-anchor">
      <ToolButton icon={Link2} label="Link" active={editor.isActive('link')} onClick={open ? () => setOpen(false) : start} />
      {open && (
        <form className="menu link-form" onSubmit={apply}>
          <input
            ref={inputRef}
            className="input input--sm"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}
            placeholder="https://example.com"
            aria-label="Link address"
          />
          <button type="submit" className="btn btn--primary btn--sm">
            <span>{url.trim() ? 'Apply' : 'Remove link'}</span>
          </button>
          {error && <p className="field__error">{error}</p>}
        </form>
      )}
    </div>
  );
}

/** Rich-text note body: headings, bold/italic/underline, lists, checklists, quotes, code and links. */
export function RichTextEditor({ content, onChange, placeholder = 'Start writing…' }) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
    ],
    content,
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 'prose', 'aria-label': 'Note content', spellcheck: 'true' },
    },
    onUpdate: ({ editor: ed }) => onChangeRef.current(ed.getHTML(), ed.getText({ blockSeparator: '\n' })),
  });

  if (!editor) return null;
  const chain = () => editor.chain().focus();

  return (
    <div className="rte">
      <div className="rte__toolbar" role="toolbar" aria-label="Formatting">
        <ToolButton icon={Undo2} label="Undo" onClick={() => chain().undo().run()} disabled={!editor.can().undo()} />
        <ToolButton icon={Redo2} label="Redo" onClick={() => chain().redo().run()} disabled={!editor.can().redo()} />
        <span className="rte__sep" aria-hidden />
        <ToolButton icon={Heading1} label="Heading 1" active={editor.isActive('heading', { level: 1 })} onClick={() => chain().toggleHeading({ level: 1 }).run()} />
        <ToolButton icon={Heading2} label="Heading 2" active={editor.isActive('heading', { level: 2 })} onClick={() => chain().toggleHeading({ level: 2 }).run()} />
        <ToolButton icon={Heading3} label="Heading 3" active={editor.isActive('heading', { level: 3 })} onClick={() => chain().toggleHeading({ level: 3 }).run()} />
        <span className="rte__sep" aria-hidden />
        <ToolButton icon={Bold} label="Bold (Ctrl+B)" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()} />
        <ToolButton icon={Italic} label="Italic (Ctrl+I)" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
        <ToolButton icon={Underline} label="Underline (Ctrl+U)" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()} />
        <ToolButton icon={Strikethrough} label="Strikethrough" active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()} />
        <ToolButton icon={Code} label="Inline code" active={editor.isActive('code')} onClick={() => chain().toggleCode().run()} />
        <span className="rte__sep" aria-hidden />
        <ToolButton icon={List} label="Bullet list" active={editor.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()} />
        <ToolButton icon={ListOrdered} label="Numbered list" active={editor.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()} />
        <ToolButton icon={ListChecks} label="Checklist" active={editor.isActive('taskList')} onClick={() => chain().toggleTaskList().run()} />
        <ToolButton icon={Quote} label="Quote" active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()} />
        <LinkControl editor={editor} />
        <span className="rte__sep" aria-hidden />
        <ToolButton icon={RemoveFormatting} label="Clear formatting" onClick={() => chain().unsetAllMarks().clearNodes().run()} />
      </div>
      <EditorContent editor={editor} className="rte__content" />
    </div>
  );
}
