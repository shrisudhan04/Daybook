import { useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { formatTime } from '../../utils/date';
import { isOpen, isOverdue } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { slotColor } from '../ui/misc';

const toMinutes = (time) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

const LANE_GAP = 17; // percent of the track a pin's label needs before the next one can share its lane
const MAX_LANES = 3;

/** Today's timed tasks pinned along the hours of the day, with a marker for now. */
export function DayTimeline({ tasks, now, todayKey, categories, onOpen }) {
  const colorOf = (t) => slotColor(categories.find((c) => c.name === t.category)?.slot ?? 0);
  const scroller = useRef(null);

  // On a phone only part of the day fits, so it opens around the time now.
  useEffect(() => {
    const el = scroller.current;
    const line = el.querySelector('.timeline__now');
    el.scrollLeft = line.offsetLeft - el.clientWidth / 2;
  }, []);

  const timed = tasks
    .filter((t) => t.dueDate === todayKey && t.dueTime)
    .sort((a, b) => a.dueTime.localeCompare(b.dueTime));
  const untimed = tasks.filter((t) => t.dueDate === todayKey && !t.dueTime && isOpen(t)).length;

  const nowMin = now.getHours() * 60 + now.getMinutes();
  let start = 7 * 60;
  let end = 21 * 60;
  for (const t of timed) {
    const m = toMinutes(t.dueTime);
    start = Math.min(start, Math.floor(m / 60) * 60);
    end = Math.max(end, Math.ceil((m + 1) / 60) * 60);
  }
  start = Math.max(0, Math.min(start, Math.floor(nowMin / 60) * 60));
  end = Math.min(24 * 60, Math.max(end, Math.ceil((nowMin + 1) / 60) * 60));
  const pct = (m) => ((m - start) / (end - start)) * 100;

  // Each label occupies a span to the right of its time, or to the left when it sits
  // near the end of the day. A pin goes in the first lane where its span is free.
  const laneSpans = [];
  const pins = timed.map((t) => {
    const left = pct(toMinutes(t.dueTime));
    const flip = left > 78;
    const span = flip ? [left - LANE_GAP, left] : [left, left + LANE_GAP];
    const free = (lane) => laneSpans[lane].every(([a, b]) => span[1] <= a || span[0] >= b);
    let lane = laneSpans.findIndex((_, i) => free(i));
    if (lane === -1) {
      if (laneSpans.length < MAX_LANES) lane = laneSpans.length;
      else lane = laneSpans.reduce((best, spans, i) => (spans.length < laneSpans[best].length ? i : best), 0);
      laneSpans[lane] = laneSpans[lane] || [];
    }
    laneSpans[lane].push(span);
    return { task: t, left, lane, flip };
  });
  const lanes = Math.max(1, laneSpans.length);

  const spanHours = (end - start) / 60;
  const labelEvery = spanHours > 14 ? 3 : 2;
  const ticks = [];
  for (let m = start; m <= end; m += 60) ticks.push(m);

  return (
    <section className="timeline" aria-label="Today's timeline">
      <div className="timeline__scroll" ref={scroller}>
        <div className="timeline__track" style={{ '--lanes': lanes }}>
          {ticks.map((m) => (
            <span key={m} className="timeline__tick" style={{ left: `${pct(m)}%` }} aria-hidden>
              {(m / 60) % labelEvery === 0 && (
                <span className="timeline__tick-label">{format(new Date(2000, 0, 1, m / 60), 'h a')}</span>
              )}
            </span>
          ))}
          <span className="timeline__now" style={{ left: `${pct(nowMin)}%` }}>
            <span className="timeline__now-label">Now {format(now, 'h:mm')}</span>
          </span>
          {pins.map(({ task, left, lane, flip }) => (
            <button
              key={task.id}
              type="button"
              className={cx(
                'pin',
                `pin--${task.priority}`,
                !isOpen(task) && 'is-done',
                isOverdue(task, now) && 'is-overdue',
                flip && 'pin--flip',
              )}
              style={{ left: `${left}%`, '--lane': lane, '--cat': colorOf(task) }}
              onClick={() => onOpen(task)}
              title={`${formatTime(task.dueTime)}: ${task.title}`}
            >
              <span className="pin__time">{formatTime(task.dueTime)}</span>
              <span className="pin__title">{task.title}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="timeline__note">
        {timed.length === 0
          ? 'Give a task a time and it appears on this line.'
          : `${timed.length} timed ${timed.length === 1 ? 'task' : 'tasks'} today.`}
        {untimed > 0 && ` ${untimed} more without a set time.`}
      </p>
    </section>
  );
}
