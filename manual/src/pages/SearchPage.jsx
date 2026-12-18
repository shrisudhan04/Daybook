import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { NoResults, SearchBar } from '../components/SearchBar';
import { search } from '../content';
import { highlight, snippet } from '../lib/search';
import { useTitle } from '../lib/useTitle';

const KIND = { feature: 'Guide', module: 'Module', start: 'Getting started', ui: 'Button or menu', video: 'Video', faq: 'FAQ', issue: 'Troubleshooting' };
const Hl = ({ text, q }) => highlight(text, q).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const navigate = useNavigate();
  useTitle(q ? `Search: ${q}` : 'Search');
  const results = q ? search(q, 50) : [];
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Search</h1>
        </header>
        <SearchBar hero key={q} initial={q} />
        {q && (
          <p style={{ margin: '18px 0 8px', color: 'var(--text-muted)' }} role="status">
            {results.length ? `${results.length} results for “${q}”` : ''}
          </p>
        )}
        {q && !results.length && <NoResults q={q} go={navigate} />}
        <ul className="list-card" style={{ display: results.length ? 'block' : 'none' }}>
          {results.map((r) => (
            <li key={r.path + r.title}>
              <Link to={r.path} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}>
                <strong>
                  <Hl text={r.title} q={q} />
                </strong>
                <span style={{ color: 'var(--text-faint)', fontSize: 'var(--text-xs)' }}>
                  {KIND[r.kind]}
                  {r.where ? ` · ${r.where}` : ''}
                </span>
                <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                  <Hl text={snippet(r.text, q, 180)} q={q} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
