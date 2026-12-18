import { CheckCircle2, Circle, LogOut, Expand, ExternalLink, Hand, Minimize2, Monitor, MousePointerClick, RotateCcw, Smartphone, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PRACTICE } from '../content/practice';
import { demoUrl } from '../lib/demo';
import { Rich } from '../lib/Rich';

// The size the demo is laid out at; it is scaled down to fit the page, and shown full size in full screen.
const SIZES = { desktop: { w: 1024, h: 680 }, phone: { w: 390, h: 760 } };
// On a narrow screen a computer-sized demo would be too small to use, so it starts as a phone.
const narrow = () => window.matchMedia('(max-width: 700px)').matches;
const HINT_CSS = `.manual-hint{outline:3px solid #f59e0b!important;outline-offset:3px!important;border-radius:6px;animation:manual-hint 1s ease-in-out 3}
@keyframes manual-hint{50%{outline-color:transparent}}`;

/**
 * "Try it": the real Onedesk, with made-up data, inside the page. It loads only when asked for. With a practice
 * exercise, the steps beside it tick themselves off as the reader does them in the demo.
 */
export function TryIt({ path, featureId, phoneFirst = false, heading = 'Try it', H }) {
  const practice = featureId ? PRACTICE[featureId] : null;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => (phoneFirst || narrow() ? 'phone' : 'desktop'));
  const [full, setFull] = useState(false);
  const [src, setSrc] = useState(null);
  const [guide, setGuide] = useState(null); // { step, ctx } while practising
  const frame = useRef(null);
  const box = useRef(null);
  const [user, setUser] = useState(null); // the email signed in to the demo
  const [fitted, setFitted] = useState({ scale: 1, ...SIZES.desktop });

  const start = (withPractice) => {
    setOpen(true);
    if (withPractice) {
      if (!narrow()) setView('desktop');
      setGuide({ step: 0, ctx: {} });
      setSrc(`${demoUrl(practice.start)}&n=${Date.now()}`);
    } else {
      setGuide(null);
      setSrc(demoUrl(path));
    }
  };

  // Scale the demo to the width it has.
  useLayoutEffect(() => {
    if (!open || !box.current) return undefined;
    const fit = () => {
      const { w, h } = SIZES[view];
      const room = box.current.clientWidth;
      const tall = window.innerHeight - 110;
      // Full screen: a computer demo fills the space at full size; a phone keeps its shape and fits the height.
      if (full && view === 'desktop') setFitted({ scale: 1, w: Math.max(room, 360), h: Math.max(tall, 400) });
      else setFitted({ scale: full ? Math.min(1, room / w, tall / h) : Math.min(1, room / w), w, h });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [open, view, full]);

  // The demo says who is signed in whenever it starts.
  useEffect(() => {
    const hear = (e) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === 'onedesk-demo') setUser(e.data.user || null);
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, []);

  // Full screen closes with Escape.
  useEffect(() => {
    if (!full) return undefined;
    const key = (e) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = '';
    };
  }, [full]);

  // Watch the demo and tick off practice steps as they are done.
  useEffect(() => {
    if (!guide || guide.step >= practice.steps.length) return undefined;
    const timer = setInterval(() => {
      const doc = frame.current?.contentDocument;
      if (!doc?.body || !frame.current.contentWindow.onedeskDemo?.ready) return;
      try {
        if (practice.steps[guide.step].done(doc, guide.ctx)) setGuide((g) => ({ ...g, step: g.step + 1 }));
      } catch {
        /* the page is changing: look again next time */
      }
    }, 400);
    return () => clearInterval(timer);
  }, [guide, practice]);

  const showMe = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const step = guide && practice.steps[guide.step];
    if (!doc || !step?.target) return;
    if (!doc.getElementById('manual-hint-css')) {
      const style = doc.createElement('style');
      style.id = 'manual-hint-css';
      style.textContent = HINT_CSS;
      doc.head.append(style);
    }
    const el = doc.querySelector(step.target);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('manual-hint');
    void el.offsetWidth;
    el.classList.add('manual-hint');
    setTimeout(() => el.classList.remove('manual-hint'), 3200);
  }, [guide, practice]);

  const reset = async () => {
    const win = frame.current?.contentWindow;
    if (!window.confirm(user ? `Put ${user}'s demo back to the sample data? What you changed in it goes.` : 'Start the demo again?')) return;
    if (guide) setGuide({ step: 0, ctx: {} });
    if (win?.onedeskDemo?.reset) await win.onedeskDemo.reset(guide ? practice.start : undefined);
    else setSrc(`${demoUrl(path)}&n=${Date.now()}`);
  };

  const { scale, w, h } = fitted;
  const done = guide && guide.step >= practice.steps.length;

  return (
    <section className="section try-it">
      {H ? <H id="try" icon={MousePointerClick}>{heading}</H> : null}
      {!open ? (
        <div className="try-it__intro">
          <p>
            Use the real Onedesk right here. Sign in with any email (no password): each email gets its own made-up sample data. Nothing is
            sent anywhere: what you do stays in this browser, and <strong>Reset</strong> brings the sample data back.
          </p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => start(false)}>
              <MousePointerClick size={17} aria-hidden="true" /> Open the demo
            </button>
            {practice && (
              <button type="button" className="btn btn--ghost" onClick={() => start(true)}>
                <Hand size={17} aria-hidden="true" /> Practise: {practice.title}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={`try-it__stage${full ? ' is-full' : ''}`}>
          <div className="try-it__bar">
            <div className="tabs" role="tablist" aria-label="Show the demo as">
              {[
                ['desktop', 'Computer', Monitor],
                ['phone', 'Phone', Smartphone],
              ].map(([v, label, I]) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                  <I size={15} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            <span className="try-it__spacer" />
            {user && (
              <span className="try-it__user" title={`Signed in to the demo as ${user}`}>
                {user}
                <button type="button" className="icon-btn" onClick={() => frame.current?.contentWindow.onedeskDemo?.signOut?.()} title="Sign out of the demo" aria-label="Sign out of the demo">
                  <LogOut size={16} />
                </button>
              </span>
            )}
            <button type="button" className="icon-btn" onClick={reset} title="Reset the demo" aria-label="Reset the demo">
              <RotateCcw size={17} />
            </button>
            <a className="icon-btn" href={src?.replace(/&n=\d+$/, '')} target="_blank" rel="noopener" title="Open the demo in a new tab" aria-label="Open the demo in a new tab">
              <ExternalLink size={17} />
            </a>
            <button type="button" className="icon-btn" onClick={() => setFull((f) => !f)} title={full ? 'Leave full screen (Esc)' : 'Full screen'} aria-label={full ? 'Leave full screen' : 'Full screen'}>
              {full ? <Minimize2 size={17} /> : <Expand size={17} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setOpen(false);
                setFull(false);
                setGuide(null);
              }}
              title="Close the demo"
              aria-label="Close the demo"
            >
              <X size={17} />
            </button>
          </div>

          <div className={`try-it__body${guide ? ' has-guide' : ''}`}>
            {guide && (
              <aside className="practice" aria-live="polite">
                <p className="practice__title">
                  <Hand size={16} aria-hidden="true" /> {practice.title}
                </p>
                {!user && <p className="practice__first">First sign in to the demo with any email.</p>}
                <ol className="practice__steps">
                  {practice.steps.map((s, i) => (
                    <li key={i} className={i < guide.step ? 'is-done' : i === guide.step ? 'is-now' : ''}>
                      {i < guide.step ? <CheckCircle2 size={18} aria-label="Done" /> : <Circle size={18} aria-hidden="true" />}
                      <span>
                        <Rich text={s.text} />
                      </span>
                    </li>
                  ))}
                </ol>
                {done ? (
                  <p className="practice__done">Well done: that is all of it. Keep trying things in the demo, or Reset it.</p>
                ) : (
                  practice.steps[guide.step].target && (
                    <button type="button" className="btn btn--ghost practice__show" onClick={showMe}>
                      Show me
                    </button>
                  )
                )}
              </aside>
            )}
            <div className="try-it__fit" ref={box}>
              <div className={`try-it__device try-it__device--${view}`} style={{ width: w * scale, height: h * scale }}>
                <iframe
                  ref={frame}
                  src={src}
                  title="Onedesk demo"
                  style={{ width: w, height: h, transform: `scale(${scale})` }}
                  allow="clipboard-read; clipboard-write; fullscreen"
                />
              </div>
            </div>
          </div>
          <p className="try-it__note">Demo of Onedesk {__APP_VERSION__} with made-up data. Its sign-in is for practice and it has no sync, and the Windows and Android extras (tray, widget, alarms) are only in the apps.</p>
        </div>
      )}
    </section>
  );
}
