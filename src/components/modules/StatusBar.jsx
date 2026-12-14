import { cx } from '../../utils/cx';

/** How the rows are spread over the statuses, in their colours. */
export function StatusBar({ counts, total }) {
  const text = counts.filter((c) => c.count).map((c) => `${c.option.label} ${c.count}`).join(', ') || 'nothing marked yet';
  return (
    <span className="status-bar" role="img" aria-label={`${total} in total: ${text}`}>
      {/* Also the empty ones, so a status grows from nothing. */}
      {counts.map(({ option, count }) => (
        <span key={option.id} className={cx(`status--${option.color}`, !count && 'is-none')} style={{ width: `${(count / total) * 100}%` }} />
      ))}
    </span>
  );
}
