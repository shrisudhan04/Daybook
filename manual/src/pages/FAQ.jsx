import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FAQS } from '../content';
import { Paras, Rich } from '../lib/Rich';
import { TableOfContents } from '../components/TableOfContents';
import { useTitle } from '../lib/useTitle';

export default function FAQ() {
  useTitle('Frequently asked questions', 'Answers to the questions Onedesk users ask most.');
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Frequently asked questions</h1>
          <p className="lead">Short answers, with a link to the full guide where there is more to know.</p>
        </header>
        {FAQS.map((c) => (
          <section key={c.id} className="section" aria-labelledby={c.id}>
            <h2 id={c.id}>{c.title}</h2>
            {c.items.map((q) => (
              <details key={q.id} id={q.id} className="acc">
                <summary>
                  {q.q}
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="acc__body prose">
                  <Paras text={q.a} />
                  {q.more && (
                    <p>
                      <Rich text={q.more} />
                    </p>
                  )}
                </div>
              </details>
            ))}
          </section>
        ))}
      </article>
      <TableOfContents items={FAQS.map((c) => ({ id: c.id, title: c.title }))} />
    </div>
  );
}
