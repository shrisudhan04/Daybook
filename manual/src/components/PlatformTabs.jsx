import { Monitor, Smartphone } from 'lucide-react';
import { useId } from 'react';

const LABELS = { desktop: { label: 'Computer', icon: Monitor }, phone: { label: 'Phone', icon: Smartphone } };

/** A Computer / Phone switch. The choice is shared by every page (kept in this browser). */
export function PlatformTabs({ value, onChange, options = ['desktop', 'phone'] }) {
  const id = useId();
  if (options.length < 2) return null;
  const move = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = options.indexOf(value);
    const next = options[(i + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
    onChange(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label="Instructions for" onKeyDown={move}>
      {options.map((o) => {
        const { label, icon: I } = LABELS[o];
        return (
          <button key={o} id={`${id}-${o}`} type="button" role="tab" aria-selected={value === o} tabIndex={value === o ? 0 : -1} onClick={() => onChange(o)}>
            <I size={15} aria-hidden="true" /> {label}
          </button>
        );
      })}
    </div>
  );
}
