import { Link, Navigate, useParams } from 'react-router-dom';
import { Callout } from '../components/Callout';
import { Screenshot } from '../components/Screenshot';
import { TableOfContents } from '../components/TableOfContents';
import { Steps } from '../components/FeatureBody';
import { GETTING_STARTED, guideById } from '../content';
import { Paras, Rich } from '../lib/Rich';
import { useTitle } from '../lib/useTitle';
import NotFound from './NotFound';

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A Getting started page: sections of text, steps, tables, notes and screenshots. */
export function GuideSections({ guide, print = false }) {
  return guide.sections.map((s) => (
    <section key={s.heading} className="section prose" style={print ? { marginTop: 24 } : undefined}>
      <h2 id={print ? `${guide.id}-${slug(s.heading)}` : slug(s.heading)}>{s.heading}</h2>
      <Paras text={s.body} />
      {s.list && (
        <ul>
          {s.list.map((l, i) => (
            <li key={i}>
              <Rich text={l} />
            </li>
          ))}
        </ul>
      )}
      {s.table && (
        <div className="table-wrap" style={{ margin: '6px 0 14px' }}>
          <table className="kbd-table">
            <thead>
              <tr>
                {s.table.head.map((h) => (
                  <th key={h} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>
                      <Rich text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {s.steps && <Steps list={s.steps} />}
      {s.callouts?.map((c, i) => <Callout key={i} kind={c.kind} title={c.title} text={c.text} />)}
      {s.shots && (
        <div className="gallery" style={{ marginTop: 12 }}>
          {s.shots.map((id) => (
            <Screenshot key={id} id={id} list={s.shots} />
          ))}
        </div>
      )}
    </section>
  ));
}

export default function GettingStarted() {
  const { id } = useParams();
  const g = id && guideById(id);
  useTitle(g?.title, g?.summary);
  if (!id) return <Navigate to={`/getting-started/${GETTING_STARTED[0].id}`} replace />;
  if (!g) return <NotFound />;
  const i = GETTING_STARTED.indexOf(g);
  const prev = GETTING_STARTED[i - 1];
  const next = GETTING_STARTED[i + 1];
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link> › Getting started
        </nav>
        <header className="page-head">
          <h1>{g.title}</h1>
          <p className="lead">{g.summary}</p>
        </header>
        <GuideSections guide={g} />
        <nav className="pager" aria-label="Getting started">
          {prev && (
            <Link to={`/getting-started/${prev.id}`}>
              <small>Previous</small>
              {prev.title}
            </Link>
          )}
          {next ? (
            <Link to={`/getting-started/${next.id}`} className="next">
              <small>Next</small>
              {next.title}
            </Link>
          ) : (
            <Link to="/features" className="next">
              <small>Next</small>
              All features
            </Link>
          )}
        </nav>
      </article>
      <TableOfContents items={g.sections.map((s) => ({ id: slug(s.heading), title: s.heading }))} />
    </div>
  );
}
