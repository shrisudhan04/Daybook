import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, CheckCheck, CornerDownRight, Filter, Inbox, Plus, Search, X } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useNewKey } from '../hooks/useNewKey';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { QuickAddTask } from '../components/tasks/QuickAddTask';
import { TaskGroups } from '../components/tasks/TaskRow';
import { Segmented } from '../components/ui/Segmented';
import { Button } from '../components/ui/Button';
import { DateInput } from '../components/ui/DateInput';
import { Select } from '../components/ui/Select';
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

const STATUS_FILTER = [
  { value: 'all', label: 'Any status' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Completed' },
  { value: 'overdue', label: 'Overdue' },
];
const DATE_FILTER = [
  { value: 'any', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'next7', label: 'Next 7 days' },
  { value: 'past', label: 'Before today' },
  { value: 'nodate', label: 'No date' },
  { value: 'range', label: 'Date range' },
];
const SORT_OPTIONS = [
  { value: 'due', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'created', label: 'Newest first' },
  { value: 'title', label: 'Title' },
];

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

  const newTask = () => openTaskEditor(null, view === 'someday' ? { dueDate: null } : {});
  useNewKey(newTask);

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
          <Button variant="primary" icon={Plus} onClick={newTask}>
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
            <Select
              className="input--sm"
              value={filters.status}
              onChange={(status) => setFilter({ status })}
              options={STATUS_FILTER}
            />
          </label>
          <label className="select-label">
            <span>Priority</span>
            <Select
              className="input--sm"
              value={filters.priority}
              onChange={(priority) => setFilter({ priority })}
              options={[{ value: 'all', label: 'Any priority' }, ...PRIORITIES]}
            />
          </label>
          <label className="select-label">
            <span>Category</span>
            <Select
              className="input--sm"
              value={filters.category}
              onChange={(category) => setFilter({ category })}
              options={[
                { value: 'all', label: 'Any category' },
                ...settings.categories.map((c) => ({ value: c.name, label: c.name })),
                { value: 'none', label: 'No category' },
              ]}
            />
          </label>
          <label className="select-label">
            <span>Date</span>
            <Select
              className="input--sm"
              value={filters.date}
              onChange={(date) => setFilter({ date })}
              options={DATE_FILTER}
            />
          </label>
          {filters.date === 'range' && (
            <>
              <label className="select-label">
                <span>From</span>
                <DateInput className="input--sm" clearable value={filters.from} onChange={(from) => setFilter({ from })} />
              </label>
              <label className="select-label">
                <span>To</span>
                <DateInput className="input--sm" clearable value={filters.to} min={filters.from || undefined} onChange={(to) => setFilter({ to })} />
              </label>
            </>
          )}
          <label className="select-label">
            <span>Sort</span>
            <Select className="input--sm" value={sortBy} onChange={setSortBy} disabled={view === 'completed'} options={SORT_OPTIONS} />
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
