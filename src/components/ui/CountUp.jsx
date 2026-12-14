import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../utils/motion';

const TIME = 500;

/** A number that counts up when it first shows, and rolls over when it changes. Screen readers only get the real number. */
export function CountUp({ value }) {
  const [counting, setCounting] = useState(() => (document.hidden || reducedMotion() ? null : 0)); // null once it's done
  const target = useRef(value);
  useEffect(() => {
    target.current = value;
  }, [value]);
  useEffect(() => {
    if (counting === null) return undefined;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const part = Math.max(0, (now - start) / TIME);
      if (part >= 1) setCounting(null);
      else {
        setCounting(Math.round(target.current * part));
        frame = requestAnimationFrame(step);
      }
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <b className="count-up" style={{ minWidth: `${String(value).length}ch` }}>
      <span key={counting === null ? value : 'counting'} className={counting === null ? 'count-up__roll' : undefined} aria-hidden>
        {counting ?? value}
      </span>
      <span className="sr-only">{value}</span>
    </b>
  );
}
