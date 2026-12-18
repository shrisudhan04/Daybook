import { ChevronDown, Download, Images, Info, Keyboard, Link2, ListOrdered, PlayCircle, Wrench } from 'lucide-react';
import { FeatureCard } from './FeatureCard';
import { Callout } from './Callout';
import { PlatformTabs } from './PlatformTabs';
import { Screenshot } from './Screenshot';
import { VideoPlayer } from './VideoPlayer';
import { TryIt } from './TryIt';
import { demoPathFor } from '../lib/demo';
import { featureById, moduleById, shotById, shotsOf, MANUALS } from '../content';
import { Paras, Rich } from '../lib/Rich';
import { formatBytes } from '../lib/format';

/** Which instruction lists a feature has: shared steps, or separate ones for computers and phones. */
export function stepPlatforms(f) {
  const s = f.steps || {};
  const p = [];
  if (s.desktop) p.push('desktop');
  if (s.phone) p.push('phone');
  return p;
}

export function Steps({ list, inlineShots = true }) {
  return (
    <ol className="steps">
      {list.map((s, i) => {
        const step = typeof s === 'string' ? { text: s } : s;
        return (
          <li key={i}>
            <Rich text={step.text} />
            {step.note && <Callout kind="tip" text={step.note} />}
            {inlineShots && step.shot && shotById(step.shot) && <Screenshot id={step.shot} compact />}
          </li>
        );
      })}
    </ol>
  );
}

/** The sections of a feature page, in the order every feature uses. `print` lays them out for the PDF manuals. */
export function featureSections(f, platform) {
  const items = [{ id: 'overview', title: 'What it does' }];
  if (f.steps) items.push({ id: 'steps', title: 'How to use it' });
  const shots = shotsOf(f).filter((id) => !platform || shotById(id).platform === platform);
  if (!platform && demoPathFor(f)) items.push({ id: 'try', title: 'Try it' });
  if (shots.length) items.push({ id: 'screenshots', title: 'Screenshots' });
  if (f.video) items.push({ id: 'video', title: 'Video' });
  if (f.notes?.length || f.warnings?.length) items.push({ id: 'notes', title: 'Notes and warnings' });
  if (f.shortcuts?.length) items.push({ id: 'shortcuts', title: 'Shortcuts and gestures' });
  if (f.issues?.length) items.push({ id: 'troubleshooting', title: 'Common problems' });
  if (f.related?.length) items.push({ id: 'related', title: 'Related guides' });
  return items;
}

export function FeatureBody({ feature: f, platform, setPlatform, print = false }) {
  const kinds = stepPlatforms(f);
  const shown = kinds.includes(platform) ? platform : kinds[0];
  const shots = shotsOf(f).filter((id) => !print || shotById(id).platform === platform);
  const pdf = MANUALS.find((m) => m.id === `feature-${f.id}`);
  const prefix = print ? `${f.id}-` : '';
  const H = ({ id, icon: I, children }) => (
    <h2 id={prefix + id}>
      {!print && <I size={20} aria-hidden="true" />}
      {children}
    </h2>
  );
  // Separate lists for computer and phone are each complete; a feature that works the same everywhere has one list.
  const stepsFor = (p) => (p && f.steps[p]) || f.steps.all || [];

  return (
    <>
      <section className="section prose" style={{ marginTop: print ? 12 : 0 }}>
        <H id="overview" icon={Info}>What it does</H>
        <Paras text={f.purpose} />
        {f.where && (
          <p>
            <strong>Where to find it: </strong>
            <Rich text={f.where} />
          </p>
        )}
        {f.platformNote && <Callout kind="note" title="Where it works" text={f.platformNote} />}
      </section>

      {f.steps && (
        <section className="section">
          <H id="steps" icon={ListOrdered}>How to use it</H>
          {!print && kinds.length > 1 && <PlatformTabs value={shown} onChange={setPlatform} options={kinds} />}
          {!print && kinds.length === 1 && (
            <p className="tag" style={{ marginBottom: 14 }}>Only on {kinds[0] === 'phone' ? 'phones' : 'computers'}</p>
          )}
          <Steps list={stepsFor(shown)} />
          {f.extra?.map((x, i) => (
            <div key={i} className="prose" style={{ marginTop: 20 }}>
              <h3 style={{ marginBottom: 8 }}>{x.heading}</h3>
              <Paras text={x.body} />
              {x.list && (
                <ul>
                  {x.list.map((l, j) => (
                    <li key={j}>
                      <Rich text={l} />
                    </li>
                  ))}
                </ul>
              )}
              {x.steps && <Steps list={x.steps} />}
            </div>
          ))}
        </section>
      )}

      {!print && demoPathFor(f) && <TryIt key={f.id} H={H} path={demoPathFor(f)} featureId={f.id} phoneFirst={kinds.length === 1 && kinds[0] === 'phone'} />}

      {shots.length > 0 && (
        <section className="section">
          <H id="screenshots" icon={Images}>Screenshots</H>
          <div className="gallery">
            {shots.map((id) => (
              <Screenshot key={id} id={id} list={shots} />
            ))}
          </div>
        </section>
      )}

      {f.video && !print && (
        <section className="section">
          <H id="video" icon={PlayCircle}>Video</H>
          <VideoPlayer id={f.video} showDoc={false} />
        </section>
      )}

      {(f.notes?.length > 0 || f.warnings?.length > 0) && (
        <section className="section">
          <H id="notes" icon={Info}>Notes and warnings</H>
          {f.warnings?.map((w, i) => <Callout key={`w${i}`} kind="warning" text={w} />)}
          {f.notes?.map((n, i) => <Callout key={`n${i}`} kind="note" text={n} />)}
        </section>
      )}

      {f.shortcuts?.length > 0 && (
        <section className="section">
          <H id="shortcuts" icon={Keyboard}>Shortcuts and gestures</H>
          <div className="table-wrap">
            <table className="kbd-table">
              <thead>
                <tr>
                  <th scope="col">Keys or gesture</th>
                  <th scope="col">What it does</th>
                </tr>
              </thead>
              <tbody>
                {f.shortcuts.map((s, i) => (
                  <tr key={i}>
                    <td><Rich text={s.keys} /></td>
                    <td><Rich text={s.action} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {f.issues?.length > 0 && (
        <section className="section">
          <H id="troubleshooting" icon={Wrench}>Common problems</H>
          {f.issues.map((it, i) => (
            <details key={i} className="acc" open={print}>
              <summary>
                {it.problem}
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <div className="acc__body">
                {it.message && (
                  <p>
                    Onedesk says: <em>“{it.message}”</em>
                  </p>
                )}
                {it.cause && (
                  <p>
                    <strong>Why: </strong>
                    <Rich text={it.cause} />
                  </p>
                )}
                {it.fix && (
                  <>
                    <h4>What to do</h4>
                    <Steps list={it.fix} />
                  </>
                )}
              </div>
            </details>
          ))}
        </section>
      )}

      {f.related?.length > 0 && !print && (
        <section className="section">
          <H id="related" icon={Link2}>Related guides</H>
          <div className="cards">
            {f.related
              .map(featureById)
              .filter(Boolean)
              .map((r) => (
                <FeatureCard key={r.id} feature={r} module={moduleById(r.module)} />
              ))}
          </div>
        </section>
      )}

      {pdf?.file && !print && (
        <div className="feedback">
          <Download size={17} aria-hidden="true" />
          <span>Keep this guide offline.</span>
          <a className="btn btn--ghost" href={pdf.file} download={pdf.fileName} style={{ height: 34 }}>
            Download this guide (PDF, {formatBytes(pdf.size)})
          </a>
        </div>
      )}
    </>
  );
}
