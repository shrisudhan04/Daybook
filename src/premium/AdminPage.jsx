import { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Search, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Panel } from '../components/ui/misc';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../context/ToastContext';
import { adminAccounts, adminSavePlan, adminSetPremium, formatPrice, loadPlans } from './premiumService';
import { usePremium } from './usePremium';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function premiumNow(a) {
  return ['active', 'cancelling', 'granted'].includes(a.status) && (!a.current_end || new Date(a.current_end) > new Date());
}

function statusText(a) {
  if (!a.status || a.status === 'ended' || !premiumNow(a)) return a.status === 'pending' ? 'Free (payment not finished)' : 'Free';
  if (a.status === 'granted') return a.current_end ? `Given, until ${day(a.current_end)}` : 'Given, no end';
  if (a.status === 'cancelling') return `Paid ${a.plan}, ends ${day(a.current_end)}`;
  return `Paid ${a.plan}${a.current_end ? `, renews ${day(a.current_end)}` : ''}`;
}

/** The super admin's page: prices, and every account with its premium. Only the admin can open it. */
export default function AdminPage() {
  const me = usePremium();
  if (me.loading) return <div className="page" aria-busy="true" />;
  if (!me.admin)
    return (
      <div className="page">
        <PageHeader title="Admin" subtitle="Only the Onedesk admin can open this page." />
      </div>
    );
  return <Admin />;
}

function Admin() {
  const toast = useToast();
  const [accounts, setAccounts] = useState(null);
  const [plans, setPlans] = useState(null);
  const [find, setFind] = useState('');
  const [giving, setGiving] = useState(null);

  const load = useCallback(() => {
    adminAccounts().then(setAccounts, (e) => toast.error(e.message));
    loadPlans().then(setPlans, (e) => toast.error(e.message));
  }, [toast]);
  useEffect(load, [load]);

  const shown = useMemo(() => (accounts || []).filter((a) => !find || a.email?.toLowerCase().includes(find.toLowerCase())), [accounts, find]);
  const count = accounts?.filter(premiumNow).length ?? 0;

  const remove = async (a) => {
    try {
      await adminSetPremium(a.user_id, false);
      toast.success(`Premium removed from ${a.email}.${a.status === 'active' ? ' Cancel the subscription in Razorpay too, or it keeps charging.' : ''}`);
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="page admin">
      <PageHeader title="Admin" subtitle={accounts ? `${accounts.length} accounts, ${count} with Premium` : 'Loading…'} />

      <Panel title="Prices" icon={Crown} tone={2}>
        <p className="hint">A new price is used for new subscriptions; people already paying keep the price they signed up with.</p>
        <div className="admin__plans">{plans?.map((p) => <PlanEditor key={p.id} plan={p} onSaved={load} />)}</div>
      </Panel>

      <Panel title="Accounts" icon={ShieldCheck} tone={3}>
        <label className="admin__find">
          <Search size={15} aria-hidden />
          <input type="search" placeholder="Find an email" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find an email" />
        </label>
        {!accounts && <p className="hint">Loading…</p>}
        <ul className="admin__accounts">
          {shown.map((a) => (
            <li key={a.user_id} className="admin__account">
              <div className="admin__who">
                <strong>{a.email}</strong>
                <span className="hint">
                  Joined {day(a.created_at)}
                  {a.last_sign_in_at ? `, last signed in ${day(a.last_sign_in_at)}` : ''}
                </span>
              </div>
              <span className={premiumNow(a) ? 'admin__status is-premium' : 'admin__status'}>{statusText(a)}</span>
              <div className="admin__actions">
                {premiumNow(a) ? (
                  <Button size="sm" variant="ghost" onClick={() => remove(a)}>
                    Remove Premium
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setGiving(a)}>
                    Give Premium
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      {giving && (
        <GiveDialog
          account={giving}
          onClose={() => setGiving(null)}
          onGiven={() => {
            setGiving(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function PlanEditor({ plan, onSaved }) {
  const toast = useToast();
  const [rupees, setRupees] = useState(String(plan.amount / 100));
  const [active, setActive] = useState(plan.active);
  const [busy, setBusy] = useState(false);
  const amount = Math.round(Number(rupees) * 100);
  const valid = Number.isFinite(amount) && amount >= 100;
  const changed = amount !== plan.amount || active !== plan.active;

  const save = async () => {
    setBusy(true);
    try {
      await adminSavePlan(plan.id, { amount, active });
      toast.success(`${plan.name}: ${formatPrice(amount, plan.currency)}${active ? '' : ', not on sale'}.`);
      onSaved();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin__plan">
      <span className="admin__plan-name">{plan.name}</span>
      <label className="admin__price">
        <span aria-hidden>₹</span>
        <input type="number" min="1" step="1" inputMode="decimal" value={rupees} onChange={(e) => setRupees(e.target.value)} aria-label={`${plan.name} price in rupees`} />
        <span className="hint">/{plan.id === 'yearly' ? 'year' : 'month'}</span>
      </label>
      <label className="admin__onsale">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> On sale
      </label>
      <Button size="sm" variant="primary" onClick={save} disabled={!changed || !valid || busy}>
        {busy ? 'Saving…' : 'Save'}
      </Button>
    </div>
  );
}

const UNTIL = [
  { id: 'forever', label: 'No end' },
  { id: '1m', label: '1 month', months: 1 },
  { id: '3m', label: '3 months', months: 3 },
  { id: '1y', label: '1 year', months: 12 },
];

function GiveDialog({ account, onClose, onGiven }) {
  const toast = useToast();
  const [until, setUntil] = useState('forever');
  const [busy, setBusy] = useState(false);
  const give = async () => {
    setBusy(true);
    const months = UNTIL.find((u) => u.id === until)?.months;
    const end = months ? new Date(new Date().setMonth(new Date().getMonth() + months)).toISOString() : null;
    try {
      await adminSetPremium(account.user_id, true, end);
      toast.success(`${account.email} has Premium${end ? ` until ${day(end)}` : ''}.`);
      onGiven();
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Give Premium to ${account.email}`}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={give} disabled={busy}>
            {busy ? 'Giving…' : 'Give Premium'}
          </Button>
        </>
      }
    >
      <p className="hint">Free of charge. It unlocks on their devices the next time Onedesk opens.</p>
      <div className="admin__until" role="radiogroup" aria-label="How long">
        {UNTIL.map((u) => (
          <label key={u.id}>
            <input type="radio" name="until" checked={until === u.id} onChange={() => setUntil(u.id)} /> {u.label}
          </label>
        ))}
      </div>
    </Modal>
  );
}
