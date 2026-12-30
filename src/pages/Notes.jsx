import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Files, NotebookPen, Pin, Plus, Search, SearchX, X } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useNewKey } from '../hooks/useNewKey';
import { useClock } from '../context/ClockContext';
import { PageHeader } from '../components/layout/PageHeader';
import { NoteEditor } from '../components/notes/NoteEditor';
import { Button } from '../components/ui/Button';
import { Select } from '../components/ui/Select';
import { CategoryTag, EmptyState, SectionBadge } from '../components/ui/misc';
import { Segmented } from '../components/ui/Segmented';
import { newId } from '../utils/cx';
import { matchesNote, noteExcerpt, noteTitle } from '../utils/notes';
import { relativeDay, toDayKey } from '../utils/date';
import { cx, plural } from '../utils/cx';
import { useFullScreen } from '../hooks/useFullScreen';

export default function Notes() {
  const { notes, settings, loading } = usePlanner();
  const { todayKey } = useClock();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  // The open note can fill the whole window; Esc leaves it.
  const [full, setFull] = useFullScreen(!!selectedId);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [category, setCategory] = useState('all');
  const [tag, setTag] = useState('');

  const allTags = useMemo(
    () => [...new Set(notes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)),
    [notes],
  );

  const visible = useMemo(
    () =>
      notes
        .filter((n) => matchesNote(n, query))
        .filter((n) => scope !== 'pinned' || n.pinned)
        .filter((n) => scope !== 'linked' || n.linkedTaskIds.length > 0)
        .filter((n) => category === 'all' || (category === 'none' ? !n.category : n.category === category))
        .filter((n) => !tag || n.tags.includes(tag))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)),
    [notes, query, scope, category, tag],
  );

  // A new note (?new) lives only in the editor until something is written in it.
  const isNew = params.has('new');
  const draft = useMemo(
    () =>
      isNew && {
        id: selectedId,
        title: '',
        content: '',
        contentText: '',
        pinned: false,
        linkedTaskIds: [],
        category: category !== 'all' && category !== 'none' ? category : null,
        tags: tag ? [tag] : [],
      },
    // The filters in use when it was started.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, isNew],
  );
  const saved = notes.find((n) => n.id === selectedId);
  const selected = saved || draft;
  useEffect(() => {
    if (saved && isNew) setParams({ id: saved.id }, { replace: true });
  }, [saved, isNew, setParams]);
  const select = (id) => setParams(id ? { id } : {}, { replace: !id });

  const newNote = () => setParams({ id: newId(), new: '1' });
  useNewKey(newNote);

  const clearFilters = () => {
    setQuery('');
    setScope('all');
    setCategory('all');
    setTag('');
  };

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const hasNotes = notes.length > 0;
  const filtering = Boolean(query || scope !== 'all' || category !== 'all' || tag);
  const pinned = visible.filter((n) => n.pinned);
  const rest = visible.filter((n) => !n.pinned);

  const renderItem = (n) => (
    <li key={n.id}>
      <button
        type="button"
        className={cx('note-item', n.id === selectedId && 'is-selected')}
        onClick={() => select(n.id)}
        aria-current={n.id === selectedId ? 'true' : undefined}
      >
        <span className="note-item__title">
          {n.pinned && <Pin size={12} aria-label="Pinned" />}
          {noteTitle(n)}
        </span>
        {noteExcerpt(n) && <span className="note-item__excerpt">{noteExcerpt(n, 110)}</span>}
        <span className="note-item__meta">
          <span>{relativeDay(toDayKey(new Date(n.updatedAt)), todayKey)}</span>
          <CategoryTag name={n.category} categories={settings.categories} />
          {n.tags.slice(0, 3).map((t) => (
            <span key={t} className="tag tag--plain">
              #{t}
            </span>
          ))}
        </span>
      </button>
    </li>
  );

  return (
    <div className={cx('page page--notes', selectedId && 'has-selection')}>
      <PageHeader
        title="Notes"
        subtitle={plural(notes.length, 'note')}
        actions={
          <Button variant="primary" icon={Plus} onClick={newNote}>
            New note
          </Button>
        }
      />

      {!hasNotes && !selectedId ? (
        <div className="notes-empty-canvas">
          <EmptyState
            icon={NotebookPen}
            title="No notes yet"
            action={
              <Button variant="primary" icon={Plus} onClick={newNote}>
                Write the first one
              </Button>
            }
          >
            Capture ideas, meeting notes and checklists here. Notes save automatically as you type.
          </EmptyState>
        </div>
      ) : (
        <div className="notes-layout">
          <aside className="notes-list" aria-label="Notes list">
            <div className="notes-search">
              <Search size={16} aria-hidden />
              <input
                className="input input--bare"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles, text and tags"
                aria-label="Search notes"
              />
              {query && (
                <button
                  type="button"
                  className="notes-search__clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <Segmented
              size="sm"
              label="Which notes"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'All' },
                { value: 'pinned', label: 'Pinned' },
                { value: 'linked', label: 'Linked to tasks' },
              ]}
            />

            <div className="notes-list__filters">
              <Select
                className="input--sm"
                value={category}
                onChange={setCategory}
                aria-label="Filter by category"
                options={[
                  { value: 'all', label: 'Any category' },
                  ...settings.categories.map((c) => ({ value: c.name, label: c.name })),
                  { value: 'none', label: 'No category' },
                ]}
              />

              <Select
                className="input--sm"
                value={tag}
                onChange={setTag}
                aria-label="Filter by tag"
                disabled={!allTags.length}
                options={[{ value: '', label: allTags.length ? 'Any tag' : 'No tags yet' }, ...allTags.map((t) => ({ value: t, label: `#${t}` }))]}
              />
            </div>

            {!hasNotes ? (
              <EmptyState icon={NotebookPen} title="No notes yet" compact>
                What you write is saved here.
              </EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No notes match"
                compact
                action={
                  filtering && (
                    <Button size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )
                }
              >
                Try another word, or clear the filters.
              </EmptyState>
            ) : (
              <div className="notes-list__scroll">
                {pinned.length > 0 && (
                  <>
                    <h3 className="task-group__label">
                      <SectionBadge small icon={Pin} tone={1} />
                      Pinned
                    </h3>
                    <ul className="note-items">{pinned.map(renderItem)}</ul>
                  </>
                )}
                {rest.length > 0 && (
                  <>
                    {pinned.length > 0 && (
                      <h3 className="task-group__label">
                        <SectionBadge small icon={Files} tone={2} />
                        Others
                      </h3>
                    )}
                    <ul className="note-items">{rest.map(renderItem)}</ul>
                  </>
                )}
              </div>
            )}
          </aside>

          <section className={cx('note-pane', full && 'is-full')}>
            {selected ? (
              <NoteEditor key={selected.id} note={selected} isNew={!saved} allTags={allTags} onClose={() => select(null)} full={full} onFull={setFull} />
            ) : selectedId ? (
              <EmptyState
                icon={SearchX}
                title="This note isn't available"
                action={<Button onClick={() => select(null)}>Back to notes</Button>}
              >
                It may have been moved to the trash. You can restore it from Settings.
              </EmptyState>
            ) : (
              <EmptyState
                icon={NotebookPen}
                title="Pick a note or start a new one"
                action={
                  <Button variant="primary" icon={Plus} onClick={newNote}>
                    New note
                  </Button>
                }
              >
                Notes save automatically as you type.
              </EmptyState>
            )}
          </section>
        </div>
      )}
    </div>
  );
}