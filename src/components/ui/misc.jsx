import { Component } from 'react';
import { cx } from '../../utils/cx';

export function EmptyState({ icon: Icon, title, children, action, compact = false }) {
  return (
    <div className={cx('empty', compact && 'empty--compact')}>
      {Icon && (
        <span className="empty__icon" aria-hidden>
          <Icon size={compact ? 18 : 22} />
        </span>
      )}
      <p className="empty__title">{title}</p>
      {children && <p className="empty__text">{children}</p>}
      {action}
    </div>
  );
}

const slotColor = (slot) => (slot >= 1 && slot <= 8 ? `var(--cat-${slot})` : 'var(--text-3)');

export function CategoryTag({ name, categories, size = 'sm' }) {
  if (!name) return null;
  const slot = categories?.find((c) => c.name === name)?.slot ?? 0;
  return (
    <span className={cx('cat-tag', `cat-tag--${size}`)}>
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

export function Panel({ title, action, children, className, id }) {
  return (
    <section className={cx('panel', className)} aria-labelledby={title ? `${id}-title` : undefined}>
      {title && (
        <header className="panel__header">
          <h2 className="panel__title" id={`${id}-title`}>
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
    console.error('Daybook crashed:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h1>Something broke on this screen.</h1>
        <p>Your tasks and notes are safe: they are stored in this browser&apos;s database. Reload to continue.</p>
        <pre>{String(this.state.error?.message || this.state.error)}</pre>
        <button type="button" className="btn btn--primary btn--md" onClick={() => window.location.reload()}>
          <span>Reload Daybook</span>
        </button>
      </div>
    );
  }
}
