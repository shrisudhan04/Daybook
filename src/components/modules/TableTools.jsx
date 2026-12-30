import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChartColumn, Square, Timer } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { usePlanner } from '../../context/plannerContextObject';
import { chartGroups, chartMeasures, chartOf } from '../../utils/tableChart';
import { newsLine } from '../../utils/excelNews';
import { formatMoment } from '../../utils/date';
import { clock, hoursColumn } from '../../utils/timeSpent';
import { plural } from '../../utils/cx';
import { BarList, StackedBarChart } from '../charts/StackedBarChart';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

/** How long a timer has been running, second by second. */
export function Elapsed({ since }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="elapsed">{clock(now - Date.parse(since))}</span>;
}

/** The timers running in a table, each with its row's text and Stop. */
export function TimerBar({ rows, about, onStop, onDrop }) {
  return rows.map((row) => (
    <div key={row.id} className="timer-bar" role="group" aria-label="Timer running">
      <Timer size={16} aria-hidden />
      <Elapsed since={row.timer} />
      <span className="timer-bar__about" title={about(row)}>
        {about(row)}
      </span>
      <Button size="sm" variant="ghost" onClick={() => onDrop(row)}>
        Discard
      </Button>
      <Button size="sm" variant="primary" icon={Square} onClick={() => onStop(row)}>
        Stop
      </Button>
    </div>
  ));
}

/** Hours of today and this week, with the way to all totals. Shows once a table has hours. */
export function TimeTotals({ table, rows, text, onOpen }) {
  const { todayKey } = useClock();
  const { settings } = usePlanner();
  const column = hoursColumn(table);
  const [today, week] = useMemo(() => {
    if (!column) return [0, 0];
    return ['day', 'week'].map((by) => {
      const chart = chartOf(table, rows, { measure: column.id, by, today: todayKey, weekStartsOn: settings.weekStartsOn, text });
      const last = chart.data.at(-1);
      return Math.round(chart.series.reduce((n, s) => n + last[s.key], 0) * 100) / 100;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, rows, column, todayKey, settings.weekStartsOn]);
  if (!column || (!today && !week)) return null;
  return (
    <button type="button" className="time-totals" onClick={onOpen} title="See the hours per day, week and service">
      <Timer size={14} aria-hidden /> Today <b>{today} h</b> · This week <b>{week} h</b>
    </button>
  );
}

/** Charts of a table: what to count, and how to split it. `hours` opens it on the hours. */
export function TableChartsDialog({ table, rows, filtered, text, hours = false, onClose }) {
  const { todayKey } = useClock();
  const { settings } = usePlanner();
  const measures = useMemo(() => chartMeasures(table), [table]);
  const groups = useMemo(() => chartGroups(table), [table]);
  const [measure, setMeasure] = useState((hours && hoursColumn(table)?.id) || '');
  const [by, setBy] = useState((hours && groups.find((g) => g.value === 'day')?.value) || groups[0]?.value);
  const chart = useMemo(
    () => (by ? chartOf(table, rows, { measure, by, today: todayKey, weekStartsOn: settings.weekStartsOn, text }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [table, rows, measure, by, todayKey, settings.weekStartsOn],
  );
  const name = measures.find((m) => m.value === measure)?.label;
  const split = groups.find((g) => g.value === by)?.label;
  const empty = !chart || (chart.kind === 'bars' ? !chart.items.length : !chart.series.length);
  return (
    <Modal title="Charts" size="lg" onRequestClose={onClose} footer={<Button variant="close" onClick={onClose}>Close</Button>}>
      {groups.length === 0 ? (
        <p className="hint">Charts need a status or a date column. Add one under Columns and statuses.</p>
      ) : (
        <div className="table-charts">
          <div className="form-grid">
            {measures.length > 1 && (
              <Field label="Show">
                <Select aria-label="Show" value={measure} options={measures} onChange={setMeasure} />
              </Field>
            )}
            <Field label="By">
              <Select aria-label="By" value={by} options={groups} onChange={setBy} />
            </Field>
          </div>
          <p className="table-charts__total">
            <b>{chart.total.toLocaleString()}</b> {measure ? name : chart.total === 1 ? 'row' : 'rows'}
            {chart.kind === 'time' && ' in these ' + { day: '14 days', week: '8 weeks', month: '6 months' }[by]}
            {filtered && ' · only the rows your filter shows'}
          </p>
          {empty ? (
            <p className="hint">Nothing to show here yet.</p>
          ) : chart.kind === 'bars' ? (
            <BarList items={chart.items} total={chart.total} emptyText="" />
          ) : (
            <StackedBarChart data={chart.data} series={chart.series} caption={`${name} by ${split.toLowerCase()}`} />
          )}
          {chart.left > 0 && <p className="hint">{plural(chart.left, 'row')} outside this time, or without a date, {chart.left === 1 ? 'is' : 'are'} left out.</p>}
        </div>
      )}
    </Modal>
  );
}
export const ChartsIcon = ChartColumn;

/** What came from the Excel file, newest first. Choosing a row goes to it. */
export function ExcelNewsDialog({ name, news, onRow, onClose }) {
  const { todayKey } = useClock();
  return (
    <Modal title="What changed in Excel" size="lg" onRequestClose={onClose} footer={<Button variant="close" onClick={onClose}>Close</Button>}>
      {news.length === 0 ? (
        <p className="hint">Nothing yet. When someone changes {name}, the rows that changed show here with their old and new values.</p>
      ) : (
        news.map((batch) => (
          <section key={batch.at} className="excel-news">
            <h3 className="excel-news__when">
              {formatMoment(new Date(batch.at), todayKey)} <span>{newsLine([batch])}</span>
            </h3>
            <ul>
              {batch.rows.map((r) => (
                <li key={r.rowId} className={`excel-news__row is-${r.kind}`}>
                  <div className="excel-news__top">
                    <span className="excel-news__kind">{{ added: 'Added', removed: 'Deleted', changed: 'Changed' }[r.kind]}</span>
                    {r.kind === 'removed' ? (
                      <span className="excel-news__about">{r.about}</span>
                    ) : (
                      <button type="button" className="excel-news__about" title="Go to this row" onClick={() => onRow(r.rowId)}>
                        {r.about}
                      </button>
                    )}
                  </div>
                  {r.cells.length > 0 && (
                    <dl>
                      {r.cells.map((c) => (
                        <div key={c.name}>
                          <dt>{c.name}</dt>
                          <dd>
                            <span className="excel-news__from">{c.from || 'Empty'}</span>
                            <ArrowRight size={13} role="img" aria-label="changed to" />
                            <span className="excel-news__to">{c.to || 'Empty'}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              ))}
            </ul>
            {batch.more > 0 && <p className="hint">And {plural(batch.more, 'more row')}.</p>}
          </section>
        ))
      )}
    </Modal>
  );
}
