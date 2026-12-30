import { ChevronLeft, ChevronRight, MessageSquareText } from 'lucide-react';
import { openLink } from '../../platform/files';
import { cx } from '../../utils/cx';
import { linkedSpans } from '../../utils/textLinks';
import { runsOf } from '../../utils/textRuns';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Thumb } from './CellImageViewer';
import { CommentList } from './CommentDialog';
import { RowLog } from './RowHistoryDialog';

/** The links in a row's texts, each once: [{ href, text }]. */
function linksOf(table, row) {
  const found = new Map();
  for (const c of table.columns) {
    const text = String(row.cells[c.id] ?? '');
    if (c.type !== 'text' || !text) continue;
    for (const s of linkedSpans(text, runsOf(row, c.id, text)) || []) if (s.link && !found.has(s.link)) found.set(s.link, text.slice(s.from, s.to));
  }
  return [...found].map(([href, text]) => ({ href, text }));
}

/**
 * One row as a page: every column with room for its text, then its pictures, links, comments and status history.
 * `field(row, column)` draws a column's value, ready to change. `step(by)` goes to the row before or after.
 */
export function RowPage({ tableId, table, row, title, main, field, place, count, step, onPicture, onComment, onClose }) {
  const pictures = table.columns.flatMap((c) => (row.images?.[c.id] || []).map((image) => ({ ...image, colId: c.id, column: c.name })));
  const commented = table.columns.filter((c) => row.comments?.[c.id]?.length);
  const links = linksOf(table, row);
  return (
    <Modal
      title={title}
      size="lg"
      className="row-page"
      onRequestClose={() => {
        // Escape while typing ends the typing (what you wrote is kept), and only then closes the page.
        const typing = document.activeElement?.closest?.('.row-page .cell-rich, .row-page .cell-input');
        if (typing) typing.blur();
        else onClose();
      }}
      footer={
        <>
          <span className="row-page__place">
            Row {place + 1} of {count}
          </span>
          <IconButton icon={ChevronLeft} label="Row before" disabled={place <= 0} onClick={() => step(-1)} />
          <IconButton icon={ChevronRight} label="Row after" disabled={place >= count - 1} onClick={() => step(1)} />
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div
        className="row-page__fields"
        onClickCapture={(e) => {
          const link = e.target.closest?.('a.text-link');
          if (!link || e.target.closest('.cell-rich')) return;
          e.preventDefault();
          e.stopPropagation();
          openLink(link.getAttribute('href')).catch(() => {});
        }}
      >
        {table.columns.map((c) => (
          <div key={c.id} className={cx('row-page__field', `is-${c.type}`)}>
            <span className="row-page__name">{c.name}</span>
            <div className="row-page__value">{field(row, c)}</div>
            <IconButton icon={MessageSquareText} size={15} label={`Comment on ${c.name}`} className={cx('row-page__comment', row.comments?.[c.id]?.length && 'is-on')} onClick={() => onComment(c.id)} />
          </div>
        ))}
      </div>
      {pictures.length > 0 && (
        <section className="row-page__part">
          <h3>Pictures</h3>
          <div className="img-thumbs">
            {pictures.map((x, i) => (
              <Thumb key={x.id} tableId={tableId} image={x} number={i + 1} count={pictures.length} onOpen={() => onPicture(x)} />
            ))}
          </div>
        </section>
      )}
      {links.length > 0 && (
        <section className="row-page__part">
          <h3>Links</h3>
          <ul className="row-page__links">
            {links.map((l) => (
              <li key={l.href}>
                <button type="button" title={l.href} onClick={() => openLink(l.href).catch(() => {})}>
                  {l.text}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {commented.length > 0 && (
        <section className="row-page__part">
          <h3>Comments</h3>
          {commented.map((c) => (
            <div key={c.id}>
              <p className="row-page__on">{c.name}</p>
              <CommentList comments={row.comments[c.id]} />
            </div>
          ))}
        </section>
      )}
      {main && (
        <section className="row-page__part">
          <h3>{main.name} history</h3>
          <RowLog row={row} column={main} />
        </section>
      )}
    </Modal>
  );
}
