import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Heading, Rows3, Search, Table2, TableProperties, X } from 'lucide-react';
import { findInModules } from '../../utils/tables';
import { cx } from '../../utils/cx';
import { Popup } from '../ui/Popup';

const ICONS = { module: Table2, table: TableProperties, row: Rows3, section: Heading };

/** The text with the part that was searched for marked. */
function Marked({ text, query }) {
  const at = text.toLowerCase().indexOf(query);
  if (!query || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

/**
 * Suggests modules, tables and rows while you type, and goes to the one you choose.
 * `modules` is [{ module, tables }]; `first` is the id of the table to look in first.
 */
export function ModuleSearch({ modules, first, placeholder, onGo }) {
  const id = useId();
  const box = useRef(null);
  const activeRef = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const text = query.replace(/\s+/g, ' ').trim().toLowerCase();
  const results = useMemo(() => (open && text ? findInModules(modules, text, first) : []), [open, text, modules, first]);
  const shown = open && text !== '';
  const at = Math.min(active, results.length - 1);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const go = (result) => {
    if (!result) return;
    setOpen(false);
    setQuery('');
    onGo(result);
  };
  const onKey = (e) => {
    if (e.isComposing) return false;
    if (e.key === 'ArrowDown') setActive(Math.min(at + 1, results.length - 1));
    else if (e.key === 'ArrowUp') setActive(Math.max(at - 1, 0));
    else if (e.key === 'Enter') go(results[at]);
    else return false;
    return true;
  };

  return (
    <div className="notes-search module-search" ref={box}>
      <Search size={16} aria-hidden />
      <input
        className="input input--bare"
        type="text"
        enterKeyHint="go"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? `${id}-list` : undefined}
        aria-activedescendant={shown && results.length ? `${id}-${at}` : undefined}
        aria-label={placeholder}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      />
      {query && (
        <button type="button" className="notes-search__clear" onClick={() => setQuery('')} aria-label="Clear search">
          <X size={14} aria-hidden />
        </button>
      )}
      {shown && (
        <Popup anchor={box} matchWidth modal={false} onClose={() => setOpen(false)} onKey={onKey} className="popup--list module-search__list" role="listbox" id={`${id}-list`}>
          {results.length === 0 && <p className="module-search__none">Nothing found for “{query.trim()}”.</p>}
          {results.map((r, i) => {
            const Icon = ICONS[r.type];
            return (
              <div
                key={r.key}
                id={`${id}-${i}`}
                ref={i === at ? activeRef : undefined}
                role="option"
                aria-selected={i === at}
                className={cx('option module-search__item', i === at && 'is-active')}
                onMouseMove={() => i !== at && setActive(i)}
                onClick={() => go(r)}
              >
                <Icon size={16} aria-hidden />
                <span className="module-search__text">
                  <span className="module-search__title">
                    <Marked text={r.text} query={text} />
                  </span>
                  {r.where && <span className="module-search__where">{r.where}</span>}
                </span>
              </div>
            );
          })}
        </Popup>
      )}
    </div>
  );
}
