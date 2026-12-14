import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { Activity, CalendarDays, CalendarSearch, ChartColumn, CheckCheck, ChevronLeft, ChevronRight, History as HistoryIcon, NotebookPen, Tags, Users } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { PageHeader } from '../components/layout/PageHeader';
import { BarList, StackedBarChart } from '../components/charts/StackedBarChart';
import { TaskRow } from '../components/tasks/TaskRow';
import { Segmented } from '../components/ui/Segmented';
import { Button, IconButton } from '../components/ui/Button';
import { DateInput } from '../components/ui/DateInput';
import { EmptyState, Panel, SectionBadge } from '../components/ui/misc';
import { ACTIVITY_LABELS, activityForDay } from '../services/activityService';
import { RANGES, completedByCategory, productivity, streak } from '../utils/stats';
import { addDaysKey, fullDate, relativeDay, toDayKey } from '../utils/date';
import { completedDay, isOpen } from '../utils/taskLogic';
import { noteExcerpt, noteTitle } from '../utils/notes';
import { meetingTitle } from '../utils/meetings';
import { plural } from '../utils/cx';

const SERIES = [
  { key: 'completed', label: 'Completed', color: 'var(--chart-done)' },
  { key: 'pending', label: 'Pending', color: 'var(--chart-open)' },
];

export default function History() {
  const { tasks, notes, meetings, settings, loading } = usePlanner();
  const { now, todayKey } = useClock();
  const navigate = useNavigate();
  const [range, setRange] = useState('day');
  const [day, setDay] = useState(() => addDaysKey(todayKey, -1));

  const buckets = useMemo(() => productivity(tasks, range, now, settings.weekStartsOn), [tasks, range, now, settings.weekStartsOn]);
  const startKey = buckets[0]?.startKey;
  const endKey = buckets.at(-1)?.endKey;

  const totals = buckets.reduce(
    (acc, b) => ({ completed: acc.completed + b.completed, pending: acc.pending + b.pending, finished: acc.finished + b.finished }),
    { completed: 0, pending: 0, finished: 0 },
  );
  const planned = totals.completed + totals.pending;
  const rate = planned ? Math.round((totals.completed / planned) * 100) : 0;
  const currentStreak = streak(tasks, todayKey);
  const categories = completedByCategory(tasks, startKey, endKey);

  // Look back at a single day
  const plannedThatDay = tasks.filter((t) => t.dueDate === day);
  const completedThatDay = tasks
    .filter((t) => completedDay(t) === day && t.dueDate !== day)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const activity = useLiveQuery(() => activityForDay(day), [day]) || [];
  const editedNoteIds = new Set(
    activity.filter((a) => a.type.startsWith('note_') || a.type.startsWith('meeting_')).map((a) => a.entityId),
  );
  // Notes written or edited that day, and meetings held, written or edited that day.
  const notesThatDay = [...notes, ...meetings]
    .filter((n) => toDayKey(new Date(n.createdAt)) === day || editedNoteIds.has(n.id) || n.meeting?.date === day)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const doneOfPlanned = plannedThatDay.filter((t) => !isOpen(t)).length;

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  return (
    <div className="page page--history">
      <PageHeader title="History" subtitle="How your days went, and everything you did on any past day." />

      <div className="history-range">
        <Segmented
          label="Period"
          value={range}
          onChange={setRange}
          options={[
            { value: 'day', label: 'Daily' },
            { value: 'week', label: 'Weekly' },
            { value: 'month', label: 'Monthly' },
          ]}
        />
        <span className="hint">{RANGES[range].label}</span>
      </div>

      <ul className="stat-strip stat-strip--wide">
        <li className="stat">
          <span className="stat__value">{totals.finished}</span>
          <span className="stat__label">Tasks completed</span>
        </li>
        <li className="stat">
          <span className="stat__value">{rate}%</span>
          <span className="stat__label">Of planned tasks done</span>
        </li>
        <li className="stat">
          <span className="stat__value">{totals.pending}</span>
          <span className="stat__label">Planned, still pending</span>
        </li>
        <li className="stat">
          <span className="stat__value">{currentStreak}</span>
          <span className="stat__label">{currentStreak === 1 ? 'Day streak' : 'Day streak'}</span>
        </li>
      </ul>

      <div className="history-grid">
        <Panel id="chart" title="Completed vs pending" icon={ChartColumn} className="history-grid__chart">
          <StackedBarChart
            data={buckets}
            series={SERIES}
            caption={`Tasks planned for each ${range === 'day' ? 'day' : range}: how many were completed and how many are still open.`}
          />
        </Panel>
        <Panel id="categories" title="Completed by category" icon={Tags} tone={2} className="history-grid__side">
          <BarList items={categories} total={totals.finished} emptyText="Complete a few tasks and the breakdown appears here." />
        </Panel>
      </div>

      <Panel
        id="lookback"
        title="Look back"
        icon={HistoryIcon}
        tone={3}
        className="lookback"
        action={
          <div className="lookback__nav">
            <IconButton icon={ChevronLeft} label="Previous day" onClick={() => setDay((d) => addDaysKey(d, -1))} />
            <DateInput
              className="input--sm"
              value={day}
              max={todayKey}
              onChange={(key) => key && setDay(key)}
              aria-label="Choose a day"
            />
            <IconButton icon={ChevronRight} label="Next day" onClick={() => setDay((d) => addDaysKey(d, 1))} disabled={day >= todayKey} />
            {day !== addDaysKey(todayKey, -1) && (
              <Button size="sm" variant="ghost" onClick={() => setDay(addDaysKey(todayKey, -1))}>
                Yesterday
              </Button>
            )}
          </div>
        }
      >
        <p className="lookback__title">
          {fullDate(day)}
          <span className="hint">
            {' '}
            {relativeDay(day, todayKey) === 'Today' || relativeDay(day, todayKey) === 'Yesterday' ? `(${relativeDay(day, todayKey)})` : ''}
          </span>
        </p>
        {plannedThatDay.length > 0 && (
          <p className="lookback__summary">
            {doneOfPlanned} of {plural(plannedThatDay.length, 'planned task')} done.
          </p>
        )}

        <div className="lookback__cols">
          <section aria-label="Planned that day">
            <h3 className="task-group__label">
              <SectionBadge small icon={CalendarDays} tone={1} />
              Planned for this day
            </h3>
            {plannedThatDay.length ? (
              <ul className="task-list">
                {plannedThatDay.map((t) => (
                  <TaskRow key={t.id} task={t} showDate={false} dense />
                ))}
              </ul>
            ) : (
              <p className="hint">No tasks were due.</p>
            )}
            {completedThatDay.length > 0 && (
              <>
                <h3 className="task-group__label">
                  <SectionBadge small icon={CheckCheck} tone={2} />
                  Also completed this day
                </h3>
                <ul className="task-list">
                  {completedThatDay.map((t) => (
                    <TaskRow key={t.id} task={t} dense />
                  ))}
                </ul>
              </>
            )}
          </section>

          <section aria-label="Notes from that day">
            <h3 className="task-group__label">
              <SectionBadge small icon={NotebookPen} tone={3} />
              Notes and meetings
            </h3>
            {notesThatDay.length ? (
              <ul className="mini-notes">
                {notesThatDay.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      className="mini-note"
                      onClick={() => navigate(n.kind === 'meeting' ? `/meetings?id=${n.id}` : `/notes?id=${n.id}`)}
                    >
                      <span className="mini-note__title">
                        {n.kind === 'meeting' ? <Users size={12} aria-hidden /> : <NotebookPen size={12} aria-hidden />}
                        {n.kind === 'meeting' ? `Meeting: ${meetingTitle(n)}` : noteTitle(n)}
                      </span>
                      {noteExcerpt(n, 90) && <span className="mini-note__excerpt">{noteExcerpt(n, 90)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No notes or meetings from this day.</p>
            )}
          </section>

          <section aria-label="Activity log">
            <h3 className="task-group__label">
              <SectionBadge small icon={Activity} tone={4} />
              Activity
            </h3>
            {activity.length ? (
              <ol className="activity">
                {activity.map((a) => (
                  <li key={a.id} className={`activity__item activity__item--${a.type}`}>
                    <time dateTime={a.at}>{format(new Date(a.at), 'h:mm a')}</time>
                    <span>
                      {ACTIVITY_LABELS[a.type] || a.type} <q>{a.title}</q>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState icon={CalendarSearch} title="No activity recorded" compact>
                Changes you make are logged here day by day.
              </EmptyState>
            )}
          </section>
        </div>
      </Panel>
    </div>
  );
}
