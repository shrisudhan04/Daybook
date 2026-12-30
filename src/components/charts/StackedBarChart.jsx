import { useState } from 'react';
import { cx } from '../../utils/cx';

function niceMax(value) {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 4 >= value);
  return step * 4;
}

/**
 * Completed (bottom, anchored to the baseline) vs pending (stacked on top) per period.
 * Hover or focus a column for exact numbers; a table view is one click away.
 */
export function StackedBarChart({ data, series, caption }) {
  const [active, setActive] = useState(null);
  const [table, setTable] = useState(false);
  const most = Math.max(0, ...data.map((d) => series.reduce((sum, s) => sum + d[s.key], 0)));
  const parts = data.some((d) => series.some((s) => !Number.isInteger(d[s.key]))); // hours, not counts
  const max = (parts && [0.04, 0.2, 0.4, 1, 2].find((m) => most <= m)) || niceMax(Math.max(1, most));
  const ticks = [0, max / 4, max / 2, (max * 3) / 4, max].map((t) => Math.round(t * 1000) / 1000);

  return (
    <figure className="chart">
      <div className="chart__top">
        <ul className="chart__legend">
          {series.map((s) => (
            <li key={s.key}>
              <span className={cx('chart__swatch', s.className)} style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
        <button type="button" className="link" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {table ? (
        <div className="table-wrap">
          <table className="data-table">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                {series.map((s) => (
                  <th key={s.key} scope="col">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.startKey}>
                  <th scope="row">{d.long}</th>
                  {series.map((s) => (
                    <td key={s.key}>{d[s.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart__plot" onMouseLeave={() => setActive(null)}>
          <div className="chart__axis" aria-hidden>
            {ticks
              .slice()
              .reverse()
              .map((t) => (
                <span key={t}>{t}</span>
              ))}
          </div>
          <div className="chart__area">
            <div className="chart__grids" aria-hidden>
              {ticks.map((t) => (
                <span key={t} className="chart__grid" style={{ bottom: `${(t / max) * 100}%` }} />
              ))}
            </div>
            <div className="chart__bars">
              {data.map((d, i) => {
                const total = series.reduce((sum, s) => sum + d[s.key], 0);
                const summary = `${d.long}: ${series.map((s) => `${d[s.key]} ${s.label.toLowerCase()}`).join(', ')}`;
                return (
                  <button
                    key={d.startKey}
                    type="button"
                    className={cx('chart__col', active === i && 'is-active')}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    aria-label={summary}
                  >
                    <span className="chart__stack" style={{ height: `${(total / max) * 100}%` }}>
                      {series.map((s) =>
                        d[s.key] > 0 ? (
                          <span
                            key={s.key}
                            className={cx('chart__seg', s.className)}
                            style={{ flexGrow: d[s.key] / total, background: s.color }}
                          />
                        ) : null,
                      )}
                    </span>
                    <span className="chart__label">{d.label}</span>
                    {active === i && (
                      <span className={cx('chart__tip', i > data.length - 4 && 'chart__tip--left')} role="tooltip">
                        <strong>{d.long}</strong>
                        {series.map((s) => (
                          <span key={s.key} className="chart__tip-row">
                            <span className={cx('chart__swatch', s.className)} style={{ background: s.color }} aria-hidden />
                            {s.label}
                            <b>{d[s.key]}</b>
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {caption && <figcaption className="chart__caption">{caption}</figcaption>}
    </figure>
  );
}

export function BarList({ items, total, emptyText }) {
  if (!items.length) return <p className="hint">{emptyText}</p>;
  const max = Math.max(...items.map((i) => i.count));
  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.name} className={cx('bar-list__row', item.color && `status--${item.color}`)}>
          <span className="bar-list__label">{item.name}</span>
          <span className="bar-list__track">
            <span className="bar-list__fill" style={{ width: `${(item.count / max) * 100}%` }} />
          </span>
          <span className="bar-list__value">
            {item.count}
            {total ? <small> {Math.round((item.count / total) * 100)}%</small> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
