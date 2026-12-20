import { useState } from 'react';
import { Crown, ShieldCheck, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Panel } from '../components/ui/misc';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import { PREMIUM_FEATURES, cancelPremium } from './premiumService';
import { openUpgrade, usePremium } from './usePremium';
import { PlanCompare } from './PremiumUI';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/** Settings › Premium: what this account has, and Get Premium or Stop renewing. The admin gets the Admin page link. */
export function PremiumPanel() {
  const p = usePremium();
  const toast = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  let line;
  if (p.admin) line = 'You are the admin: Premium is always on for this account.';
  else if (p.status === 'trial' && p.premium) line = `Free trial of Premium until ${day(p.currentEnd)}.`;
  else if (p.status === 'granted' && p.plan === 'coupon' && p.premium) line = `Premium from a code, until ${day(p.currentEnd)}.`;
  else if (p.status === 'granted' && p.premium) line = p.currentEnd ? `Premium, given by the admin, until ${day(p.currentEnd)}.` : 'Premium, given by the admin.';
  else if (p.status === 'active' && p.premium) line = `Premium (${p.plan === 'yearly' ? 'yearly' : 'monthly'}).${p.currentEnd ? ` Renews on ${day(p.currentEnd)}.` : ''}`;
  else if (p.status === 'paid' && p.premium) line = `Premium until ${day(p.currentEnd)}, paid once. It doesn't renew: add more time whenever you like.`;
  else if (p.status === 'cancelling' && p.premium) line = `Premium until ${day(p.currentEnd)}. It won't renew.`;
  else if (p.status === 'pending') line = 'Payment not finished. Start again whenever you like.';
  else {
    const names = Object.keys(PREMIUM_FEATURES).filter((k) => (p.locked || []).includes(k)).map((k) => (k === 'excel' ? 'the Excel features' : PREMIUM_FEATURES[k].title));
    line = names.length ? `Free plan. ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')} need${names.length === 1 && names[0] !== 'the Excel features' ? 's' : ''} Premium.` : 'Free plan. Everything in Onedesk is free right now.';
  }

  const stop = async () => {
    setBusy(true);
    try {
      await cancelPremium();
      toast.success('Renewal stopped. Premium stays until the end of the paid period.');
      setAsking(false);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel id="premium" title="Premium" icon={Crown} tone={2}>
      <div className="settings-row settings-row--split">
        <div>
          <p className="settings-row__title">{p.premium ? <ShieldCheck size={14} aria-hidden /> : null} {p.premium ? 'Premium is on' : 'Free plan'}</p>
          <p className="hint">{line}</p>
        </div>
        <div className="settings-row__actions">
          {!p.premium && (
            <Button size="sm" variant="primary" icon={Sparkles} onClick={() => openUpgrade()}>
              Get Premium
            </Button>
          )}
          {p.status === 'paid' && p.premium && !p.admin && (
            <Button size="sm" icon={Sparkles} onClick={() => openUpgrade()}>
              Add more time
            </Button>
          )}
          {p.status === 'active' && p.premium && !p.admin && (
            <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
              Stop renewing
            </Button>
          )}
          {p.admin && (
            <Button size="sm" onClick={() => navigate('/admin')}>
              Open Admin
            </Button>
          )}
        </div>
      </div>
      <details className="plans__more">
        <summary>What Free and Premium include</summary>
        <PlanCompare />
      </details>
      {asking && (
        <ConfirmDialog
          title="Stop renewing Premium?"
          message={`Premium stays on until ${day(p.currentEnd) || 'the end of the paid period'}, then this account goes back to the free plan. Nothing you made is deleted.`}
          confirmLabel={busy ? 'Stopping…' : 'Stop renewing'}
          busy={busy}
          onConfirm={stop}
          onCancel={() => setAsking(false)}
        />
      )}
    </Panel>
  );
}
