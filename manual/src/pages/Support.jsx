import { Bug, CircleHelp, ExternalLink, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SITE, SUPPORT } from '../content';
import { Rich } from '../lib/Rich';
import { useTitle } from '../lib/useTitle';

export default function Support() {
  useTitle('Contact support', 'How to get help with Onedesk.');
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Contact support</h1>
          <p className="lead">Most answers are already in the manual. If yours isn't, report it and include the details below.</p>
        </header>
        <div className="cards">
          <Link to="/faq" className="card">
            <span className="card__icon"><CircleHelp size={20} /></span>
            <h3>Frequently asked questions</h3>
            <p>Quick answers on sign-in, sync, reminders, passwords and more.</p>
          </Link>
          <Link to="/troubleshooting" className="card">
            <span className="card__icon"><Wrench size={20} /></span>
            <h3>Troubleshooting</h3>
            <p>Every error message, why it appears and how to fix it.</p>
          </Link>
          <a href={SUPPORT.issues} className="card" target="_blank" rel="noreferrer">
            <span className="card__icon"><Bug size={20} /></span>
            <h3>Report a problem <ExternalLink size={13} aria-hidden="true" /></h3>
            <p>Open an issue on Onedesk's GitHub page. You need a free GitHub account.</p>
          </a>
        </div>
        <section className="section prose">
          <h2>What to include</h2>
          <ul>
            {SUPPORT.include.map((x) => (
              <li key={x}>
                <Rich text={x} />
              </li>
            ))}
          </ul>
        </section>
        <section className="section prose">
          <h2>Releases and versions</h2>
          <p>
            Every version of Onedesk and what changed in it is listed on the{' '}
            <a href={SUPPORT.releases} target="_blank" rel="noreferrer">releases page</a>. This manual describes Onedesk {SITE.version}.
          </p>
        </section>
      </article>
    </div>
  );
}
