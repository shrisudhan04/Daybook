import { useMemo, useState } from 'react';
import { CalendarDays, Image as ImageIcon, Plus, Timer } from 'lucide-react';
import { cellText, isSection, tidy } from '../../utils/tables';
import { dayColumn, numberColumn, subjectColumn } from '../../utils/rowTools';
import { hoursColumn } from '../../utils/timeSpent';
import { cx, plural } from '../../utils/cx';
import { repeatingColumns } from '../../utils/tableChart';
import { Elapsed } from './TableTools';

const PAGE = 50;

/**
 * The rows as cards under each status. Drag a card to another column, or choose Move to in its menu (phones and the
 * keyboard). `rows` are the ones the search and filters show; `menu(row)` gives a card's "⋯" button.
 */
export function TableBoard({ table, column, rows, only, text, about, menu, adding, onAdding, onMove, onAdd, onOpen }) {
  const [drag, setDrag] = useState(null); // { id, over }
  const [limits, setLimits] = useState({});
  const [title, setTitle] = useState('');
  const known = new Set(column.options.map((o) => o.id));
  const cards = rows.filter((r) => !isSection(r));
  const loose = cards.filter((r) => !known.has(r.cells[column.id]));
  const lanes = [
    ...column.options.map((o) => ({ ...o, rows: cards.filter((r) => r.cells[column.id] === o.id) })),
    ...(loose.length ? [{ id: '', label: 'Not set', color: 'grey', rows: loose }] : []),
  ].filter((l) => !only || (only === 'none' ? l.id === '' : l.id === only));

  const [number, date, subject, hours] = [numberColumn(table), dayColumn(table), subjectColumn(table), hoursColumn(table)];
  const facts = table.columns.filter((c) => c.type === 'status' && c !== column);
  const words = useMemo(() => repeatingColumns(table), [table]);
  const add = async (lane) => {
    const value = tidy(title);
    if (!value) return;
    setTitle('');
    await onAdd(lane.id, value);
  };

  return (
    <div className="board" role="list" aria-label={`Rows by ${column.name}`}>
      {lanes.map((lane) => {
        const limit = limits[lane.id] || PAGE;
        return (
          <section
            key={lane.id}
            role="listitem"
            aria-label={`${lane.label}, ${plural(lane.rows.length, 'row')}`}
            className={cx('board__lane', `status--${lane.color}`, drag && drag.over === lane.id && drag.from !== lane.id && 'is-over')}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              if (drag.over !== lane.id) setDrag({ ...drag, over: lane.id });
            }}
            onDrop={(e) => {
              if (!drag) return;
              e.preventDefault();
              if (drag.from !== lane.id) onMove(drag.id, lane.id);
              setDrag(null);
            }}
          >
            <header className="board__head">
              <span className="status-dot" aria-hidden /> <strong>{lane.label}</strong> <span className="board__count">{lane.rows.length}</span>
              {subject && lane.id !== '' && (
                <button type="button" className="board__add" aria-label={`Add a row to ${lane.label}`} title="Add a row" onClick={() => onAdding(adding === lane.id ? null : lane.id)}>
                  <Plus size={16} aria-hidden />
                </button>
              )}
            </header>
            <div className="board__cards">
              {adding === lane.id && (
                <input
                  autoFocus
                  className="input"
                  placeholder={`${subject.name}, then Enter`}
                  aria-label={`New row in ${lane.label}`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(lane);
                    if (e.key === 'Escape') onAdding(null);
                  }}
                  onBlur={() => !tidy(title) && onAdding(null)}
                />
              )}
              {lane.rows.slice(0, limit).map((row) => {
                const pictures = Object.values(row.images || {}).flat().length;
                const day = date && text(row, date);
                const spent = hours && tidy(text(row, hours));
                return (
                  <article
                    key={row.id}
                    className={cx('board__card', drag?.id === row.id && 'is-dragged')}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', about(row));
                      setDrag({ id: row.id, from: lane.id, over: null });
                    }}
                    onDragEnd={() => setDrag(null)}
                  >
                    <div className="board__top">
                      <button type="button" className="board__title" title="Show this row in the table" onClick={() => onOpen(row.id)}>
                        {number && text(row, number) && <span className="board__number">{text(row, number)}</span>}
                        {about(row, true)}
                      </button>
                      {menu(row)}
                    </div>
                    <div className="board__facts">
                      {facts.map((c) => {
                        const option = c.options.find((o) => o.id === row.cells[c.id]);
                        return option ? (
                          <span key={c.id} className={`row-log__chip status--${option.color}`} title={c.name}>
                            {cellText(c, option.id)}
                          </span>
                        ) : null;
                      })}
                      {words.map((c) =>
                        tidy(text(row, c)) ? (
                          <span key={c.id} className="row-log__chip status--grey" title={c.name}>
                            {text(row, c)}
                          </span>
                        ) : null,
                      )}
                      {day && (
                        <span title={date.name}>
                          <CalendarDays size={13} aria-hidden /> {day}
                        </span>
                      )}
                      {row.timer ? (
                        <span className="is-running">
                          <Timer size={13} aria-hidden /> <Elapsed since={row.timer} />
                        </span>
                      ) : (
                        spent && (
                          <span title={hours.name}>
                            <Timer size={13} aria-hidden /> {spent} h
                          </span>
                        )
                      )}
                      {pictures > 0 && (
                        <span title={plural(pictures, 'picture')}>
                          <ImageIcon size={13} aria-hidden /> {pictures}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
              {lane.rows.length === 0 && adding !== lane.id && <p className="board__none">No rows</p>}
              {lane.rows.length > limit && (
                <button type="button" className="link" onClick={() => setLimits({ ...limits, [lane.id]: limit + PAGE })}>
                  Show more ({lane.rows.length - limit})
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
