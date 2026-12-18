import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Screenshot } from '../components/Screenshot';
import { MODULES, SHOTS } from '../content';
import { Icon } from '../lib/icons';
import { useTitle } from '../lib/useTitle';

export default function Gallery() {
  useTitle('Screenshot gallery', 'Screenshots of every part of Onedesk, on a computer and on a phone.');
  const [platform, setPlatform] = useState('all');
  const list = SHOTS.filter((s) => platform === 'all' || s.platform === platform);
  return (
    <div className="page page--wide">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Screenshot gallery</h1>
          <p className="lead">Every screenshot in the manual, by module. The red boxes mark the buttons and fields the guides talk about. Click a screenshot to see it larger.</p>
        </header>
        <div className="meta-row" role="group" aria-label="Show screenshots of">
          {[
            ['all', 'Computer and phone'],
            ['desktop', 'Computer'],
            ['phone', 'Phone'],
          ].map(([k, l]) => (
            <button key={k} type="button" className="chip" aria-pressed={platform === k} onClick={() => setPlatform(k)}>
              {l}
            </button>
          ))}
        </div>
        {!SHOTS.length && <p className="missing" style={{ marginTop: 20 }}>No screenshots have been taken yet. Run "npm run capture" in the manual folder.</p>}
        {MODULES.map((m) => {
          const ids = list.filter((s) => s.module === m.id).map((s) => s.id);
          if (!ids.length) return null;
          return (
            <section key={m.id} className="section" aria-labelledby={`g-${m.id}`}>
              <h2 id={`g-${m.id}`}>
                <Icon name={m.icon} size={20} /> {m.title}
              </h2>
              <div className="gallery">
                {ids.map((id) => (
                  <Screenshot key={id} id={id} list={ids} compact />
                ))}
              </div>
            </section>
          );
        })}
      </article>
    </div>
  );
}
