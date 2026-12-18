import { Fragment } from 'react';
import { Link } from 'react-router-dom';

/**
 * The small markup the content files use, so writers never touch JSX:
 *   [[Add task]]        a button, menu item or other label on screen
 *   {{Ctrl+K}}          keys to press ("+" joins keys pressed together)
 *   **bold**            emphasis
 *   (link text)(/path)  a link inside the manual, or to a full https:// address
 */
const TOKEN = /(\[\[[^\]]+\]\]|\{\{[^}]+\}\}|\*\*(?:[^*]|\*(?!\*))+\*\*|\([^()]+\)\((?:\/|https?:\/\/)[^()\s]*\))/g;

export function Rich({ text }) {
  if (!text) return null;
  const parts = String(text).split(TOKEN);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith('[[')) return <span key={i} className="ui">{part.slice(2, -2)}</span>;
    if (part.startsWith('{{')) {
      const keys = part.slice(2, -2).split(/\+(?=.)/); // "Ctrl++" is Ctrl and +
      return (
        <span key={i} className="keys">
          {keys.map((k, j) => (
            <Fragment key={j}>
              {j > 0 && '+'}
              <kbd>{k.trim()}</kbd>
            </Fragment>
          ))}
        </span>
      );
    }
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\(([^()]+)\)\(([^()\s]+)\)$/);
    if (link) {
      return link[2].startsWith('/') ? (
        <Link key={i} to={link[2]}>{link[1]}</Link>
      ) : (
        <a key={i} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/** The same text with the markup taken out, for search and page titles. */
export const plain = (text) =>
  String(text ?? '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{([^}]+)\}\}/g, '$1')
    .replace(/\*\*((?:[^*]|\*(?!\*))+)\*\*/g, '$1')
    .replace(/\(([^()]+)\)\((?:\/|https?:\/\/)[^()\s]*\)/g, '$1');

/** Paragraphs: a string or a list of strings. */
export function Paras({ text }) {
  const list = Array.isArray(text) ? text : text ? [text] : [];
  return list.map((p, i) => (
    <p key={i}>
      <Rich text={p} />
    </p>
  ));
}
