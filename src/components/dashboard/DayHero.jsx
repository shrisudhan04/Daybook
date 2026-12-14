import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { AlarmClock } from 'lucide-react';
import { greetingFor } from '../../utils/date';
import { isOpen, isOverdue } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { Confetti } from '../ui/Confetti';

function summaryLine(s) {
  if (!s.total) return 'Nothing planned for today yet. Add the first task below.';
  if (!s.pending) return "Everything on today's list is done.";
  const overdue = s.overdue ? `, ${s.overdue} past due` : '';
  return `${s.pending} still to do${overdue}.`;
}

function ProgressSegments({ plan, summary, now, celebrated }) {
  const ordered = [...plan].sort((a, b) => Number(isOpen(a)) - Number(isOpen(b)));
  const segmented = ordered.length > 0 && ordered.length <= 24;
  return (
    <div className={cx('progress', summary.total > 0 && !summary.pending && 'is-complete')}>
      {celebrated > 0 && <Confetti key={celebrated} small />}
      <div
        className={cx('progress__bar', !segmented && 'progress__bar--solid')}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={summary.percent}
        aria-label="Today's completion"
      >
        {segmented ? (
          ordered.map((t) => (
            <span
              key={t.id}
              className={cx('progress__seg', !isOpen(t) && 'is-done', isOverdue(t, now) && 'is-overdue')}
              title={t.title}
            />
          ))
        ) : (
          <span className="progress__fill" style={{ width: `${summary.percent}%` }} />
        )}
      </div>
      <p className="progress__label">
        <strong>{summary.percent}%</strong> done
        <span className="progress__count">
          {summary.completed} of {summary.total} {summary.total === 1 ? 'task' : 'tasks'}
        </span>
      </p>
    </div>
  );
}

export function DayHero({ now, name, plan, summary, celebrated = 0 }) {
  const navigate = useNavigate();
  const stats = [
    { key: 'total', label: 'Planned today', value: summary.total, to: '/tasks?view=today' },
    { key: 'completed', label: 'Completed', value: summary.completed, to: '/tasks?view=today&status=done' },
    { key: 'pending', label: 'Pending', value: summary.pending, to: '/tasks?view=today&status=open' },
    { key: 'overdue', label: 'Overdue', value: summary.overdue, to: '/tasks?view=all&status=overdue' },
  ];

  return (
    <section className="hero" aria-label="Today">
      <div className="hero__date">
        <span className="hero__day-num">{format(now, 'd')}</span>
        <span className="hero__date-text">
          <span className="hero__weekday">{format(now, 'EEEE')}</span>
          <span className="hero__month">{format(now, 'MMMM yyyy')}</span>
        </span>
      </div>
      <div className="hero__body">
        <h1 className="hero__greeting">
          {greetingFor(now)}
          {name ? `, ${name}` : ''}.
        </h1>
        <p className="hero__summary">{summaryLine(summary)}</p>
        <ProgressSegments plan={plan} summary={summary} now={now} celebrated={celebrated} />
        <ul className="stat-strip">
          {stats.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                className={cx('stat', s.key === 'overdue' && s.value > 0 && 'stat--alert')}
                onClick={() => navigate(s.to)}
              >
                <span className="stat__value">
                  {s.key === 'overdue' && s.value > 0 && <AlarmClock size={16} aria-hidden />}
                  {s.value}
                </span>
                <span className="stat__label">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
