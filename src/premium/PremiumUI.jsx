import { useEffect, useRef, useState } from 'react';
import { AlarmClock, CalendarDays, Check, Crown, FileSpreadsheet, KeyRound, LayoutDashboard, ListChecks, MousePointerClick, NotebookPen, RefreshCw, Sparkles, Table2, Ticket, Users } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Segmented } from '../components/ui/Segmented';
import { PageHeader } from '../components/layout/PageHeader';
import { useToast } from '../context/ToastContext';
import { cx } from '../utils/cx';
import { SITE_URL } from '../utils/links';
import { describeButton } from './ButtonLocks';
import { FREE_FEATURES, PREMIUM_FEATURES, buyOnce, buyPremium, checkCoupon, discounted, formatPrice, isUnlocked, loadPlans, redeemCoupon } from './premiumService';
import { closeUpgrade, openUpgrade, usePremium, useUpgradeRequest } from './usePremium';

const ICONS = { meetings: Users, tickets: Ticket, excel: FileSpreadsheet };
const FREE_ICONS = { tasks: ListChecks, calendar: CalendarDays, notes: NotebookPen, modules: Table2, passwords: KeyRound, reminders: AlarmClock, dashboard: LayoutDashboard, sync: RefreshCw };

/**
 * Everything in Onedesk, in two lists: what needs Premium now (the admin chooses it: features and single buttons)
 * and what every account has. `asked` is the feature someone just tried to open; it comes first.
 */
export function PlanCompare({ asked }) {
  const premium = usePremium();
  const locked = Object.keys(PREMIUM_FEATURES).filter((k) => (premium.locked || []).includes(k));
  const order = asked && locked.includes(asked) ? [asked, ...locked.filter((k) => k !== asked)] : locked;
  const freeToo = Object.keys(PREMIUM_FEATURES).filter((k) => !locked.includes(k));
  const buttons = [...(premium.lockedButtons || [])].sort();
  const askedButton = asked?.startsWith('button:') ? asked.slice(7) : null;
  return (
    <div className="plans">
      <section className="plans__group plans__group--premium" aria-label="In Premium">
        <h3 className="plans__title">
          <Crown size={14} aria-hidden /> In Premium
        </h3>
        {order.length === 0 && buttons.length === 0 ? (
          <p className="hint">Nothing needs Premium right now: everything below is free.</p>
        ) : (
          <ul className="upgrade__features">
            {order.map((k) => {
              const Icon = ICONS[k];
              return (
                <li key={k} className={cx(k === asked && 'is-asked')}>
                  <Icon size={18} aria-hidden />
                  <span>
                    <strong>{PREMIUM_FEATURES[k].title}</strong> {PREMIUM_FEATURES[k].text}
                  </span>
                </li>
              );
            })}
            {buttons.length > 0 && (
              <li className={cx(askedButton && 'is-asked')}>
                <MousePointerClick size={18} aria-hidden />
                <span>
                  <strong>{buttons.length === 1 ? 'One more button' : `${buttons.length} more buttons`}</strong> marked with a crown:
                  <span className="plans__buttons">
                    {buttons.map((b) => (
                      <span key={b} className="plans__button">
                        {describeButton(b)}
                      </span>
                    ))}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
      </section>
      <section className="plans__group" aria-label="Free for everyone">
        <h3 className="plans__title">
          <Check size={14} aria-hidden /> Free for everyone
        </h3>
        <ul className="plans__free">
          {FREE_FEATURES.map((f) => {
            const Icon = FREE_ICONS[f.key];
            return (
              <li key={f.key}>
                <Icon size={15} aria-hidden />
                <span>
                  <strong>{f.title}</strong> {f.text}
                </span>
              </li>
            );
          })}
          {freeToo.map((k) => {
            const Icon = ICONS[k];
            return (
              <li key={k}>
                <Icon size={15} aria-hidden />
                <span>
                  <strong>{PREMIUM_FEATURES[k].title}</strong> {PREMIUM_FEATURES[k].text}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** A small "Premium" mark, beside menu items and buttons a free account can't use yet. */
export function PremiumBadge({ compact = false }) {
  return (
    <span className={cx('premium-badge', compact && 'premium-badge--compact')} title="Premium" aria-label="Premium">
      <Crown size={compact ? 10 : 12} aria-hidden />
      {!compact && <span>Premium</span>}
    </span>
  );
}

/** Stands in for a premium page (Meetings, Tickets) until the account has premium. */
export function PremiumGate({ feature, children }) {
  const premium = usePremium();
  if (isUnlocked(feature, premium)) return children;
  if (premium.loading) return <div className="page page--loading" aria-busy="true" />;
  const f = PREMIUM_FEATURES[feature];
  const Icon = ICONS[feature] || Sparkles;
  return (
    <div className="page">
      <PageHeader title={f.title} subtitle="Part of Onedesk Premium" />
      <section className="premium-lock">
        <span className="premium-lock__icon">
          <Icon size={30} aria-hidden />
          <Crown size={16} className="premium-lock__crown" aria-hidden />
        </span>
        <h2>{f.title} is part of Premium</h2>
        <p>{f.text}</p>
        <Button variant="primary" icon={Sparkles} onClick={() => openUpgrade(feature)}>
          Get Premium
        </Button>
        <p className="hint">Anything you already made here is kept, and comes back with Premium.</p>
      </section>
    </div>
  );
}

/** The upgrade pop-up: what Premium unlocks, the prices, and checkout. Mounted once, in the app layout. */
export function UpgradeHost() {
  const request = useUpgradeRequest();
  return request ? <UpgradeDialog feature={request.feature} onClose={closeUpgrade} /> : null;
}

function UpgradeDialog({ feature, onClose }) {
  const toast = useToast();
  const premium = usePremium();
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState('yearly');
  const [busy, setBusy] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState(null); // a percent coupon that applies
  const [codeBusy, setCodeBusy] = useState(false);
  const modes = premium.paymentModes || ['once', 'subscription'];
  // Someone with time paid once can only add more time; otherwise the admin's choice, pay once first.
  const extending = premium.status === 'paid' && premium.premium;
  const [mode, setMode] = useState(() => (extending || modes.includes('once') ? 'once' : 'subscription'));
  const wasPremium = useRef(premium.premium);

  useEffect(() => {
    loadPlans()
      .then((list) => {
        const offered = list.filter((p) => p.active);
        setPlans(offered);
        if (!offered.some((p) => p.id === 'yearly') && offered[0]) setChosen(offered[0].id);
      })
      .catch((e) => setError(`The prices couldn't load: ${e.message}`));
  }, []);

  // Close once Premium turns on (not when it was already on, as when adding more time).
  useEffect(() => {
    if (premium.premium && !wasPremium.current) onClose();
  }, [premium.premium, onClose]);

  const monthly = plans?.find((p) => p.id === 'monthly');
  const yearly = plans?.find((p) => p.id === 'yearly');
  const saving = monthly && yearly ? Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100) : 0;
  const priceOf = (p) => (coupon && coupon.plans.includes(p.id) ? discounted(p.amount, coupon.value) : p.amount);

  const buy = async () => {
    setBusy(true);
    setError('');
    try {
      const code = coupon && coupon.plans.includes(chosen) ? coupon.code : null;
      if (mode === 'once') {
        if (await buyOnce(chosen, code)) {
          toast.success(extending ? 'Thank you: more Premium time added.' : 'Welcome to Premium. Everything is unlocked.');
          onClose();
        }
      } else if (await buyPremium(chosen, code)) toast.success('Welcome to Premium. Everything is unlocked.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const apply = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setCodeBusy(true);
    setError('');
    try {
      const c = await checkCoupon(code);
      if (c.kind === 'months') {
        const { until } = await redeemCoupon(code);
        toast.success(`Code applied: Premium until ${new Date(until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.`);
      } else {
        setCoupon(c);
        if (!c.plans.includes(chosen) && c.plans[0]) setChosen(c.plans[0]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCodeBusy(false);
    }
  };

  return (
    <Modal title="Onedesk Premium" size="md" hideHeader onRequestClose={onClose} className="upgrade">
      <div className="upgrade__head">
        <span className="upgrade__crown">
          <Crown size={22} aria-hidden />
        </span>
        <h2>Onedesk Premium</h2>
        <p>
          {feature && PREMIUM_FEATURES[feature]
            ? `${PREMIUM_FEATURES[feature].title} needs Premium.`
            : feature?.startsWith('button:')
              ? `${feature.slice(7)} needs Premium.`
              : extending
                ? `You have Premium until ${new Date(premium.currentEnd).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. Add more time.`
                : 'Unlock everything Onedesk can do.'}
        </p>
      </div>
      <PlanCompare asked={feature} />

      {!plans && !error && <p className="hint">Loading the prices…</p>}
      {plans && plans.length === 0 && <p className="hint">Premium isn't on sale right now.</p>}
      {plans && plans.length > 0 && modes.length > 1 && !extending && (
        <div className="upgrade__mode">
          <Segmented
            value={mode}
            onChange={setMode}
            label="How to pay"
            options={[
              { value: 'once', label: 'Pay once' },
              { value: 'subscription', label: 'Renews automatically' },
            ]}
          />
        </div>
      )}
      {plans && plans.length > 0 && (
        <div className="upgrade__plans" role="radiogroup" aria-label="Plan">
          {plans.map((p) => {
            const price = priceOf(p);
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={chosen === p.id}
                className={cx('upgrade__plan', chosen === p.id && 'is-chosen')}
                onClick={() => setChosen(p.id)}
              >
                <span className="upgrade__plan-name">
                  {p.name}
                  {price !== p.amount ? <em>{coupon.value}% off</em> : p.id === 'yearly' && saving > 0 && <em>Save {saving}%</em>}
                </span>
                <span className="upgrade__price">
                  {price !== p.amount && <s className="upgrade__was">{formatPrice(p.amount, p.currency)}</s>}
                  {formatPrice(price, p.currency)}
                  <small>/{p.id === 'yearly' ? 'year' : 'month'}</small>
                </span>
                {p.id === 'yearly' && <span className="hint">about {formatPrice(Math.round(price / 1200) * 100, p.currency)} a month</span>}
                <Check size={16} className="upgrade__tick" aria-hidden />
              </button>
            );
          })}
        </div>
      )}
      {plans?.length > 0 &&
        (codeOpen ? (
          <form className="upgrade__code" onSubmit={apply}>
            <input
              className="input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Code"
              aria-label="Code"
              autoFocus
              autoCapitalize="characters"
              spellCheck={false}
            />
            <Button type="submit" size="sm" disabled={codeBusy || !code.trim()}>
              {codeBusy ? 'Checking…' : 'Apply'}
            </Button>
            {coupon && <span className="upgrade__applied">{coupon.code}: {coupon.value}% off for as long as you stay subscribed</span>}
          </form>
        ) : (
          <button type="button" className="upgrade__code-link" onClick={() => setCodeOpen(true)}>
            Have a code?
          </button>
        ))}
      {error && (
        <p className="upgrade__error" role="alert">
          {error}
        </p>
      )}
      <div className="upgrade__actions">
        <Button variant="ghost" onClick={onClose}>
          Not now
        </Button>
        <Button variant="primary" icon={Sparkles} onClick={buy} disabled={busy || !plans?.length}>
          {busy ? 'Opening checkout…' : 'Continue to payment'}
        </Button>
      </div>
      <p className="hint upgrade__note">
        Paid securely with Razorpay: UPI, cards or net banking.{' '}
        {mode === 'once'
          ? `One payment for a ${chosen === 'yearly' ? 'year' : 'month'} of Premium; it doesn't renew. Pay again any time to add more time.`
          : `Renews each ${chosen === 'yearly' ? 'year' : 'month'}; stop it any time in Settings.`}{' '}
        By continuing you agree to the{' '}
        <a href={`${SITE_URL}/terms`} target="_blank" rel="noopener noreferrer">
          Terms
        </a>{' '}
        and{' '}
        <a href={`${SITE_URL}/refunds`} target="_blank" rel="noopener noreferrer">
          Refunds and Cancellation
        </a>
        .
      </p>
    </Modal>
  );
}
