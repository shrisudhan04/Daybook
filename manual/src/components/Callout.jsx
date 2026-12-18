import { AlertTriangle, Info, Lightbulb } from 'lucide-react';
import { Rich } from '../lib/Rich';

const KINDS = {
  note: { icon: Info, title: 'Note' },
  warning: { icon: AlertTriangle, title: 'Important' },
  tip: { icon: Lightbulb, title: 'Tip' },
};

export function Callout({ kind = 'note', title, children, text }) {
  const { icon: I, title: fallback } = KINDS[kind];
  return (
    <div className={`callout callout--${kind}`} role={kind === 'warning' ? 'alert' : 'note'}>
      <I size={18} aria-hidden="true" />
      <div>
        <strong>{title || fallback}</strong>
        {text ? <p><Rich text={text} /></p> : children}
      </div>
    </div>
  );
}
