import { useState } from 'react';
import { Check, ChevronDown, ReceiptText, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { useHoldToShow } from '../../hooks/useHoldToShow';
import { cx, plural } from '../../utils/cx';
import { fromDayKey, relativeDayInline, toDayKey } from '../../utils/date';
import { nextReminderAt } from '../../utils/taskLogic';
import { billDay, dueIn, dueLabel, dueTone, money, monthTotals, payments, repeatText, sumText } from '../../utils/bills';
import { Button, IconButton } from '../ui/Button';
import { Panel } from '../ui/misc';
import { PayDialog, deleteBillWithUndo, payWithUndo } from './BillDialog';

const SHOWN_PAYMENTS = 12;

function BillRow({ note, reminder, onOpen, onPay }) {
  const { now, todayKey } = useClock();
  const toast = useToast();
  const hold = useHoldToShow();
  const b = note.bill;
  const days = dueIn(b, todayKey);
  const at = reminder && nextReminderAt(reminder);
  return (
    <li className={cx('alarm-row bill-row', hold.shown && 'is-holding')} {...hold.rowProps}>
      <button type="button" className="alarm-row__open" onClick={onOpen}>
        <span className={cx('renewal-icon', `status--${dueTone(days)}`)} aria-hidden>
          <ReceiptText size={18} />
        </span>
        <span className="alarm-row__text">
          <span className="alarm-row__title">{b.name}</span>
          <span className="alarm-row__when">
            {[billDay(b.date), repeatText(b), at && at > now && `reminder ${relativeDayInline(toDayKey(at), todayKey)}`].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      <span className="bill-due">
        {b.amount !== null && <span className="bill-due__amount">{money(b.amount, b.currency)}</span>}
        <span className={cx('renewal-left', `status--${dueTone(days)}`)}>{dueLabel(days)}</span>
      </span>
      {hold.shown && <IconButton icon={Trash2} label={`Delete "${b.name}"`} tone="danger" className="alarm-row__delete" onClick={() => deleteBillWithUndo(note, toast)} />}
      <Button size="sm" icon={Check} className="bill-pay" onClick={onPay} aria-label={`Mark ${b.name} as paid`}>
        Paid
      </Button>
    </li>
  );
}

/** What to pay and when, the soonest first, with this month's total; what was paid folds out below. */
export function BillsPanel({ notes, reminders, onOpen }) {
  const { todayKey } = useClock();
  const toast = useToast();
  const [showPaid, setShowPaid] = useState(false);
  const [asking, setAsking] = useState(null); // the bill whose amount is asked for
  const due = notes.filter((n) => !n.bill.closed).sort((a, b) => a.bill.date.localeCompare(b.bill.date) || a.bill.name.localeCompare(b.bill.name));
  const paid = payments(notes);
  const { left, paid: gone, unknown } = monthTotals(notes.map((n) => n.bill), todayKey);
  const pay = (note) => (note.bill.amount === null ? setAsking(note) : payWithUndo(note, toast).catch((err) => toast.error(err.message)));
  const month = format(fromDayKey(todayKey), 'MMMM');
  return (
    <Panel id="reminders-bills" title="Bills" icon={ReceiptText} tone={1}>
      <p className="bill-total">
        <span>
          Left to pay in {month} <strong>{left.size ? sumText(left) : unknown ? 'not known yet' : 'nothing'}</strong>
          {left.size > 0 && unknown > 0 && ` and ${plural(unknown, 'bill')} without an amount`}
        </span>
        {gone.size > 0 && (
          <span>
            Paid <strong>{sumText(gone)}</strong>
          </span>
        )}
      </p>
      {due.length > 0 && (
        <ul className="alarm-list">
          {due.map((n) => (
            <BillRow key={n.id} note={n} reminder={reminders.find((r) => r.bill === n.id)} onOpen={() => onOpen(n)} onPay={() => pay(n)} />
          ))}
        </ul>
      )}
      {paid.length > 0 && (
        <button type="button" className="bill-paid-toggle" aria-expanded={showPaid} onClick={() => setShowPaid((v) => !v)}>
          Paid <span className="group-head__count">{paid.length}</span>
          <ChevronDown size={14} aria-hidden className={cx('group-head__chev', !showPaid && 'is-folded')} />
        </button>
      )}
      {showPaid && (
        <ul className="bill-paid">
          {paid.slice(0, SHOWN_PAYMENTS).map(({ note, payment: p }) => (
            <li key={p.id}>
              <button type="button" className="link" onClick={() => onOpen(note)}>
                {note.bill.name}
              </button>
              <span>paid {relativeDayInline(toDayKey(new Date(p.at)), todayKey)}</span>
              <span className="bill-paid__amount">{p.amount === null ? '' : money(p.amount, p.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {asking && <PayDialog note={asking} onClose={() => setAsking(null)} />}
    </Panel>
  );
}
