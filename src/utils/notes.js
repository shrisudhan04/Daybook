import { newId } from './cx';
import { findLinks } from './textLinks';

/** Opens a new note. It is saved once something is written in it. */
export const newNotePath = () => `/notes?id=${newId()}&new=1`;

/** Nothing written: no title and no text. A category, tags or formatting alone don't count. */
export const isEmptyNote = (note) => !note.title?.trim() && !note.contentText?.trim();

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line of plain text as HTML, with the addresses in it as links. */
function inline(text) {
  let at = 0;
  let html = '';
  for (const l of findLinks(text)) {
    html += `${escapeHtml(text.slice(at, l.from))}<a href="${escapeHtml(l.href)}">${escapeHtml(text.slice(l.from, l.to))}</a>`;
    at = l.to;
  }
  return html + escapeHtml(text.slice(at));
}

/**
 * Turns a quick plain-text note into rich-text HTML. The first line is the title;
 * lines starting "- " become bullets and "[ ] " / "[x] " become checklist items.
 */
export function noteFromPlainText(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  const title = (lines.shift() || '').trim().slice(0, 200);
  const html = [];
  let list = null;
  const close = () => {
    if (list) html.push(list === 'task' ? '</ul>' : '</ul>');
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const task = line.match(/^\s*\[( |x|X)?\]\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (task) {
      if (list !== 'task') {
        close();
        html.push('<ul data-type="taskList">');
        list = 'task';
      }
      const checked = (task[1] || '').toLowerCase() === 'x';
      html.push(`<li data-type="taskItem" data-checked="${checked}"><p>${inline(task[2])}</p></li>`);
    } else if (bullet) {
      if (list !== 'bullet') {
        close();
        html.push('<ul>');
        list = 'bullet';
      }
      html.push(`<li><p>${inline(bullet[1])}</p></li>`);
    } else {
      close();
      if (line.trim()) html.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return { title, content: html.join(''), contentText: lines.join('\n').trim() };
}

export const noteTitle = (note) => note.title?.trim() || 'Untitled note';

/** A line of a quick note as the preview shows it: "[ ] milk" as ☐ milk, "[x] milk" as ☑ milk, "- milk" as • milk. */
const previewLine = (line) =>
  line
    .replace(/^\s*(?:[-*]\s+)?\[\s?\]\s*/, '☐ ')
    .replace(/^\s*(?:[-*]\s+)?\[[xX]\]\s*/, '☑ ')
    .replace(/^\s*[-*]\s+/, '• ');

export function noteExcerpt(note, length = 140) {
  const text = (note.contentText || '').split('\n').map(previewLine).join(' ').replace(/\s+/g, ' ').trim();
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}

export function matchesNote(note, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [note.title, note.contentText, note.category, ...(note.tags || [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(q);
}
