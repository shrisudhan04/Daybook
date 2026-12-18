import { useEffect, useState } from 'react';
import { Check, Crown, FileSpreadsheet, Sparkles, Ticket, Users } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/layout/PageHeader';
import { useToast } from '../context/ToastContext';
import { cx } from '../utils/cx';
import { SITE_URL } from '../utils/links';
import { PREMIUM_FEATURES, buyPremium, formatPrice, loadPlans } from './premiumService';
import { closeUpgrade, openUpgrade, usePremium, useUpgradeRequest } from './usePremium';

const ICONS = { meetings: Users, tickets: Ticket, excel: FileSpreadsheet };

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
  if (premium.premium) return children;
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

  useEffect(() => {
    loadPlans()
      .then((list) => {
        const offered = list.filter((p) => p.active);
        setPlans(offered);
        if (!offered.some((p) => p.id === 'yearly') && offered[0]) setChosen(offered[0].id);
      })
      .catch((e) => setError(`The prices couldn't load: ${e.message}`));
  }, []);

  useEffect(() => {
    if (premium.premium) onClose();
  }, [premium.premium, onClose]);

  const monthly = plans?.find((p) => p.id === 'monthly');
  const yearly = plans?.find((p) => p.id === 'yearly');
  const saving = monthly && yearly ? Math.round((1 - yearly.amount / (monthly.amount * 12)) * 100) : 0;

  const buy = async () => {
    setBusy(true);
    setError('');
    try {
      if (await buyPremium(chosen)) toast.success('Welcome to Premium. Everything is unlocked.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const order = feature ? [feature, ...Object.keys(PREMIUM_FEATURES).filter((k) => k !== feature)] : Object.keys(PREMIUM_FEATURES);
  return (
    <Modal title="Onedesk Premium" size="md" hideHeader onRequestClose={onClose} className="upgrade">
      <div className="upgrade__head">
        <span className="upgrade__crown">
          <Crown size={22} aria-hidden />
        </span>
        <h2>Onedesk Premium</h2>
        <p>{feature ? `${PREMIUM_FEATURES[feature].title} needs Premium.` : 'Unlock everything Onedesk can do.'}</p>
      </div>
      <ul className="upgrade__features">
        {order.map((k) => {
          const Icon = ICONS[k];
          return (
            <li key={k} className={cx(k === feature && 'is-asked')}>
              <Icon size={18} aria-hidden />
              <span>
                <strong>{PREMIUM_FEATURES[k].title}</strong> {PREMIUM_FEATURES[k].text}
              </span>
            </li>
          );
        })}
      </ul>

      {!plans && !error && <p className="hint">Loading the prices…</p>}
      {plans && plans.length === 0 && <p className="hint">Premium isn't on sale right now.</p>}
      {plans && plans.length > 0 && (
        <div className="upgrade__plans" role="radiogroup" aria-label="Plan">
          {plans.map((p) => (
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
                {p.id === 'yearly' && saving > 0 && <em>Save {saving}%</em>}
              </span>
              <span className="upgrade__price">
                {formatPrice(p.amount, p.currency)}
                <small>/{p.id === 'yearly' ? 'year' : 'month'}</small>
              </span>
              {p.id === 'yearly' && <span className="hint">about {formatPrice(Math.round(p.amount / 1200) * 100, p.currency)} a month</span>}
              <Check size={16} className="upgrade__tick" aria-hidden />
            </button>
          ))}
        </div>
      )}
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
      <p className="hint upgrade__note">Paid securely with Razorpay: UPI, cards or net banking. Renews each {chosen === 'yearly' ? 'year' : 'month'}; stop it any time in Settings. By continuing you agree to the{' '}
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
