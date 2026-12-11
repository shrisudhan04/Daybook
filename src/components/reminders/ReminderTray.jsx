import { useState } from 'react';
import { BellRing, ChevronDown, ChevronUp } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { formatMoment } from '../../utils/date';
import { nextReminderAt } from '../../utils/taskLogic';
import { ReminderButtons } from './ReminderActions';

/** Reminders that have gone off stay here until they are snoozed, dismissed or completed. */
export function ReminderTray({ reminders }) {
  const { openTaskEditor } = usePlanner();
  const { todayKey } = useClock();
  const [collapsed, setCollapsed] = useState(false);
  if (!reminders.length) return null;

  const visible = collapsed ? [] : reminders.slice(0, 3);
  return (
    <aside className="reminder-tray" aria-label="Reminders" aria-live="polite">
      <header className="reminder-tray__header">
        <BellRing size={16} aria-hidden />
        <span>{reminders.length === 1 ? '1 reminder' : `${reminders.length} reminders`}</span>
        <button type="button" className="icon-btn" aria-label={collapsed ? 'Show reminders' : 'Hide reminders'} onClick={() => setCollapsed((v) => !v)}>
          {collapsed ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
      </header>
      {visible.map((task) => (
        <div key={task.id} className="reminder-card">
          <button type="button" className="reminder-card__title" onClick={() => openTaskEditor(task)}>
            {task.title}
          </button>
          <p className="reminder-card__when">Reminder for {formatMoment(nextReminderAt(task), todayKey)}</p>
          <ReminderButtons task={task} />
        </div>
      ))}
      {!collapsed && reminders.length > 3 && <p className="reminder-tray__more">{reminders.length - 3} more on the dashboard</p>}
    </aside>
  );
}
