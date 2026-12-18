import { Download, Monitor, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DownloadCard } from '../components/DownloadCard';
import { Callout } from '../components/Callout';
import { MANUALS, MODULES, featureById } from '../content';
import { formatBytes } from '../lib/format';
import { useTitle } from '../lib/useTitle';

export default function DownloadCenter() {
  useTitle('Download center', 'Download the Onedesk Desktop and Mobile user manuals as PDF files, or a single feature guide.');
  const get = (id) => MANUALS.find((m) => m.id === id) || { id, title: '', description: '' };
  const desktop = { ...get('desktop-manual'), title: 'Desktop User Manual', short: 'Desktop manual', description: 'For the Windows app and Onedesk in a computer browser: every feature with computer screenshots and steps, keyboard shortcuts, right-click menus, the tray and reminder cards, and troubleshooting.' };
  const phone = { ...get('phone-manual'), title: 'Mobile User Manual', short: 'Mobile manual', description: 'For the Android app: every feature with phone screenshots and steps, touch gestures (tap, long press, swipe, pinch), alarms, the Today widget, filling logins and troubleshooting.' };
  const guides = MANUALS.filter((m) => m.id.startsWith('feature-'));
  return (
    <div className="page page--wide">
      <article className="article" style={{ maxWidth: 980 }}>
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Download center</h1>
          <p className="lead">The whole manual as a PDF, to read offline or print. The Desktop and Mobile manuals are separate, because the two work differently.</p>
        </header>
        <div style={{ display: 'grid', gap: 14 }}>
          <DownloadCard manual={desktop} icon={Monitor} />
          <DownloadCard manual={phone} icon={Smartphone} />
        </div>
        <Callout kind="tip" text="The PDFs are A4, with large text and screenshots that fit a phone screen when zoomed. Each has a contents list at the start." />

        <section className="section" id="guides" aria-labelledby="guides-h">
          <h2 id="guides-h">
            <Download size={20} aria-hidden="true" /> One guide at a time
          </h2>
          <p style={{ color: 'var(--text-muted)' }}>Each feature as its own short PDF, with the steps for both computer and phone.</p>
          {!guides.length ? (
            <p className="missing">The feature guides haven't been made yet.</p>
          ) : (
            MODULES.map((m) => {
              const list = guides.filter((g) => featureById(g.id.slice(8))?.module === m.id);
              if (!list.length) return null;
              return (
                <div key={m.id} style={{ marginTop: 18 }}>
                  <h3 style={{ marginBottom: 8 }}>{m.title}</h3>
                  <ul className="guides">
                    {list.map((g) => {
                      const f = featureById(g.id.slice(8));
                      return (
                        <li key={g.id}>
                          <span>
                            <Link to={`/features/${f.module}/${f.id}`}>{f.title}</Link>
                            <br />
                            <small>PDF · {formatBytes(g.size)}{g.pages ? ` · ${g.pages} pages` : ''}</small>
                          </span>
                          <a className="btn btn--ghost" style={{ height: 34 }} href={g.file} download={g.fileName} aria-label={`Download ${f.title} (PDF)`}>
                            <Download size={15} aria-hidden="true" /> PDF
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </section>
      </article>
    </div>
  );
}
