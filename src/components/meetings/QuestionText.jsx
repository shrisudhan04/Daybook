import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Mark } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extension-placeholder';
import { TextSelection } from '@tiptap/pm/state';
import { Bold, Italic, RemoveFormatting, Underline } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { openLink } from '../../platform/files';
import { fromDoc, linkedRuns, questionRuns, QUESTION_COLORS, toDoc } from '../../utils/questionFormat';
import { cx } from '../../utils/cx';
import { EditorLink, openLinksOnClick } from '../notes/editorLinks';
import { LinkControl } from '../notes/LinkControl';

const colorOf = (slot) => ({ '--q-color': `var(--cat-${slot})` });

/** A question's text (or an answer, with answerOf) with its formatting, for reading. */
export function QuestionText({ question }) {
  const toast = useToast();
  const runs = linkedRuns(question);
  if (!runs.length) return 'Untitled question';
  return runs.map((r, i) => {
    const look = {
      className: cx(r.link && 'text-link', r.light && 'q-light', r.bold && 'q-bold', r.italic && 'q-italic', r.underline && 'q-underline', r.color && 'q-color') || undefined,
      style: r.color ? colorOf(r.color) : undefined,
    };
    if (!r.link)
      return (
        <span key={i} {...look}>
          {r.t}
        </span>
      );
    // A question in a list opens its meeting; a link in it opens the link.
    return (
      <a
        key={i}
        {...look}
        href={r.link}
        title={r.link}
        draggable={false}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openLink(r.link).catch((err) => toast.error(err.message));
        }}
      >
        {r.t}
      </a>
    );
  });
}

// Only what is clearly an address becomes a link by itself: "notes.md" stays a word.
const QuestionLink = EditorLink.configure({ shouldAutoLink: (url) => /^(https?:\/\/|www\.)/i.test(url) });

// Questions are bold to begin with, so "not bold" is the thing to mark.
const Light = Mark.create({
  name: 'light',
  parseHTML: () => [{ tag: 'span.q-light' }],
  renderHTML: () => ['span', { class: 'q-light' }, 0],
  addKeyboardShortcuts() {
    const toggle = () => this.editor.commands.toggleMark('light');
    return { 'Mod-b': toggle, 'Mod-B': toggle };
  },
});

const QuestionColor = Mark.create({
  name: 'questionColor',
  addAttributes: () => ({
    slot: {
      default: 1,
      parseHTML: (el) => Number(el.getAttribute('data-slot')) || 1,
      renderHTML: ({ slot }) => ({ 'data-slot': slot, style: `--q-color: var(--cat-${slot})` }),
    },
  }),
  parseHTML: () => [{ tag: 'span.q-color' }],
  renderHTML: ({ HTMLAttributes }) => ['span', { ...HTMLAttributes, class: 'q-color' }, 0],
});

const extensions = (bold) => [
  StarterKit.configure({
    ...(bold ? { bold: false } : {}), strike: false, code: false, link: false, heading: false, blockquote: false, codeBlock: false, horizontalRule: false,
    bulletList: false, orderedList: false, listItem: false, listKeymap: false, trailingNode: false,
  }),
  ...(bold ? [Light] : []),
  QuestionColor,
  QuestionLink,
];
const QUESTION = extensions(true);
const ANSWER = extensions(false);

/**
 * A long press on a phone selects a word and focuses the text in one go. The editor would then
 * put its own cursor back, so take over what is selected before it does.
 */
function keepTouchSelection(view) {
  const s = window.getSelection();
  if (!s || s.isCollapsed || !view.dom.contains(s.anchorNode) || !view.dom.contains(s.focusNode)) return;
  const anchor = view.posAtDOM(s.anchorNode, s.anchorOffset);
  const head = view.posAtDOM(s.focusNode, s.focusOffset);
  const { selection, doc, tr } = view.state;
  if (selection.anchor !== anchor || selection.head !== head) view.dispatch(tr.setSelection(TextSelection.create(doc, anchor, head)));
}

function Tool({ label, active, onClick, children }) {
  return (
    <button
      type="button"
      className={cx('tool', active && 'is-active')}
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()} // keep the cursor in the text
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * Shows the toolbar while the text is being edited. It goes away a moment after leaving, once any
 * click has finished, so what you are clicking doesn't move from under the pointer.
 */
function useEditing() {
  const ref = useRef(null);
  const [editing, setEditing] = useState(false);
  const timer = useRef(null);
  const pointerDown = useRef(false);

  useEffect(() => {
    const inside = () => ref.current?.contains(document.activeElement);
    const hideSoon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => !pointerDown.current && !inside() && setEditing(false), 300);
    };
    const down = () => (pointerDown.current = true);
    const up = () => {
      pointerDown.current = false;
      hideSoon();
    };
    if (!editing) return undefined;
    const el = ref.current;
    el?.addEventListener('focusout', hideSoon);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    return () => {
      clearTimeout(timer.current);
      pointerDown.current = false;
      el?.removeEventListener('focusout', hideSoon);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
    };
  }, [editing]);

  return [ref, editing, () => setEditing(true)];
}

/**
 * Question text you can format: bold or not, italic, underline, a colour and links. `onChange` gets
 * { text, format }. With `onEnter`, Enter submits and Shift+Enter starts a new line. `answer` is for
 * answers, which are not bold to begin with. `onKey` sees other keys first; true means handled.
 */
export const QuestionTextEditor = forwardRef(function QuestionTextEditor(
  { value, onChange, onFocus, onBlur, onEnter, onKey, answer = false, autoFocus = false, placeholder, label, className },
  ref,
) {
  const handlers = useRef({});
  handlers.current = { onChange, onFocus, onBlur, onEnter, onKey };
  const [wrapRef, editing, startEditing] = useEditing();
  const toast = useToast();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const linkEvents = useMemo(() => openLinksOnClick((err) => toast.error(err.message)), []);

  const editor = useEditor({
    extensions: [...(answer ? ANSWER : QUESTION), Placeholder.configure({ placeholder })],
    content: toDoc(value),
    autofocus: autoFocus ? 'end' : false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: cx('question-edit', className), role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'true' },
      handleDOMEvents: {
        ...linkEvents,
        focus: (view) => {
          keepTouchSelection(view);
          return false;
        },
      },
      handleKeyDown: (view, e) => {
        if (handlers.current.onKey?.(e)) return true;
        if (e.key !== 'Enter' || e.shiftKey || view.composing || !handlers.current.onEnter) return false;
        handlers.current.onEnter();
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => handlers.current.onChange(fromDoc(ed.getJSON())),
    onFocus: () => {
      startEditing();
      handlers.current.onFocus?.();
    },
    onBlur: () => handlers.current.onBlur?.(),
  });

  // Take changes from elsewhere (another device, Undo) unless this text is being typed in.
  const incoming = JSON.stringify(questionRuns(value));
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    if (JSON.stringify(questionRuns(fromDoc(editor.getJSON()))) !== incoming) {
      editor.commands.setContent(toDoc({ text: value.text, format: value.format }), { emitUpdate: false });
    }
    // `incoming` stands for the value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, incoming]);

  useImperativeHandle(
    ref,
    () => ({ focus: () => editor?.commands.focus('end'), clear: () => editor?.commands.clearContent() }),
    [editor],
  );

  if (!editor) return null;
  const chain = () => editor.chain().focus();
  const slot = editor.isActive('questionColor') ? editor.getAttributes('questionColor').slot : null;

  return (
    <div className="question-editor" ref={wrapRef}>
      <EditorContent editor={editor} className="question-editor__field" />
      {editing && (
        <div className="question-tools" role="toolbar" aria-label="Text formatting">
          <Tool
            label="Bold (Ctrl+B)"
            active={answer ? editor.isActive('bold') : !editor.isActive('light')}
            onClick={() => chain().toggleMark(answer ? 'bold' : 'light').run()}
          >
            <Bold size={16} aria-hidden />
          </Tool>
          <Tool label="Italic (Ctrl+I)" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}>
            <Italic size={16} aria-hidden />
          </Tool>
          <Tool label="Underline (Ctrl+U)" active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()}>
            <Underline size={16} aria-hidden />
          </Tool>
          <LinkControl editor={editor} />
          <span className="rte__sep" aria-hidden />
          {QUESTION_COLORS.map((c) => (
            <Tool
              key={c.slot}
              label={`${c.label} text`}
              active={slot === c.slot}
              onClick={() =>
                slot === c.slot ? chain().unsetMark('questionColor').run() : chain().setMark('questionColor', { slot: c.slot }).run()
              }
            >
              <span className="question-swatch" style={colorOf(c.slot)} aria-hidden />
            </Tool>
          ))}
          <span className="rte__sep" aria-hidden />
          <Tool label="Clear formatting" onClick={() => chain().unsetAllMarks().run()}>
            <RemoveFormatting size={16} aria-hidden />
          </Tool>
        </div>
      )}
    </div>
  );
});
