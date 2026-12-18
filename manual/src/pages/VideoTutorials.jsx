import { Link } from 'react-router-dom';
import { useState } from 'react';
import { VideoCard } from '../components/VideoCard';
import { MODULES, VIDEO_LIST } from '../content';
import { Icon } from '../lib/icons';
import { useTitle } from '../lib/useTitle';

export default function VideoTutorials() {
  useTitle('Video tutorials', 'Recorded walk-throughs of Onedesk features, by module.');
  const [level, setLevel] = useState('All');
  const [platform, setPlatform] = useState('All');
  const list = VIDEO_LIST.filter((v) => (level === 'All' || v.level === level) && (platform === 'All' || (platform === 'Phone') === (v.platform === 'phone')));
  const levels = ['All', ...new Set(VIDEO_LIST.map((v) => v.level))];
  return (
    <div className="page page--wide">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Video tutorials</h1>
          <p className="lead">Short recordings of each workflow in Onedesk, with captions that say what is happening. Each one links to its written guide.</p>
        </header>
        <div className="meta-row" role="group" aria-label="Show videos" style={{ marginBottom: 8 }}>
          {levels.map((l) => (
            <button key={l} type="button" className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>
              {l === 'All' ? 'Every level' : l}
            </button>
          ))}
          <span style={{ width: 12 }} />
          {['All', 'Computer', 'Phone'].map((p) => (
            <button key={p} type="button" className="chip" aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              {p === 'All' ? 'Computer and phone' : p}
            </button>
          ))}
        </div>
        {MODULES.map((m) => {
          const vs = list.filter((v) => v.module === m.id);
          if (!vs.length) return null;
          return (
            <section key={m.id} className="section" aria-labelledby={`v-${m.id}`}>
              <h2 id={`v-${m.id}`}>
                <Icon name={m.icon} size={20} /> {m.title}
              </h2>
              <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                {vs.map((v) => (
                  <VideoCard key={v.id} video={v} />
                ))}
              </div>
            </section>
          );
        })}
        {!list.length && <p className="empty">No videos match these choices.</p>}
      </article>
    </div>
  );
}
