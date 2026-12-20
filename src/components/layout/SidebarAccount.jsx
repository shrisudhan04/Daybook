import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsUpDown, Crown, LogOut, Settings, ShieldCheck, Smartphone } from 'lucide-react';
import { Popup } from '../ui/Popup';
import { MenuIcon } from '../ui/MenuIcon';
import { useToast } from '../../context/ToastContext';
import { cx } from '../../utils/cx';
import { openUpgrade } from '../../premium/usePremium';
import { downloadPhoneApp, offersPhoneApp } from '../../platform/phoneApp';

/** "Sudhan" from sudhan.b@example.com: the email's name part, letters only, first word. */
export function nameOf(email = '') {
  const word = email.split('@')[0].split(/[._\-+\d]+/).find(Boolean) || email.split('@')[0] || 'You';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Opens Settings at one of its panels, unfolded (Settings loads on first use, so wait for it a moment). */
function openSettingsAt(navigate, id) {
  navigate('/settings');
  let tries = 0;
  const look = () => {
    const el = document.getElementById(id);
    if (el) {
      // Settings' panels fold: open this one first.
      if (el.classList.contains('panel--fold') && !el.classList.contains('is-open')) el.querySelector('.panel__fold')?.click();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    else if (tries++ < 20) setTimeout(look, 100);
  };
  setTimeout(look, 50);
}

const planOf = (p) => (p.admin ? 'Admin' : p.premium ? (p.status === 'trial' ? 'Trial' : 'Premium') : 'Free');

/**
 * The bottom of the menu: who is signed in and their plan, opening a small account menu (Premium, Settings, Sign out),
 * and beside it a phone icon that downloads the Android app (not shown on the phone itself).
 */
export function SidebarAccount({ email, displayName, premium, closed, onSignOut }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  // The name set in Settings (as on the dashboard), else one made from the email.
  const name = displayName?.trim() || nameOf(email);
  const plan = planOf(premium);

  const getApp = async () => {
    setBusy(true);
    try {
      toast.success(await downloadPhoneApp());
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const items = [
    !premium.premium && { icon: Crown, label: 'Get Premium', onClick: () => openUpgrade() },
    premium.premium && !premium.admin && { icon: Crown, label: 'Premium', onClick: () => openSettingsAt(navigate, 'premium') },
    premium.admin && { icon: ShieldCheck, label: 'Admin', onClick: () => navigate('/admin') },
    { icon: Settings, label: 'Settings', onClick: () => navigate('/settings') },
    { icon: LogOut, label: 'Sign out', danger: true, onClick: onSignOut },
  ].filter(Boolean);

  return (
    <div className="sidebar-account">
      <button
        ref={ref}
        type="button"
        className={cx('sidebar-account__me', closed && 'tip tip--right')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={closed ? `${name} · ${plan}` : `Account: ${email}, ${plan}`}
        title={closed ? undefined : email}
        onClick={() => setOpen(!open)}
      >
        <span className={cx('sidebar-account__avatar', premium.premium && 'is-premium')} aria-hidden>
          {name.charAt(0)}
        </span>
        <span className="sidebar-account__text">
          <strong>{name}</strong>
          <span aria-hidden>·</span>
          <span className={cx('sidebar-account__plan', premium.premium && 'is-premium')}>{plan}</span>
        </span>
        <ChevronsUpDown size={14} className="sidebar-account__chevron" aria-hidden />
      </button>
      {offersPhoneApp && (
        <button
          type="button"
          className="sidebar-account__phone tip tip--right"
          aria-label={busy ? 'Downloading the phone app…' : 'Download the phone app'}
          onClick={getApp}
          disabled={busy}
        >
          <Smartphone size={16} aria-hidden />
        </button>
      )}
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list sidebar-account__menu" role="menu">
          <p className="sidebar-account__who">
            <strong>{email}</strong>
            <span>{plan === 'Free' ? 'Free plan' : plan === 'Admin' ? 'Admin, Premium always on' : `${plan} plan`}</span>
          </p>
          <hr className="actions-menu__line" />
          {items.map((x) => (
            <button
              key={x.label}
              type="button"
              role="menuitem"
              className={cx('option row-menu__item', x.danger && 'is-danger')}
              onClick={() => {
                setOpen(false);
                x.onClick();
              }}
            >
              <MenuIcon icon={x.icon} label={x.label} danger={x.danger} />
              <span className="option__label">{x.label}</span>
            </button>
          ))}
        </Popup>
      )}
    </div>
  );
}
