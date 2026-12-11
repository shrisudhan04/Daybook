import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, CheckCheck, CornerDownRight, Filter, Inbox, Plus, Search, X } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { QuickAddTask } from '../components/tasks/QuickAddTask';
import { TaskGroups } from '../components/tasks/TaskRow';
import { Segmented } from '../components/ui/Segmented';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { moveTasksToDay } from '../services/taskService';
import {
  DEFAULT_FILTERS, PRIORITIES, TASK_VIEWS, activeFilterCount, groupTasks, inView, matchesFilters,
} from '../utils/taskLogic';
import { plural, cx } from '../utils/cx';
import { addDaysKey } from '../utils/date';

const VIEW_HELP = {
  today: 'Everything due today, plus unfinished tasks carried over from earlier days.',
  upcoming: 'Open tasks with a due date after today.',
  pending: 'Unfinished tasks from earlier days move here automatically when the date changes. Nothing is dropped.',
  someday: 'Open tasks without a due date.',
  completed: 'Your completion history, newest first.',
  all: 'Every task, whatever its status.',
};

const EMPTY = {
  today: { icon: CheckCheck, title: 'Nothing left for today', text: 'Add a task above to plan your day.' },
  upcoming: { icon: CalendarClock, title: 'Nothing scheduled ahead', text: 'Tasks due after today show here.' },
  pending: { icon: CheckCheck, title: 'No unfinished tasks from earlier days', text: 'You are fully caught up.' },
  someday: { icon: Inbox, title: 'No undated tasks', text: 'Tasks without a due date wait here until you schedule them.' },
  completed: { icon: Inbox, title: 'Nothing completed yet', text: 'Completed tasks are kept here as your history.' },
  all: { icon: Inbox, title: 'No tasks yet', text: 'Add your first task above.' },
};

export default function Tasks() {
  const { tasks, settings, loading, openTaskEditor } = usePlanner();
  const { now, todayKey } = useClock();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const view = TASK_VIEWS.some((v) => v.value === params.get('view')) ? params.get('view') : 'today';

  const [filters, setFilters] = useState(() => ({
    ...DEFAULT_FILTERS,
    status: ['open', 'done', 'overdue'].includes(params.get('status')) ? params.get('status') : 'all',
  }));
  const [sortBy, setSortBy] = useState('due');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const setFilter = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const filterCount = activeFilterCount(filters);

  const counts = useMemo(() => {
    const c = {};
    for (const v of TASK_VIEWS) c[v.value] = tasks.filter((t) => inView(t, v.value, todayKey)).length;
    return c;
  }, [tasks, todayKey]);

  const list = useMemo(
    () => tasks.filter((t) => inView(t, view, todayKey) && matchesFilters(t, filters, todayKey, now)),
    [tasks, view, filters, todayKey, now],
  );
  const groups = useMemo(() => groupTasks(list, view, todayKey, sortBy), [list, view, todayKey, sortBy]);

  const changeView = (value) => {
    const next = new URLSearchParams(params);
    next.set('view', value);
    next.delete('status');
    setParams(next, { replace: true });
  };

  const moveAllToToday = async () => {
    const ids = list.map((t) => t.id);
    try {
      await moveTasksToDay(ids, todayKey);
      toast.success(`${plural(ids.length, 'task')} moved to today.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const empty = EMPTY[view];
  const filtered = filterCount > 0;

  return (
    <div className="page">
      <PageHeader
        title="My Tasks"
        subtitle={VIEW_HELP[view]}
        actions={
          <Button variant="primary" icon={Plus} onClick={() => openTaskEditor(null, view === 'someday' ? { dueDate: null } : {})}>
            New task
          </Button>
        }
      />

      <div className="view-tabs">
        <Segmented
          label="Task views"
          value={view}
          onChange={changeView}
          options={TASK_VIEWS.map((v) => ({ ...v, count: counts[v.value] || null }))}
          className="segmented--scroll"
        />
      </div>

      {view !== 'completed' && <QuickAddTask defaultDate={view === 'someday' ? null : view === 'upcoming' ? addDaysKey(todayKey, 1) : undefined} />}

      <div className={cx('filter-bar', filtersOpen && 'is-open')}>
        <div className="filter-bar__search">
          <Search size={16} aria-hidden />
          <input
            className="input input--bare"
            type="search"
            value={filters.search}
            onChange={(e) => setFilter({ search: e.target.value })}
            placeholder="Search tasks and subtasks"
            aria-label="Search tasks"
          />
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--md filter-bar__toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((v) => !v)}
        >
          <Filter size={16} aria-hidden />
          <span>Filters{filterCount ? ` (${filterCount})` : ''}</span>
        </button>
        <div className="filter-bar__controls">
          <label className="select-label">
            <span>Status</span>
            <select className="input input--sm" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })}>
              <option value="all">Any status</option>
              <option value="open">Open</option>
              <option value="done">Completed</option>
              <option value="overdue">Overdue</option>
            </select>
          </label>
          <label className="select-label">
            <span>Priority</span>
            <select className="input input--sm" value={filters.priority} onChange={(e) => setFilter({ priority: e.target.value })}>
              <option value="all">Any priority</option>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-label">
            <span>Category</span>
            <select className="input input--sm" value={filters.category} onChange={(e) => setFilter({ category: e.target.value })}>
              <option value="all">Any category</option>
              {settings.categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
              <option value="none">No category</option>
            </select>
          </label>
          <label className="select-label">
            <span>Date</span>
            <select className="input input--sm" value={filters.date} onChange={(e) => setFilter({ date: e.target.value })}>
              <option value="any">Any date</option>
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="next7">Next 7 days</option>
              <option value="past">Before today</option>
              <option value="nodate">No date</option>
              <option value="range">Date range</option>
            </select>
          </label>
          {filters.date === 'range' && (
            <>
              <label className="select-label">
                <span>From</span>
                <input type="date" className="input input--sm" value={filters.from} onChange={(e) => setFilter({ from: e.target.value })} />
              </label>
              <label className="select-label">
                <span>To</span>
                <input type="date" className="input input--sm" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} />
              </label>
            </>
          )}
          <label className="select-label">
            <span>Sort</span>
            <select className="input input--sm" value={sortBy} onChange={(e) => setSortBy(e.target.value)} disabled={view === 'completed'}>
              <option value="due">Due date</option>
              <option value="priority">Priority</option>
              <option value="created">Newest first</option>
              <option value="title">Title</option>
            </select>
          </label>
          {filtered && (
            <Button size="sm" variant="ghost" icon={X} onClick={() => setFilters(DEFAULT_FILTERS)}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {view === 'pending' && list.length > 0 && (
        <div className="notice notice--row">
          <p>
            {plural(list.length, 'unfinished task')} from earlier days{filtered ? ' match your filters' : ''}.
          </p>
          <Button size="sm" icon={CornerDownRight} onClick={moveAllToToday}>
            Move {list.length === 1 ? 'it' : 'all'} to today
          </Button>
        </div>
      )}

      <p className="result-count" aria-live="polite">
        {filtered ? `${plural(list.length, 'task')} match your filters` : plural(list.length, 'task')}
      </p>

      <TaskGroups
        groups={groups}
        emptyState={
          filtered ? (
            <EmptyState icon={Search} title="No tasks match these filters" action={<Button onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</Button>}>
              Try a different search or remove a filter.
            </EmptyState>
          ) : (
            <EmptyState icon={empty.icon} title={empty.title}>
              {empty.text}
            </EmptyState>
          )
        }
      />
    </div>
  );
}
