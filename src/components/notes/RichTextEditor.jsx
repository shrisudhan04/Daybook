import { useMemo, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import { Placeholder } from '@tiptap/extension-placeholder';
import {
  Bold, Code, Heading1, Heading2, Heading3, Italic, List, ListChecks, ListOrdered, Quote, Redo2,
  RemoveFormatting, Strikethrough, Underline, Undo2,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { EditorLink, openLinksOnClick } from './editorLinks';
import { LinkControl, ToolButton } from './LinkControl';

/** Rich-text note body: headings, bold/italic/underline, lists, checklists, quotes, code and links. */
export function RichTextEditor({ content, onChange, placeholder = 'Start writing…' }) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const toast = useToast();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const linkEvents = useMemo(() => openLinksOnClick((err) => toast.error(err.message)), []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      EditorLink,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
    ],
    content,
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 'prose', 'aria-label': 'Note content', spellcheck: 'true' },
      handleDOMEvents: linkEvents,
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
