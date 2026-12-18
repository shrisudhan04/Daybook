import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Steps } from '../components/FeatureBody';
import { Screenshot } from '../components/Screenshot';
import { TableOfContents } from '../components/TableOfContents';
import { VideoPlayer } from '../components/VideoPlayer';
import { ISSUES, featureById, guideById } from '../content';
import { Rich } from '../lib/Rich';
import { useTitle } from '../lib/useTitle';

export function IssueList({ open = false }) {
  return ISSUES.map((c) => (
    <section key={c.id} className="section" aria-labelledby={c.id}>
      <h2 id={c.id}>{c.title}</h2>
      {c.items.map((i) => (
        <details key={i.id} id={i.id} className="acc" open={open}>
          <summary>
            {i.problem}
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <div className="acc__body prose">
            {i.message && (
              <p>
                Onedesk says: <em>“{i.message}”</em>
              </p>
            )}
            {i.cause && (
              <>
                <h4>Why it happens</h4>
                <p>
                  <Rich text={i.cause} />
                </p>
              </>
            )}
            <h4>How to fix it</h4>
            <Steps list={i.fix} />
            {i.shot && <Screenshot id={i.shot} compact />}
            {i.video && !open && <VideoPlayer id={i.video} />}
            {i.guide && guideById(i.guide) && (
              <p>
                See also: <Link to={`/getting-started/${i.guide}`}>{guideById(i.guide).title}</Link>
              </p>
            )}
            {i.related?.length > 0 && (
              <p>
                See also:{' '}
                {i.related
                  .map(featureById)
                  .filter(Boolean)
                  .map((f, n) => (
                    <span key={f.id}>
                      {n > 0 && ', '}
                      <Link to={`/features/${f.module}/${f.id}`}>{f.title}</Link>
                    </span>
                  ))}
              </p>
            )}
          </div>
        </details>
      ))}
    </section>
  ));
}

export default function Troubleshooting() {
  useTitle('Troubleshooting', 'Onedesk error messages, why they happen and how to fix them.');
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Troubleshooting</h1>
          <p className="lead">The messages Onedesk can show, why each one appears and what to do. Tip: search for a few words of the message you see.</p>
        </header>
        <IssueList />
        <p style={{ marginTop: 32 }}>
          Not listed here? <Link to="/support">Contact support</Link>.
        </p>
      </article>
      <TableOfContents items={ISSUES.map((c) => ({ id: c.id, title: c.title }))} />
    </div>
  );
}
