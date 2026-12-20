import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Crown, History, LayoutDashboard, Megaphone, MousePointerClick, RefreshCw, Search, Settings2, ShieldCheck, Tag, Trash2, Users } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Panel } from '../components/ui/misc';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Segmented } from '../components/ui/Segmented';
import { useToast } from '../context/ToastContext';
import { cx } from '../utils/cx';
import {
  PREMIUM_FEATURES,
  adminAccount,
  adminAction,
  adminActivity,
  adminAccounts,
  adminDeleteAnnouncement,
  adminDeleteCoupon,
  adminSaveAnnouncement,
  adminSaveCoupon,
  adminSavePlan,
  adminSaveSettings,
  adminLockButton,
  adminPaymentModes,
  adminReminderDays,
  adminSetPremium,
  adminSettings,
  adminSummary,
  formatPrice,
  loadPlans,
} from './premiumService';
import { usePremium } from './usePremium';
import { describeButton } from './ButtonLocks';
import { useNavigate } from 'react-router-dom';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const rupees = (paise) => formatPrice(paise || 0);
const size = (bytes) =>
  bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes > 1e3 ? `${Math.round(bytes / 1e3)} KB` : `${bytes || 0} B`;

function premiumNow(a) {
  return ['active', 'cancelling', 'granted', 'paid'].includes(a.status) && (!a.current_end || new Date(a.current_end) > new Date());
}
const paying = (a) => premiumNow(a) && ['active', 'cancelling'].includes(a.status);

function statusText(a) {
  if (!a.status || a.status === 'ended' || !premiumNow(a)) return a.status === 'pending' ? 'Free (payment not finished)' : 'Free';
  if (a.status === 'granted') return a.plan === 'coupon' ? `Code, until ${day(a.current_end)}` : a.current_end ? `Given, until ${day(a.current_end)}` : 'Given, no end';
  if (a.status === 'cancelling') return `Paid ${a.plan}, ends ${day(a.current_end)}`;
  if (a.status === 'paid') return `Paid once, until ${day(a.current_end)}`;
  return `Paid ${a.plan}${a.current_end ? `, renews ${day(a.current_end)}` : ''}`;
}

const TABS = [
  { value: 'overview', label: 'Overview', icon: LayoutDashboard },
  { value: 'accounts', label: 'Accounts', icon: Users },
  { value: 'prices', label: 'Prices', icon: Crown },
  { value: 'coupons', label: 'Coupons', icon: Tag },
  { value: 'offers', label: 'Offers', icon: Settings2 },
  { value: 'announcements', label: 'Announcements', icon: Megaphone },
  { value: 'activity', label: 'Activity', icon: History },
];

/** The super admin's page. Only the admin can open it. */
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
  const [tab, setTab] = useState(() => sessionStorage.getItem('onedesk-admin-tab') || 'overview');
  const choose = (t) => {
    sessionStorage.setItem('onedesk-admin-tab', t);
    setTab(t);
  };
  return (
    <div className="page admin">
      <PageHeader title="Admin" subtitle="Prices, accounts, offers and what happens in Onedesk." />
      <div className="admin__tabs">
        <Segmented value={tab} onChange={choose} options={TABS.map(({ value, label }) => ({ value, label }))} label="Admin sections" />
      </div>
      <div className="admin__body" key={tab}>
        {tab === 'overview' && <Overview />}
        {tab === 'accounts' && <Accounts />}
        {tab === 'prices' && <Prices />}
        {tab === 'coupons' && <Coupons />}
        {tab === 'offers' && <Offers />}
        {tab === 'announcements' && <Announcements />}
        {tab === 'activity' && <Activity />}
      </div>
    </div>
  );
}

/** Loads something for a tab, with the toast for errors and a way to load again. */
function useLoad(load) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const reload = useCallback(() => {
    load().then(setData, (e) => toast.error(e.message));
  }, [load, toast]);
  useEffect(reload, [reload]);
  return [data, reload];
}

// ── Overview ───────────────────────────────────────────────────────────────────

function Stat({ label, value, note }) {
  return (
    <div className="admin__stat">
      <span className="admin__stat-label">{label}</span>
      <strong className="admin__stat-value">{value}</strong>
      {note && <span className="hint">{note}</span>}
    </div>
  );
}

function Overview() {
  const toast = useToast();
  const [s, reload] = useLoad(adminSummary);
  const [fetching, setFetching] = useState(false);
  const fetchAll = async () => {
    setFetching(true);
    try {
      const { found, subscriptions } = await adminAction('payments_all');
      toast.success(`Checked ${subscriptions} subscription${subscriptions === 1 ? '' : 's'} in Razorpay: ${found} payment${found === 1 ? '' : 's'}.`);
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setFetching(false);
    }
  };
  if (!s) return <p className="hint">Loading…</p>;
  const change = s.income_last_month ? Math.round(((s.income_month - s.income_last_month) / s.income_last_month) * 100) : null;
  return (
    <>
      <div className="admin__stats">
        <Stat label="Income this month" value={rupees(s.income_month)} note={change === null ? `Last month ${rupees(s.income_last_month)}` : `${change >= 0 ? '+' : ''}${change}% on last month (${rupees(s.income_last_month)})`} />
        <Stat label="Income in all" value={rupees(s.income_total)} note="After refunds" />
        <Stat label="Paying accounts" value={s.paying} note={`${s.paying_monthly} monthly, ${s.paying_yearly} yearly${s.paying_once ? `, ${s.paying_once} paid once` : ''}${s.stopping ? `, ${s.stopping} stopping` : ''}`} />
        <Stat label="Premium given" value={s.given} note="By you or by codes" />
        <Stat label="Accounts" value={s.accounts} note={`${s.new_accounts_month} new this month`} />
        <Stat label="Subscriptions this month" value={`+${s.new_subs_month} / −${s.ended_subs_month}`} note="Started / ended" />
        <Stat label="Failed renewals this month" value={s.failed_month} note="Razorpay retries them" />
      </div>
      <div className="admin__foot">
        <Button size="sm" icon={RefreshCw} onClick={fetchAll} disabled={fetching}>
          {fetching ? 'Fetching from Razorpay…' : 'Fetch all payments from Razorpay'}
        </Button>
        <p className="hint">Payments arrive by themselves as they happen. Fetch brings in any from before, or ones that were missed; doing it twice counts nothing twice.</p>
      </div>
    </>
  );
}

// ── Accounts ───────────────────────────────────────────────────────────────────

/** Premium the admin gave (not paid for): the only kind the list's Remove takes away. */
const given = (a) => premiumNow(a) && a.status === 'granted';

function Accounts() {
  const toast = useToast();
  const [accounts, reload] = useLoad(adminAccounts);
  const [find, setFind] = useState('');
  const [open, setOpen] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [giving, setGiving] = useState(null); // the accounts the Give pop-up is for
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => (accounts || []).filter((a) => !find || a.email?.toLowerCase().includes(find.toLowerCase())), [accounts, find]);

  const chosen = (accounts || []).filter((a) => picked.has(a.user_id));
  const canGive = chosen.filter((a) => !premiumNow(a));
  const canRemove = chosen.filter(given);
  const allShown = shown.length > 0 && shown.every((a) => picked.has(a.user_id));
  const pick = (id, on) =>
    setPicked((now) => {
      const next = new Set(now);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const pickShown = (on) =>
    setPicked((now) => {
      const next = new Set(now);
      shown.forEach((a) => (on ? next.add(a.user_id) : next.delete(a.user_id)));
      return next;
    });
  const done = () => {
    setGiving(null);
    setRemoving(null);
    setPicked(new Set());
    reload();
  };

  const remove = async (list) => {
    setBusy(true);
    let failed = 0;
    for (const a of list) {
      try {
        await adminSetPremium(a.user_id, false);
      } catch {
        failed += 1;
      }
    }
    setBusy(false);
    if (failed) toast.error(`Couldn't remove Premium from ${failed} of ${list.length}.`);
    else toast.success(list.length === 1 ? `Premium removed from ${list[0].email}.` : `Premium removed from ${list.length} accounts.`);
    done();
  };

  return (
    <Panel title={accounts ? `Accounts (${accounts.length})` : 'Accounts'} icon={ShieldCheck} tone={3}>
      <label className="admin__find">
        <Search size={15} aria-hidden />
        <input type="search" placeholder="Find an email" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find an email" />
      </label>
      {!accounts && <p className="hint">Loading…</p>}
      {accounts && shown.length > 0 && (
        <div className={cx('admin__picked', chosen.length > 0 && 'is-on')}>
          <label className="admin__pick">
            <input type="checkbox" checked={allShown} onChange={(e) => pickShown(e.target.checked)} aria-label={find ? 'Tick every account shown' : 'Tick every account'} />
          </label>
          {chosen.length === 0 ? (
            <span className="hint">Tick accounts to give or remove Premium for several at once.</span>
          ) : (
            <>
              <strong>{chosen.length} ticked</strong>
              <Button size="sm" variant="primary" icon={Crown} disabled={!canGive.length || busy} onClick={() => setGiving(canGive)}>
                Give Premium{canGive.length && canGive.length !== chosen.length ? ` (${canGive.length})` : ''}
              </Button>
              <Button size="sm" disabled={!canRemove.length || busy} onClick={() => setRemoving(canRemove)}>
                Remove Premium{canRemove.length && canRemove.length !== chosen.length ? ` (${canRemove.length})` : ''}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                Clear
              </Button>
              {(canGive.length < chosen.length || canRemove.length < chosen.length) && (
                <span className="hint">Give skips accounts that have Premium now; Remove only takes back Premium you gave, never paid Premium.</span>
              )}
            </>
          )}
        </div>
      )}
      <ul className="admin__accounts">
        {shown.map((a) => (
          <li key={a.user_id} className={cx('admin__row', picked.has(a.user_id) && 'is-picked')}>
            <label className="admin__pick">
              <input type="checkbox" checked={picked.has(a.user_id)} onChange={(e) => pick(a.user_id, e.target.checked)} aria-label={`Tick ${a.email}`} />
            </label>
            <button type="button" className="admin__account" onClick={() => setOpen(a)}>
              <span className="admin__who">
                <strong>{a.email}</strong>
                <span className="hint">
                  Joined {day(a.created_at)}
                  {a.last_sign_in_at ? `, last signed in ${day(a.last_sign_in_at)}` : ''}
                </span>
              </span>
              {a.blocked && <span className="admin__tag admin__tag--danger">Blocked</span>}
              <span className={premiumNow(a) ? 'admin__status is-premium' : 'admin__status'}>{statusText(a)}</span>
            </button>
            <span className="admin__quick">
              {!premiumNow(a) && (
                <Button size="sm" icon={Crown} onClick={() => setGiving([a])} disabled={busy}>
                  Give Premium
                </Button>
              )}
              {given(a) && (
                <Button size="sm" variant="ghost" onClick={() => setRemoving([a])} disabled={busy}>
                  Remove
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {accounts && !shown.length && <p className="hint">No account has that email.</p>}
      {giving && <GiveDialog accounts={giving} onClose={() => setGiving(null)} onGiven={done} />}
      {removing && (
        <Modal
          title={removing.length === 1 ? `Remove Premium from ${removing[0].email}?` : `Remove Premium from ${removing.length} accounts?`}
          size="sm"
          onRequestClose={() => setRemoving(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => remove(removing)} disabled={busy}>
                {busy ? 'Removing…' : 'Remove Premium'}
              </Button>
            </>
          }
        >
          <p className="hint">Only Premium you gave is taken back. Their notes, tables and everything else stay; the Premium parts lock again.</p>
          {removing.length > 1 && (
            <ul className="admin__list">
              {removing.map((a) => (
                <li key={a.user_id}>{a.email}</li>
              ))}
            </ul>
          )}
        </Modal>
      )}
      {open && (
        <AccountDialog
          account={open}
          onClose={() => setOpen(null)}
          onChanged={reload}
          onDeleted={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

const KIND_LABELS = {
  task: 'Tasks',
  note: 'Notes and pages (notes, meetings, tables, tickets, documents)',
  activity: 'History entries',
  secret: 'Passwords (scrambled; nobody can read them)',
};
const PLATFORMS = { web: 'Web', electron: 'Windows', android: 'Android', ios: 'iPhone', excel: 'Excel panel' };

function AccountDialog({ account, onClose, onChanged, onDeleted }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState('');
  const [ask, setAsk] = useState(null); // which question is open: give, cancel, { refund }, block, delete

  const load = useCallback(() => adminAccount(account.user_id).then(setD, (e) => toast.error(e.message)), [account.user_id, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (label, fn, done) => {
    setBusy(label);
    try {
      await fn();
      if (done) toast.success(done);
      setAsk(null);
      if (label === 'delete') return onDeleted();
      await load();
      onChanged();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const p = d?.premium;
  const row = p ? { ...p, user_id: account.user_id } : { status: null };
  return (
    <Modal title={account.email} size="lg" onRequestClose={onClose} className="admin-account">
      {!d && <p className="hint">Loading…</p>}
      {d && (
        <div className="admin-account__grid">
          <section>
            <h3>Account</h3>
            <dl className="admin__facts">
              <dt>Joined</dt>
              <dd>{day(d.created_at)}</dd>
              <dt>Last signed in</dt>
              <dd>{d.last_sign_in_at ? when(d.last_sign_in_at) : 'Never'}</dd>
              <dt>State</dt>
              <dd>{d.blocked ? <span className="admin__tag admin__tag--danger">Blocked</span> : 'Can sign in'}</dd>
              {d.coupons.length > 0 && (
                <>
                  <dt>Codes used</dt>
                  <dd>{d.coupons.join(', ')}</dd>
                </>
              )}
            </dl>
          </section>

          <section>
            <h3>What it keeps</h3>
            <p className="hint">Counts only. The content stays private to the account.</p>
            <dl className="admin__facts">
              {Object.keys(KIND_LABELS).map((k) => (
                <div key={k} className="admin__fact">
                  <dt>{KIND_LABELS[k]}</dt>
                  <dd>{d.items[k] || 0}</dd>
                </div>
              ))}
              <div className="admin__fact">
                <dt>Files</dt>
                <dd>
                  {d.files.count} ({size(d.files.bytes)})
                </dd>
              </div>
            </dl>
          </section>

          <section>
            <h3>Devices</h3>
            {d.devices.length === 0 ? (
              <p className="hint">No sign-ins on record.</p>
            ) : (
              <ul className="admin__list">
                {d.devices.map((v) => (
                  <li key={v.platform}>
                    <strong>{PLATFORMS[v.platform] || v.platform}</strong> {v.version ? <span className="hint">{v.version}</span> : <span className="hint">version not known</span>}
                    <span className="hint"> · last seen {when(v.last_seen)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3>Premium</h3>
            <p>{statusText(row)}</p>
            <div className="admin__actions">
              {!premiumNow(row) && (
                <Button size="sm" onClick={() => setAsk('give')}>
                  Give Premium
                </Button>
              )}
              {premiumNow(row) && row.status === 'granted' && (
                <Button size="sm" variant="ghost" disabled={busy === 'remove'} onClick={() => run('remove', () => adminSetPremium(account.user_id, false), `Premium removed from ${d.email}.`)}>
                  Remove Premium
                </Button>
              )}
              {paying(row) && (
                <Button size="sm" variant="ghost" onClick={() => setAsk('cancel')}>
                  Cancel subscription
                </Button>
              )}
            </div>
          </section>

          <section className="admin-account__wide">
            <div className="admin__row-head">
              <h3>Payments</h3>
              <Button size="sm" variant="ghost" icon={RefreshCw} disabled={busy === 'payments'} onClick={() => run('payments', () => adminAction('payments', { user_id: account.user_id }), 'Payments fetched from Razorpay.')}>
                {busy === 'payments' ? 'Fetching…' : 'Fetch from Razorpay'}
              </Button>
            </div>
            {d.payments.length === 0 ? (
              <p className="hint">No payments.</p>
            ) : (
              <div className="admin__table-wrap">
                <table className="admin__table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>State</th>
                      <th>Method</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.payments.map((x) => (
                      <tr key={x.id}>
                        <td>{when(x.created_at)}</td>
                        <td>{rupees(x.amount)}</td>
                        <td>
                          {x.status === 'captured' ? 'Paid' : x.status === 'refunded' ? 'Refunded' : x.status === 'failed' ? 'Failed' : x.status}
                          {x.refunded > 0 && x.refunded < x.amount && <span className="hint"> ({rupees(x.refunded)} refunded)</span>}
                        </td>
                        <td>{x.method || ''}</td>
                        <td>
                          {x.status === 'captured' && x.refunded < x.amount && (
                            <Button size="sm" variant="ghost" onClick={() => setAsk({ refund: x })}>
                              Refund
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {!d.is_me && (
            <section className="admin-account__wide">
              <h3>Account access</h3>
              <div className="admin__actions">
                {d.blocked ? (
                  <Button size="sm" disabled={busy === 'block'} onClick={() => run('block', () => adminAction('unblock', { user_id: account.user_id }), `${d.email} can sign in again.`)}>
                    Unblock
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" icon={Ban} onClick={() => setAsk('block')}>
                    Block
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon={Trash2} className="admin__delete" onClick={() => setAsk('delete')}>
                  Delete account
                </Button>
              </div>
            </section>
          )}
        </div>
      )}

      {ask === 'give' && <GiveDialog account={account} onClose={() => setAsk(null)} onGiven={() => run('give', async () => {})} />}
      {ask === 'cancel' && (
        <CancelDialog
          email={d.email}
          end={row.current_end}
          busy={busy === 'cancel'}
          onCancel={(now) => run('cancel', () => adminAction('cancel_subscription', { user_id: account.user_id, now }), 'Subscription cancelled.')}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.refund && (
        <RefundDialog
          payment={ask.refund}
          busy={busy === 'refund'}
          onRefund={(amount, reason) =>
            run('refund', () => adminAction('refund', { payment_id: ask.refund.id, amount, reason }), 'Refund sent. It reaches the account in 5–7 working days.')
          }
          onClose={() => setAsk(null)}
        />
      )}
      {ask === 'block' && (
        <TypeToConfirm
          title={`Block ${d.email}?`}
          text="They are signed out on every device, Onedesk stops syncing for them at once, and they can't sign in again until you unblock them. Their data is kept. Any subscription keeps running: cancel it first if they shouldn't be charged."
          reasonLabel="Reason (for the activity log)"
          confirmLabel="Block"
          busy={busy === 'block'}
          onConfirm={(reason) => run('block', () => adminAction('block', { user_id: account.user_id, reason }), `${d.email} is blocked.`)}
          onClose={() => setAsk(null)}
        />
      )}
      {ask === 'delete' && (
        <TypeToConfirm
          title={`Delete ${d.email}?`}
          text="This deletes the account and everything in it: tasks, notes, files and passwords, from the cloud. Any subscription is cancelled. Payment records are kept. This can't be undone."
          match={d.email}
          confirmLabel="Delete for good"
          busy={busy === 'delete'}
          onConfirm={() => run('delete', () => adminAction('delete_account', { user_id: account.user_id }), `${d.email} was deleted.`)}
          onClose={() => setAsk(null)}
        />
      )}
    </Modal>
  );
}

function CancelDialog({ email, end, busy, onCancel, onClose }) {
  const [now, setNow] = useState(false);
  return (
    <Modal
      title="Cancel the subscription?"
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => onCancel(now)}>
            {busy ? 'Cancelling…' : 'Cancel subscription'}
          </Button>
        </>
      }
    >
      <p>Razorpay stops charging {email}.</p>
      <div className="admin__choices" role="radiogroup">
        <label className="admin__choice">
          <input type="radio" name="when" checked={!now} onChange={() => setNow(false)} />
          <span>
            <strong>At the end of the paid period</strong>
            <span className="hint">Premium stays until {day(end) || 'then'}.</span>
          </span>
        </label>
        <label className="admin__choice">
          <input type="radio" name="when" checked={now} onChange={() => setNow(true)} />
          <span>
            <strong>Now</strong>
            <span className="hint">Premium ends straight away. Refund the last payment too if you want to.</span>
          </span>
        </label>
      </div>
    </Modal>
  );
}

function RefundDialog({ payment, busy, onRefund, onClose }) {
  const left = payment.amount - payment.refunded;
  const [rupeesText, setRupeesText] = useState(String(left / 100));
  const [reason, setReason] = useState('');
  const amount = Math.round(Number(rupeesText) * 100);
  const valid = Number.isFinite(amount) && amount > 0 && amount <= left;
  return (
    <Modal
      title="Refund this payment?"
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Don't refund
          </Button>
          <Button variant="danger" disabled={busy || !valid} onClick={() => onRefund(amount, reason)}>
            {busy ? 'Refunding…' : `Refund ${valid ? rupees(amount) : ''}`}
          </Button>
        </>
      }
    >
      <p>
        {rupees(payment.amount)} paid {when(payment.created_at)}. The money goes back to the same UPI, card or bank account through Razorpay. Razorpay's fee may not come back to you.
      </p>
      <label className="admin__field">
        <span>Amount (₹), up to {rupees(left)}</span>
        <input className="input" type="number" min="1" step="1" value={rupeesText} onChange={(e) => setRupeesText(e.target.value)} />
      </label>
      <label className="admin__field">
        <span>Reason (for the activity log)</span>
        <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. charged twice" />
      </label>
      <p className="hint">A refund doesn't end Premium or the subscription: cancel that separately if needed.</p>
    </Modal>
  );
}

function TypeToConfirm({ title, text, match, reasonLabel, confirmLabel, busy, onConfirm, onClose }) {
  const [typed, setTyped] = useState('');
  const ready = match ? typed.trim().toLowerCase() === match.toLowerCase() : true;
  return (
    <Modal
      title={title}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy || !ready} onClick={() => onConfirm(typed)}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </>
      }
    >
      <p>{text}</p>
      <label className="admin__field">
        <span>{match ? `Type ${match} to confirm` : reasonLabel}</span>
        <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
      </label>
    </Modal>
  );
}

const UNTIL = [
  { id: 'forever', label: 'No end' },
  { id: '1m', label: '1 month', months: 1 },
  { id: '3m', label: '3 months', months: 3 },
  { id: '1y', label: '1 year', months: 12 },
];

function GiveDialog({ account, accounts = account ? [account] : [], onClose, onGiven }) {
  const toast = useToast();
  const [until, setUntil] = useState('forever');
  const [busy, setBusy] = useState(false);
  const give = async () => {
    setBusy(true);
    const months = UNTIL.find((u) => u.id === until)?.months;
    const end = months ? new Date(new Date().setMonth(new Date().getMonth() + months)).toISOString() : null;
    let failed = 0;
    for (const a of accounts) {
      try {
        await adminSetPremium(a.user_id, true, end);
      } catch (e) {
        failed += 1;
        if (accounts.length === 1) toast.error(e.message);
      }
    }
    if (failed === accounts.length) {
      if (accounts.length > 1) toast.error("Couldn't give Premium. Try again.");
      setBusy(false);
      return;
    }
    const who = accounts.length === 1 ? accounts[0].email : `${accounts.length - failed} accounts`;
    toast.success(`${who} ${accounts.length === 1 ? 'has' : 'have'} Premium${end ? ` until ${day(end)}` : ''}.${failed ? ` ${failed} couldn't be changed.` : ''}`);
    onGiven();
  };
  return (
    <Modal
      title={accounts.length === 1 ? `Give Premium to ${accounts[0].email}` : `Give Premium to ${accounts.length} accounts`}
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
      {accounts.length > 1 && (
        <ul className="admin__list">
          {accounts.map((a) => (
            <li key={a.user_id}>{a.email}</li>
          ))}
        </ul>
      )}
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

// ── Prices ─────────────────────────────────────────────────────────────────────

function Prices() {
  const [plans, reload] = useLoad(loadPlans);
  return (
    <Panel title="Prices" icon={Crown} tone={2}>
      <p className="hint">A new price is used for new subscriptions; people already paying keep the price they signed up with. The public Pricing page follows these prices on its own.</p>
      {!plans && <p className="hint">Loading…</p>}
      <div className="admin__plans">{plans?.map((p) => <PlanEditor key={`${p.id}-${p.amount}-${p.active}`} plan={p} onSaved={reload} />)}</div>
    </Panel>
  );
}

function PlanEditor({ plan, onSaved }) {
  const toast = useToast();
  const [rupeesText, setRupeesText] = useState(String(plan.amount / 100));
  const [active, setActive] = useState(plan.active);
  const [busy, setBusy] = useState(false);
  const amount = Math.round(Number(rupeesText) * 100);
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
        <input type="number" min="1" step="1" inputMode="decimal" value={rupeesText} onChange={(e) => setRupeesText(e.target.value)} aria-label={`${plan.name} price in rupees`} />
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

// ── Coupons ────────────────────────────────────────────────────────────────────

const NEW_COUPON = { code: '', kind: 'percent', value: 20, plans: ['monthly', 'yearly'], max_uses: '', expires_at: '', active: true, isNew: true };

function Coupons() {
  const toast = useToast();
  const [data, reload] = useLoad(adminSettings);
  const [editing, setEditing] = useState(null);
  const coupons = data?.coupons || [];

  const toggle = (c) =>
    adminSaveCoupon({ ...c, active: !c.active })
      .then(reload)
      .catch((e) => toast.error(e.message));
  const remove = (c) =>
    adminDeleteCoupon(c.code)
      .then(() => {
        toast.success(`${c.code} deleted.`);
        reload();
      })
      .catch((e) => toast.error(e.message));

  return (
    <Panel
      title="Coupons"
      icon={Tag}
      tone={4}
      action={
        <Button size="sm" variant="primary" onClick={() => setEditing(NEW_COUPON)}>
          New code
        </Button>
      }
    >
      <p className="hint">People type a code in the Premium pop-up, under Have a code?. A discount lasts as long as their subscription; free months turn Premium on straight away. Each account can use a code once.</p>
      {!data && <p className="hint">Loading…</p>}
      {data && coupons.length === 0 && <p className="hint">No codes yet.</p>}
      <ul className="admin__list admin__rows">
        {coupons.map((c) => (
          <li key={c.code} className="admin__item">
            <span className="admin__who">
              <strong className="admin__code">{c.code}</strong>
              <span className="hint">
                {c.kind === 'percent' ? `${c.value}% off ${c.plans.length === 2 ? 'both plans' : `the ${c.plans[0]} plan`}` : `${c.value} month${c.value === 1 ? '' : 's'} free`}
                {' · '}used {c.used}
                {c.max_uses ? ` of ${c.max_uses}` : ''}
                {c.expires_at ? ` · until ${day(c.expires_at)}` : ''}
              </span>
            </span>
            {!c.active && <span className="admin__tag">Off</span>}
            <span className="admin__actions">
              <Button size="sm" variant="ghost" onClick={() => toggle(c)}>
                {c.active ? 'Turn off' : 'Turn on'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing({ ...c, max_uses: c.max_uses ?? '', expires_at: c.expires_at ? c.expires_at.slice(0, 10) : '' })}>
                Edit
              </Button>
              <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Delete ${c.code}`} onClick={() => remove(c)} />
            </span>
          </li>
        ))}
      </ul>
      {editing && (
        <CouponDialog
          coupon={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function CouponDialog({ coupon, onClose, onSaved }) {
  const toast = useToast();
  const [c, setC] = useState(coupon);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const code = c.code.trim().toUpperCase();
  const value = Number(c.value);
  const valid =
    /^[A-Z0-9_-]{3,30}$/.test(code) &&
    Number.isInteger(value) &&
    (c.kind === 'percent' ? value >= 1 && value <= 90 : value >= 1 && value <= 36) &&
    (c.kind === 'months' || c.plans.length > 0);
  const save = async () => {
    setBusy(true);
    try {
      await adminSaveCoupon({
        code,
        kind: c.kind,
        value,
        plans: c.kind === 'percent' ? c.plans : ['monthly', 'yearly'],
        max_uses: c.max_uses === '' ? null : Number(c.max_uses),
        expires_at: c.expires_at ? new Date(`${c.expires_at}T23:59:59`).toISOString() : null,
        active: c.active,
      });
      toast.success(`${code} saved.`);
      onSaved();
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  };
  const togglePlan = (p) => set({ plans: c.plans.includes(p) ? c.plans.filter((x) => x !== p) : [...c.plans, p] });
  return (
    <Modal
      title={coupon.isNew ? 'New code' : `Edit ${coupon.code}`}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !valid}>
            {busy ? 'Saving…' : 'Save code'}
          </Button>
        </>
      }
    >
      <label className="admin__field">
        <span>Code (letters, numbers, - or _)</span>
        <input className="input admin__code" value={c.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} placeholder="LAUNCH50" disabled={!coupon.isNew} autoFocus={coupon.isNew} />
      </label>
      <div className="admin__until" role="radiogroup" aria-label="What it gives">
        <label>
          <input type="radio" checked={c.kind === 'percent'} onChange={() => set({ kind: 'percent', value: 20 })} /> A discount
        </label>
        <label>
          <input type="radio" checked={c.kind === 'months'} onChange={() => set({ kind: 'months', value: 1 })} /> Free months
        </label>
      </div>
      <label className="admin__field">
        <span>{c.kind === 'percent' ? 'Percent off (1–90)' : 'Months of Premium (1–36)'}</span>
        <input className="input" type="number" min="1" max={c.kind === 'percent' ? 90 : 36} value={c.value} onChange={(e) => set({ value: e.target.value })} />
      </label>
      {c.kind === 'percent' && (
        <div className="admin__until">
          <label>
            <input type="checkbox" checked={c.plans.includes('monthly')} onChange={() => togglePlan('monthly')} /> Monthly
          </label>
          <label>
            <input type="checkbox" checked={c.plans.includes('yearly')} onChange={() => togglePlan('yearly')} /> Yearly
          </label>
        </div>
      )}
      <label className="admin__field">
        <span>How many people can use it (empty: no limit)</span>
        <input className="input" type="number" min="1" value={c.max_uses} onChange={(e) => set({ max_uses: e.target.value })} />
      </label>
      <label className="admin__field">
        <span>Last day it works (empty: no end)</span>
        <input className="input" type="date" value={c.expires_at} onChange={(e) => set({ expires_at: e.target.value })} />
      </label>
      <label className="admin__onsale">
        <input type="checkbox" checked={c.active} onChange={(e) => set({ active: e.target.checked })} /> On
      </label>
    </Modal>
  );
}

// ── Offers: free trial and which features need Premium ────────────────────────

function Offers() {
  const toast = useToast();
  const [data, reload] = useLoad(adminSettings);
  const [trial, setTrial] = useState(null);
  const [locked, setLocked] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setTrial(String(data.settings.trial_days));
    setLocked(data.settings.premium_features);
  }, [data]);
  if (!data || locked === null) return <p className="hint">Loading…</p>;

  const days = Number(trial);
  const valid = trial !== '' && Number.isInteger(days) && days >= 0 && days <= 365;
  const changed = days !== data.settings.trial_days || [...locked].sort().join() !== [...data.settings.premium_features].sort().join();
  const save = async () => {
    setBusy(true);
    try {
      await adminSaveSettings(days, locked);
      toast.success('Saved. Devices pick it up the next time Onedesk opens.');
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Offers" icon={Settings2} tone={5}>
      <h3 className="admin__h3">Free trial</h3>
      <p className="hint">Every account gets Premium free for this many days after it is made (0: no trial). It applies to accounts already made too, counted from the day they joined.</p>
      <label className="admin__price">
        <input type="number" min="0" max="365" value={trial} onChange={(e) => setTrial(e.target.value)} aria-label="Trial days" />
        <span className="hint">days</span>
      </label>

      <h3 className="admin__h3">What needs Premium</h3>
      <p className="hint">Untick a feature to make it free for everyone.</p>
      <div className="admin__until">
        {Object.keys(PREMIUM_FEATURES).map((k) => (
          <label key={k}>
            <input type="checkbox" checked={locked.includes(k)} onChange={() => setLocked((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))} /> {PREMIUM_FEATURES[k].title}
          </label>
        ))}
      </div>
      <div className="admin__save">
        <Button variant="primary" onClick={save} disabled={busy || !valid || !changed}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <PaymentModes />
      <ReminderDays />
      <PremiumButtons />
    </Panel>
  );
}

/** How many days ahead accounts are reminded that Premium ends, or that AutoPay will charge. */
function ReminderDays() {
  const toast = useToast();
  const { reminderDays = 7, autopayDays = 3 } = usePremium();
  const [ending, setEnding] = useState(String(reminderDays));
  const [autopay, setAutopay] = useState(String(autopayDays));
  const [busy, setBusy] = useState(false);
  useEffect(() => setEnding(String(reminderDays)), [reminderDays]);
  useEffect(() => setAutopay(String(autopayDays)), [autopayDays]);
  const e = Number(ending);
  const a = Number(autopay);
  const valid = Number.isInteger(e) && e >= 0 && e <= 60 && Number.isInteger(a) && a >= 0 && a <= 30;
  const changed = e !== reminderDays || a !== autopayDays;
  const save = async () => {
    setBusy(true);
    try {
      await adminReminderDays(e, a);
      toast.success('Saved. Accounts see it the next time Onedesk checks Premium.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h3 className="admin__h3">Reminders</h3>
      <p className="hint">
        A bar at the top of Onedesk reminds an account before its Premium ends (paid once, stopped renewing, given until a date, or a free trial),
        and before AutoPay charges a renewal. Closing it hides it for a day. 0 turns a reminder off.
      </p>
      <div className="admin__until">
        <label>
          Before Premium ends{' '}
          <input className="input admin__days" type="number" min="0" max="60" value={ending} onChange={(ev) => setEnding(ev.target.value)} /> days
        </label>
        <label>
          Before an AutoPay charge{' '}
          <input className="input admin__days" type="number" min="0" max="30" value={autopay} onChange={(ev) => setAutopay(ev.target.value)} /> days
        </label>
      </div>
      {!valid && <p className="hint">Use 0 to 60 days before Premium ends, and 0 to 30 before AutoPay.</p>}
      <div className="admin__save">
        <Button variant="primary" onClick={save} disabled={busy || !valid || !changed}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </>
  );
}

/** Which ways to pay the Premium pop-up offers. */
function PaymentModes() {
  const toast = useToast();
  const { paymentModes = ['once', 'subscription'] } = usePremium();
  const [busy, setBusy] = useState(false);
  const toggle = async (mode) => {
    const next = paymentModes.includes(mode) ? paymentModes.filter((m) => m !== mode) : [...paymentModes, mode];
    if (!next.length) return toast.error('Keep at least one way to pay.');
    setBusy(true);
    try {
      await adminPaymentModes(next);
      toast.success('Saved. The Premium pop-up shows it the next time it opens.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h3 className="admin__h3">Ways to pay</h3>
      <p className="hint">
        Pay once: one ordinary payment for a month or a year, no renewal; paying again adds the time on. Renews automatically: a Razorpay subscription
        (UPI AutoPay or a card or bank mandate), which needs recurring payments switched on in your Razorpay account. Offer both and people choose.
      </p>
      <div className="admin__until">
        <label>
          <input type="checkbox" checked={paymentModes.includes('once')} disabled={busy} onChange={() => toggle('once')} /> Pay once
        </label>
        <label>
          <input type="checkbox" checked={paymentModes.includes('subscription')} disabled={busy} onChange={() => toggle('subscription')} /> Renews automatically
        </label>
      </div>
    </>
  );
}

/** Any button in the app can need Premium: chosen by clicking it in picking mode, listed and freed here. */
function PremiumButtons() {
  const toast = useToast();
  const navigate = useNavigate();
  const { lockedButtons = [] } = usePremium();
  const free = (key) =>
    adminLockButton(key, false)
      .then(() => toast.success(`${describeButton(key)} is free again.`))
      .catch((e) => toast.error(e.message));
  const choose = () => {
    navigate('/');
    window.dispatchEvent(new Event('onedesk:pick-buttons'));
  };
  const sorted = [...lockedButtons].sort();
  return (
    <>
      <h3 className="admin__h3">Buttons that need Premium</h3>
      <p className="hint">
        Any button in Onedesk can need Premium. Choose them in the app: a bar appears at the bottom, and each button you click needs Premium (or is free again).
        Use Pause in the bar to move to another page. Free accounts see a crown on these buttons and get the Premium pop-up. Buttons to pay, close, go back or sign
        out, and the Settings and Admin pages, always stay free.
      </p>
      <div className="admin__save">
        <Button icon={MousePointerClick} onClick={choose}>
          Choose buttons in the app
        </Button>
      </div>
      {sorted.length > 0 && (
        <ul className="admin__list admin__rows">
          {sorted.map((key) => (
            <li key={key} className="admin__item admin__item--slim">
              <span className="admin__who">
                <span>{describeButton(key)}</span>
              </span>
              <span className="admin__actions">
                <Button size="sm" variant="ghost" onClick={() => free(key)}>
                  Make free
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ── Announcements ──────────────────────────────────────────────────────────────

const AUDIENCE = { all: 'Everyone', free: 'Free accounts', premium: 'Premium accounts' };

function Announcements() {
  const toast = useToast();
  const [data, reload] = useLoad(adminSettings);
  const [editing, setEditing] = useState(null);
  const list = data?.announcements || [];
  const save = (a) =>
    adminSaveAnnouncement(a)
      .then(() => {
        setEditing(null);
        reload();
      })
      .catch((e) => toast.error(e.message));
  return (
    <Panel
      title="Announcements"
      icon={Megaphone}
      tone={1}
      action={
        <Button size="sm" variant="primary" onClick={() => setEditing({ message: '', link: '', audience: 'all', active: true })}>
          New announcement
        </Button>
      }
    >
      <p className="hint">Shown at the top of Onedesk until each person closes it. Up to three at once, newest first.</p>
      {!data && <p className="hint">Loading…</p>}
      {data && list.length === 0 && <p className="hint">No announcements.</p>}
      <ul className="admin__list admin__rows">
        {list.map((a) => (
          <li key={a.id} className="admin__item">
            <span className="admin__who">
              <span>{a.message}</span>
              <span className="hint">
                {AUDIENCE[a.audience]} · {day(a.created_at)}
                {a.link ? ' · with a link' : ''}
              </span>
            </span>
            {!a.active && <span className="admin__tag">Off</span>}
            <span className="admin__actions">
              <Button size="sm" variant="ghost" onClick={() => save({ ...a, active: !a.active })}>
                {a.active ? 'Turn off' : 'Turn on'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                aria-label="Delete"
                onClick={() =>
                  adminDeleteAnnouncement(a.id)
                    .then(reload)
                    .catch((e) => toast.error(e.message))
                }
              />
            </span>
          </li>
        ))}
      </ul>
      {editing && <AnnouncementDialog value={editing} onSave={save} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

function AnnouncementDialog({ value, onSave, onClose }) {
  const [a, setA] = useState(value);
  const set = (patch) => setA((x) => ({ ...x, ...patch }));
  const valid = a.message.trim().length > 0 && a.message.length <= 400 && (!a.link || /^https?:\/\//.test(a.link.trim()));
  return (
    <Modal
      title={value.id ? 'Edit announcement' : 'New announcement'}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!valid} onClick={() => onSave(a)}>
            Save
          </Button>
        </>
      }
    >
      <label className="admin__field">
        <span>Message ({400 - a.message.length} left)</span>
        <textarea className="input admin__textarea" rows={3} maxLength={400} value={a.message} onChange={(e) => set({ message: e.target.value })} autoFocus />
      </label>
      <label className="admin__field">
        <span>Link (optional, https://…)</span>
        <input className="input" value={a.link || ''} onChange={(e) => set({ link: e.target.value })} placeholder="https://onedesk-manual.vercel.app" />
      </label>
      <div className="admin__until" role="radiogroup" aria-label="Who sees it">
        {Object.entries(AUDIENCE).map(([k, label]) => (
          <label key={k}>
            <input type="radio" checked={a.audience === k} onChange={() => set({ audience: k })} /> {label}
          </label>
        ))}
      </div>
      <label className="admin__onsale">
        <input type="checkbox" checked={a.active} onChange={(e) => set({ active: e.target.checked })} /> Show it now
      </label>
    </Modal>
  );
}

// ── Activity ───────────────────────────────────────────────────────────────────

function detailText(d) {
  if (!d) return '';
  const parts = [];
  if (d.plan) parts.push(`${d.plan}: ${d.from !== undefined ? `${rupees(d.from)} → ` : ''}${rupees(d.to)}${d.on_sale === false ? ', not on sale' : ''}`);
  if (d.code) parts.push(d.code);
  if (d.button) parts.push(describeButton(d.button));
  if (d.reminder_days !== undefined) parts.push(`${d.reminder_days} days before it ends, ${d.autopay_days} before AutoPay`);
  if (d.payment_modes) parts.push(d.payment_modes.map((m) => (m === 'once' ? 'Pay once' : 'Renews automatically')).join(' and '));
  if (d.amount) parts.push(rupees(d.amount));
  if (d.until) parts.push(`until ${day(d.until)}`);
  if (d.reason) parts.push(`“${d.reason}”`);
  if (d.trial_days !== undefined) parts.push(`trial ${d.trial_days} days; Premium: ${(d.premium_features || []).join(', ') || 'nothing'}`);
  if (d.message) parts.push(`“${d.message}”`);
  if (d.files !== undefined) parts.push(`${d.files} files`);
  return parts.join(' · ');
}

function Activity() {
  const [log] = useLoad(adminActivity);
  return (
    <Panel title="Activity" icon={History} tone={2}>
      <p className="hint">Everything changed from this page, newest first (the last 200).</p>
      {!log && <p className="hint">Loading…</p>}
      {log && log.length === 0 && <p className="hint">Nothing yet.</p>}
      {log && log.length > 0 && (
        <div className="admin__table-wrap">
          <table className="admin__table">
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
                <th>Account</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {log.map((e) => (
                <tr key={e.id}>
                  <td>{when(e.at)}</td>
                  <td>{e.action}</td>
                  <td>{e.target_email || ''}</td>
                  <td>{detailText(e.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
