import { BookOpen, CircleHelp, CornerDownLeft, LayoutGrid, MousePointerClick, PlayCircle, Rocket, Search, Wrench, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchArt } from './Illustrations';
import { POPULAR, search } from '../content';
import { highlight, snippet } from '../lib/search';

const KIND = {
  feature: { icon: BookOpen, label: 'Guide' },
  module: { icon: LayoutGrid, label: 'Module' },
  start: { icon: Rocket, label: 'Getting started' },
  ui: { icon: MousePointerClick, label: 'Button or menu' },
  video: { icon: PlayCircle, label: 'Video' },
  faq: { icon: CircleHelp, label: 'FAQ' },
  issue: { icon: Wrench, label: 'Troubleshooting' },
};

const Hl = ({ text, query }) => highlight(text, query).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));

/**
 * The search box: results as you type (arrow keys and Enter, or click), popular searches before you type,
 * and a helpful note when nothing is found. Ctrl+K or / puts the cursor in it from anywhere.
 */
export function SearchBar({ hero = false, autoFocus = false, onDone, shortcut = false, initial = '' }) {
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const box = useRef(null);
  const navigate = useNavigate();
  const id = useId();
  const results = useMemo(() => search(q, 10), [q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (!shortcut) return undefined;
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut]);
  useEffect(() => {
    const onDown = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const go = (path) => {
    navigate(path);
    setOpen(false);
    setQ('');
    input.current?.blur();
    onDone?.();
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (results[active]) go(results[active].path);
      else if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
    } else if (e.key === 'Escape') {
      if (q) setQ('');
      else {
        setOpen(false);
        input.current?.blur();
        onDone?.();
      }
    }
  };

  const listId = `${id}-list`;
  return (
    <div className={`search${hero ? ' search--hero' : ''}`} ref={box}>
      <div className="search__field">
        <Search size={hero ? 20 : 17} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={q}
          placeholder={hero ? 'Search features, buttons, problems…' : 'Search the manual'}
          aria-label="Search the manual"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${id}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          autoComplete="off"
          spellCheck="false"
        />
        {q ? (
          <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => (setQ(''), input.current?.focus())} aria-label="Clear the search">
            <X size={15} />
          </button>
        ) : (
          shortcut && <kbd aria-hidden="true">Ctrl K</kbd>
        )}
      </div>
      {open && (
        <div className="search__panel" id={listId} role="listbox" aria-label="Search results">
          {!q.trim() ? (
            <>
              <div className="search__hint">Popular searches</div>
              <div className="suggestions">
                {POPULAR.map((p) => (
                  <button key={p} type="button" className="chip" onClick={() => (setQ(p), input.current?.focus())}>
                    {p}
                  </button>
                ))}
              </div>
            </>
          ) : results.length ? (
            <>
              <ul>
                {results.map((r, i) => {
                  const { icon: I, label } = KIND[r.kind] || KIND.feature;
                  return (
                    <li key={r.path + r.title}>
                      <a
                        id={`${id}-${i}`}
                        role="option"
                        aria-selected={i === active}
                        className="result"
                        href={r.path}
                        onMouseEnter={() => setActive(i)}
                        onClick={(e) => (e.preventDefault(), go(r.path))}
                      >
                        <I size={17} className="result__icon" aria-hidden="true" />
                        <span>
                          <span className="result__title">
                            <Hl text={r.title} query={q} />
                          </span>
                          <span className="result__meta">
                            {label}
                            {r.where ? ` · ${r.where}` : ''} — <Hl text={snippet(r.text, q, 90)} query={q} />
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              <button type="button" className="result" style={{ width: '100%', border: 0, background: 'none', color: 'var(--text-muted)' }} onClick={() => go(`/search?q=${encodeURIComponent(q.trim())}`)}>
                <CornerDownLeft size={16} aria-hidden="true" /> See every result for “{q.trim()}”
              </button>
            </>
          ) : (
            <NoResults q={q} go={go} />
          )}
        </div>
      )}
    </div>
  );
}

export function NoResults({ q, go }) {
  return (
    <div className="empty" role="status">
      <SearchArt />
      <strong>Nothing found for “{q.trim()}”</strong>
      <p>Try a shorter word, or the name of the button as it appears in Onedesk (for example “Add row” or “Quick note”).</p>
      <div className="suggestions" style={{ justifyContent: 'center' }}>
        {POPULAR.slice(0, 5).map((p) => (
          <button key={p} type="button" className="chip" onClick={() => go(`/search?q=${encodeURIComponent(p)}`)}>
            {p}
          </button>
        ))}
      </div>
      <p style={{ marginTop: 10 }}>
        Still stuck? Look through the{' '}
        <a href="/faq" onClick={(e) => (e.preventDefault(), go('/faq'))}>FAQ</a>, the{' '}
        <a href="/troubleshooting" onClick={(e) => (e.preventDefault(), go('/troubleshooting'))}>troubleshooting guide</a>, or{' '}
        <a href="/support" onClick={(e) => (e.preventDefault(), go('/support'))}>contact support</a>.
      </p>
    </div>
  );
}
