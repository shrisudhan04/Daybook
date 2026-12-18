import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { FeatureBody } from '../components/FeatureBody';
import { MODULES, FAQS, GETTING_STARTED, SITE, featureById, featuresOf } from '../content';
import { Paras } from '../lib/Rich';
import { formatDate } from '../lib/format';
import { GuideSections } from './GettingStarted';
import { IssueList } from './Troubleshooting';
import { ShortcutTables } from './Shortcuts';
import { ChevronDown } from 'lucide-react';

const today = new Date().toISOString().slice(0, 10);

/**
 * The PDF manuals are this page printed by scripts/make-pdfs.mjs:
 *   /print/desktop          the Desktop User Manual
 *   /print/phone            the Mobile User Manual
 *   /print/feature/<id>     one feature's guide
 * It sets window.__printReady once its pictures have loaded, so the PDF never has empty boxes.
 */
export default function PrintManual() {
  const { kind, id } = useParams();
  useEffect(() => {
    document.documentElement.dataset.theme = 'light';
    // Pictures load lazily on the site; a printed page needs them all now.
    const imgs = [...document.images];
    for (const i of imgs) i.loading = 'eager';
    Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() => {
      window.__printReady = true;
    });
  }, []);

  if (kind === 'feature') {
    const f = featureById(id);
    if (!f) return <p>Unknown guide.</p>;
    // Steps that are the same everywhere are printed once; separate computer and phone steps each get a part.
    const platforms = f.steps.all ? [(f.platforms || ['desktop'])[0]] : f.platforms || ['desktop'];
    return (
      <div className="print">
        <header style={{ padding: '10px 0 18px', borderBottom: '1px solid #dde2ea', marginBottom: 10 }}>
          <p style={{ color: '#556079', margin: 0 }}>Onedesk User Manual · {MODULES.find((m) => m.id === f.module)?.title}</p>
          <h1 style={{ margin: '6px 0' }}>{f.title}</h1>
          <p style={{ color: '#556079', margin: 0 }}>{f.summary}</p>
        </header>
        {platforms.map((p, n) => (
          <div key={p} className={n ? 'print-chapter' : undefined}>
            {platforms.length > 1 && <h2 style={{ marginTop: 18, color: '#2f55d4' }}>{p === 'phone' ? 'On a phone' : 'On a computer'}</h2>}
            <FeatureBody feature={f} platform={p} print />
          </div>
        ))}
        <p style={{ marginTop: 30, color: '#6f7990', fontSize: 12 }}>For Onedesk {SITE.version} · {formatDate(today)}</p>
      </div>
    );
  }

  const platform = kind === 'phone' ? 'phone' : 'desktop';
  const title = platform === 'phone' ? 'Mobile User Manual' : 'Desktop User Manual';
  const modules = MODULES.map((m) => ({ ...m, list: featuresOf(m.id).filter((f) => (f.platforms || ['desktop', 'phone']).includes(platform)) })).filter((m) => m.list.length);
  const guides = GETTING_STARTED.filter((g) => !g.platform || g.platform === platform);
  return (
    <div className="print">
      <section className="print-cover">
        <img src="/icon-192.png" alt="" />
        <p style={{ letterSpacing: '0.1em', textTransform: 'uppercase', fontSize: 13 }}>Onedesk</p>
        <h1 style={{ fontSize: '3rem' }}>{title}</h1>
        <p>{platform === 'phone' ? SITE.phoneManualIntro : SITE.desktopManualIntro}</p>
        <p style={{ marginTop: 40, fontSize: 14 }}>
          For Onedesk {SITE.version} · {formatDate(today)}
        </p>
      </section>

      <section className="print-toc">
        <h2>Contents</h2>
        <ol>
          <li>Getting started</li>
          {modules.map((m) => (
            <li key={m.id}>
              {m.title}
              <ol type="a" style={{ fontSize: '0.85em', color: '#556079' }}>
                {m.list.map((f) => (
                  <li key={f.id}>{f.title}</li>
                ))}
              </ol>
            </li>
          ))}
          <li>{platform === 'phone' ? 'Gestures' : 'Keyboard shortcuts'}</li>
          <li>Frequently asked questions</li>
          <li>Troubleshooting</li>
        </ol>
      </section>

      <section className="print-chapter">
        <h1>Getting started</h1>
        {guides.map((g) => (
          <div key={g.id} style={{ marginTop: 26 }}>
            <h2 style={{ fontSize: '1.6rem', color: '#2f55d4' }}>{g.title}</h2>
            <p style={{ color: '#556079' }}>{g.summary}</p>
            <GuideSections guide={g} print />
          </div>
        ))}
      </section>

      {modules.map((m) => (
        <section key={m.id} className="print-chapter">
          <h1>{m.title}</h1>
          <Paras text={m.intro} />
          {m.list.map((f) => (
            <div key={f.id} className="print-feature">
              <h2 style={{ fontSize: '1.45rem' }}>{f.title}</h2>
              <p style={{ color: '#556079' }}>{f.summary}</p>
              <FeatureBody feature={f} platform={platform} print />
            </div>
          ))}
        </section>
      ))}

      <section className="print-chapter">
        <h1>{platform === 'phone' ? 'Gestures and buttons' : 'Keyboard shortcuts'}</h1>
        <ShortcutTables only={platform} />
      </section>

      <section className="print-chapter">
        <h1>Frequently asked questions</h1>
        {FAQS.map((c) => (
          <div key={c.id} className="section">
            <h2>{c.title}</h2>
            {c.items.map((q) => (
              <details key={q.id} className="acc" open>
                <summary>
                  {q.q}
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="acc__body prose">
                  <Paras text={q.a} />
                </div>
              </details>
            ))}
          </div>
        ))}
      </section>

      <section className="print-chapter">
        <h1>Troubleshooting</h1>
        <IssueList open />
      </section>
    </div>
  );
}
