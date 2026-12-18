import { Link } from 'react-router-dom';
import { SHORTCUTS } from '../content';
import { Rich } from '../lib/Rich';
import { TableOfContents } from '../components/TableOfContents';
import { useTitle } from '../lib/useTitle';

export function ShortcutTables({ only }) {
  return SHORTCUTS.filter((g) => !only || g.platform === only || !g.platform).map((g) => (
    <section key={g.id} className="section" aria-labelledby={`k-${g.id}`}>
      <h2 id={`k-${g.id}`}>{g.title}</h2>
      {g.note && <p style={{ color: 'var(--text-muted)' }}><Rich text={g.note} /></p>}
      <div className="table-wrap">
        <table className="kbd-table">
          <thead>
            <tr>
              <th scope="col">{g.platform === 'phone' ? 'Gesture' : 'Keys'}</th>
              <th scope="col">What it does</th>
            </tr>
          </thead>
          <tbody>
            {g.items.map(([k, a], i) => (
              <tr key={i}>
                <td><Rich text={k} /></td>
                <td><Rich text={a} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  ));
}

export default function Shortcuts() {
  useTitle('Keyboard shortcuts and gestures', 'Every Onedesk keyboard shortcut and touch gesture.');
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Keyboard shortcuts and gestures</h1>
          <p className="lead">On a computer, single keys open each page and Ctrl shortcuts work like in Office. On a phone, long presses and swipes do the same jobs.</p>
        </header>
        <ShortcutTables />
      </article>
      <TableOfContents items={SHORTCUTS.map((g) => ({ id: `k-${g.id}`, title: g.title }))} />
    </div>
  );
}
