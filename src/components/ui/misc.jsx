import { Component, createContext, useContext } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '../../utils/cx';

export function EmptyState({ icon: Icon, picture, title, children, action, compact = false }) {
  return (
    <div className={cx('empty', compact && 'empty--compact')}>
      {Icon && (
        <span className="empty__icon" aria-hidden>
          <Icon size={compact ? 18 : 22} />
        </span>
      )}
      {picture}
      <p className="empty__title">{title}</p>
      {children && <p className="empty__text">{children}</p>}
      {action}
    </div>
  );
}

export const slotColor = (slot) => (slot >= 1 && slot <= 8 ? `var(--cat-${slot})` : 'var(--text-3)');

export function CategoryTag({ name, categories, size = 'sm' }) {
  if (!name) return null;
  const slot = categories?.find((c) => c.name === name)?.slot ?? 0;
  return (
    <span className={cx('cat-tag', `cat-tag--${size}`)} style={{ '--cat': slotColor(slot) }}>
      <span className="cat-dot" style={{ background: slotColor(slot) }} aria-hidden />
      {name}
    </span>
  );
}

export function CategoryDot({ slot }) {
  return <span className="cat-dot" style={{ background: slotColor(slot) }} aria-hidden />;
}

export function Chip({ tone, icon: Icon, children, title }) {
  return (
    <span className={cx('chip', tone && `chip--${tone}`)} title={title}>
      {Icon && <Icon size={12} aria-hidden />}
      {children}
    </span>
  );
}

/** The icon of a section. `tone` (1 to 4) picks its blue, so neighbouring sections differ. */
export function SectionBadge({ icon: Icon, tone = 1, small = false }) {
  return (
    <span className={cx('section-badge', `section-badge--${tone}`, small && 'section-badge--sm')} aria-hidden>
      <Icon size={small ? 13 : 17} />
    </span>
  );
}

/**
 * Inside a <PanelFolds> (the Settings page) each titled panel is a fold of an accordion: its header opens and
 * closes it. Elsewhere a panel is always open.
 */
export const PanelFoldContext = createContext(null);

export function Panel({ title, icon, tone, action, children, className, id }) {
  const fold = useContext(PanelFoldContext);
  if (fold && title && id) {
    const open = fold.isOpen(id);
    return (
      <section id={id} className={cx('panel panel--fold', open && 'is-open', className)} aria-labelledby={`${id}-title`}>
        <header className="panel__header">
          <h2 className="panel__title" id={`${id}-title`}>
            <button type="button" className="panel__fold" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => fold.toggle(id)}>
              {icon && <SectionBadge icon={icon} tone={tone} />}
              <span className="panel__fold-label">{title}</span>
              <ChevronDown size={18} className="panel__chevron" aria-hidden />
            </button>
          </h2>
          {open && action}
        </header>
        <div className="panel__body" id={`${id}-body`} hidden={!open}>
          {children}
        </div>
      </section>
    );
  }
  return (
    <section className={cx('panel', className)} aria-labelledby={title ? `${id}-title` : undefined}>
      {title && (
        <header className="panel__header">
          <h2 className="panel__title" id={`${id}-title`}>
            {icon && <SectionBadge icon={icon} tone={tone} />}
            {title}
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Onedesk crashed:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h1>Something broke on this screen.</h1>
        <p>Your tasks and notes are safe: they are stored in this browser&apos;s database. Reload to continue.</p>
        <pre>{String(this.state.error?.message || this.state.error)}</pre>
        <button type="button" className="btn btn--primary btn--md" onClick={() => window.location.reload()}>
          <span>Reload Onedesk</span>
        </button>
      </div>
    );
  }
}
