import { useState } from 'react';
import { Trash2, Undo2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useClock } from '../../context/ClockContext';
import { deleteBill, payBill, readAmount, restoreBill, saveBill, unpayBill } from '../../services/billService';
import { BILL_CURRENCIES, BILL_REMINDERS, BILL_REPEATS, billDay, localCurrency, money } from '../../utils/bills';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

const CURRENCY_KEY = 'onedesk-bill-currency';
const SHOWN_PAYMENTS = 6;
const lastCurrency = () => {
  const kept = globalThis.localStorage?.getItem(CURRENCY_KEY);
  return BILL_CURRENCIES.includes(kept) ? kept : localCurrency();
};

export async function deleteBillWithUndo(note, toast) {
  try {
    await deleteBill(note.id);
    toast.push({
      message: `"${note.bill.name}" moved to trash.`,
      action: { label: 'Undo', onClick: () => restoreBill(note.id).catch((err) => toast.error(err.message)) },
    });
  } catch (err) {
    toast.error(err.message);
  }
}

export async function payWithUndo(note, toast, amount) {
  const { note: after, payment } = await payBill(note.id, amount, note.bill.date);
  toast.push({
    message: `"${note.bill.name}" paid${payment.amount === null ? '' : `, ${money(payment.amount, payment.currency)}`}.${after.bill.closed ? '' : ` Next on ${billDay(after.bill.date)}.`}`,
    action: { label: 'Undo', onClick: () => unpayBill(note.id, payment.id).catch((err) => toast.error(err.message)) },
    duration: 6000,
  });
}

/** Asks what a bill came to when its amount differs each time. */
export function PayDialog({ note, onClose }) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const pay = async (e) => {
    e.preventDefault();
    const n = readAmount(amount);
    if (n === undefined) return setError('Write a number.');
    try {
      await payWithUndo(note, toast, n);
    } catch (err) {
      toast.error(err.message);
    }
    return onClose();
  };
  return (
    <Modal
      title={`Pay ${note.bill.name}`}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="pay-form">
            Mark as paid
          </Button>
        </>
      }
    >
      <form id="pay-form" className="task-form" onSubmit={pay} noValidate autoComplete="off">
        <Field label={`How much was it? (${note.bill.currency})`} hint="You can leave it empty." error={error}>
          <input
            className="input"
            inputMode="decimal"
            value={amount}
            data-autofocus
            onChange={(e) => {
              setAmount(e.target.value);
              setError('');
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}

/** Adds a bill, or changes one and shows what was paid. */
export function BillDialog({ item, onClose }) {
  const toast = useToast();
  const { todayKey } = useClock();
  const [draft, setDraft] = useState(() => ({ name: '', currency: lastCurrency(), date: '', repeat: 'monthly', remind: '1', time: '09:00', ...item?.bill, amount: item?.bill.amount ?? '' }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const paid = [...(item?.bill.paid || [])].reverse();
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await saveBill(item?.id, draft);
      globalThis.localStorage?.setItem(CURRENCY_KEY, draft.currency);
      toast.success(item ? 'Changes saved.' : 'Bill saved.');
      onClose();
    } catch (err) {
      if (err.errors) setErrors(err.errors);
      else toast.error(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={item ? 'Bill' : 'New bill'}
      onRequestClose={onClose}
      footer={
        <>
          {item && (
            <div className="modal__footer-start">
              <Button
                variant="ghost-danger"
                icon={Trash2}
                onClick={() => {
                  onClose();
                  deleteBillWithUndo(item, toast);
                }}
              >
                Delete
              </Button>
            </div>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="bill-form" disabled={saving}>
            {item ? 'Save changes' : 'Save bill'}
          </Button>
        </>
      }
    >
      <form id="bill-form" className="task-form" onSubmit={save} noValidate autoComplete="off">
        <Field label="What for" error={errors.name}>
          <input className="input" value={draft.name} maxLength={100} placeholder="e.g. Electricity" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="renewal-pair">
          <Field
            label="Amount"
            error={errors.amount}
            hint="Leave it empty if it differs each time."
            addon={<Select className="bill-currency" value={draft.currency} onChange={(currency) => set({ currency })} options={BILL_CURRENCIES.map((c) => ({ value: c, label: c }))} aria-label="Currency" />}
          >
            <input className="input" inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />
          </Field>
          <Field label="Due on" error={errors.date}>
            <DateInput value={draft.date} onChange={(date) => set({ date })} />
          </Field>
          <Field label="Repeats">
            <Select value={draft.repeat} onChange={(repeat) => set({ repeat })} options={BILL_REPEATS} aria-label="Repeats" />
          </Field>
          <Field label="Remind me">
            <Select value={draft.remind} onChange={(remind) => set({ remind })} options={BILL_REMINDERS} aria-label="Remind me" />
          </Field>
          {draft.remind !== 'none' && (
            <Field label="Time" error={errors.time}>
              <DateInput type="time" value={draft.time} onChange={(time) => set({ time })} />
            </Field>
          )}
        </div>
        {paid.length > 0 && (
          <div className="field">
            <span className="field__label">Paid</span>
            <ul className="bill-paid">
              {paid.slice(0, SHOWN_PAYMENTS).map((p, i) => (
                <li key={p.id}>
                  <span>
                    {billDay(p.date)}
                    {p.date.slice(0, 4) !== todayKey.slice(0, 4) && `, ${p.date.slice(0, 4)}`}
                  </span>
                  <span className="bill-paid__amount">{p.amount === null ? '' : money(p.amount, p.currency)}</span>
                  {i === 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Undo2}
                      onClick={() =>
                        unpayBill(item.id, p.id)
                          .then(() => {
                            toast.success(`${billDay(p.date)} is due again.`);
                            onClose();
                          })
                          .catch((err) => toast.error(err.message))
                      }
                    >
                      Not paid
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Modal>
  );
}
