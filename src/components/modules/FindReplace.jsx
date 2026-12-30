import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { changeCells, replaceCells } from '../../services/moduleService';
import { findCells } from '../../utils/tableView';
import { plural } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { Select } from '../ui/Select';
import { CheckItem } from './ColumnMenu';

const same = (a, b) => !!a && !!b && a.rowId === b.rowId && a.columnId === b.columnId;
const EVERYWHERE = 'all';

/**
 * Find and replace in the rows that are showing, as in Excel. It floats beside the table so you can see what it finds.
 * `current` is the cell it is on; `onShow(cell)` moves there, and `onSearch` gets what to mark. `focusKey` is new each time it is asked for.
 */
export function FindReplace({ id, table, rows, current, onShow, onSearch, focusKey, onClose }) {
  const toast = useToast();
  const field = useRef(null);
  const [find, setFind] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const [chosen, setChosen] = useState(EVERYWHERE);
  const [busy, setBusy] = useState(false);
  const column = table.columns.some((c) => c.id === chosen) ? chosen : null;
  const options = useMemo(() => ({ matchCase, whole, column }), [matchCase, whole, column]);
  const found = useMemo(() => findCells(table, rows, find, options), [table, rows, find, options]);
  const at = found.findIndex((f) => same(f, current));

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, [focusKey]);

  useEffect(() => onSearch({ find, ...options }), [find, options, onSearch]);
  useEffect(() => () => onSearch(null), [onSearch]);

  const go = (by) => {
    if (!found.length) return;
    onShow(at < 0 ? found[by > 0 ? 0 : found.length - 1] : found[(at + by + found.length) % found.length]);
  };
  const replace = async (cells) => {
    if (busy) return;
    setBusy(true);
    try {
      const { changes, skipped } = await replaceCells(id, cells, find, replacement, options);
      const left = skipped ? ` ${plural(skipped, 'cell')} left as ${skipped === 1 ? 'it was' : 'they were'}: the new text doesn't fit the column.` : '';
      if (changes.length) {
        toast.push({
          message: `Replaced in ${plural(changes.length, 'cell')}.${left}`,
          action: {
            label: 'Undo',
            onClick: () => changeCells(id, changes.map((c) => ({ ...c, from: c.to, to: c.from }))).catch((err) => toast.error(err.message)),
          },
        });
      } else toast.error(`Nothing was replaced.${left}`);
    } catch (err) {
      toast.error(err.message);
    }
    setBusy(false);
  };
  const replaceOne = async () => {
    if (at < 0) return go(1);
    const next = found.length > 1 ? found[(at + 1) % found.length] : null;
    await replace([found[at]]);
    return next && onShow(next);
  };

  return (
    <section
      className="find-panel"
      aria-label="Find and replace"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header className="find-panel__head">
        <h3>Find and replace</h3>
        <IconButton tone="close" icon={X} label="Close find and replace" onClick={onClose} />
      </header>
      <form
        className="find-panel__form"
        onSubmit={(e) => {
          e.preventDefault();
          go(1);
        }}
      >
        <div className="find-panel__find">
          <input ref={field} className="input input--sm" autoComplete="off" placeholder="Find" aria-label="Find" value={find} onChange={(e) => setFind(e.target.value)} />
          <span className="find-panel__count" role="status">
            {find && (found.length ? `${at + 1 || '–'} of ${found.length}` : 'None')}
          </span>
          <IconButton icon={ArrowUp} label="Find previous" disabled={!found.length} onClick={() => go(-1)} />
          <IconButton icon={ArrowDown} label="Find next" type="submit" disabled={!found.length} />
        </div>
        <input className="input input--sm" autoComplete="off" placeholder="Replace with" aria-label="Replace with" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
        <Select
          className="input--sm"
          aria-label="Look in"
          value={column ?? EVERYWHERE}
          options={[{ value: EVERYWHERE, label: 'Look in all columns' }, ...table.columns.map((c) => ({ value: c.id, label: c.name }))]}
          onChange={setChosen}
        />
        <div className="find-panel__options">
          <CheckItem checked={matchCase} onClick={() => setMatchCase(!matchCase)}>
            Match case
          </CheckItem>
          <CheckItem checked={whole} onClick={() => setWhole(!whole)}>
            Match entire cell
          </CheckItem>
        </div>
        <div className="find-panel__foot">
          <Button size="sm" disabled={!found.length || busy} onClick={() => replace(found)}>
            Replace all
          </Button>
          <Button size="sm" variant="primary" disabled={!found.length || busy} onClick={replaceOne}>
            Replace
          </Button>
        </div>
      </form>
    </section>
  );
}
