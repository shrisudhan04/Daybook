import { Link } from 'react-router-dom';
import { FeatureCard } from '../components/FeatureCard';
import { MODULES, featuresOf } from '../content';
import { Icon } from '../lib/icons';
import { useTitle } from '../lib/useTitle';

export default function AllFeatures() {
  useTitle('All features', 'Every Onedesk feature, by module.');
  return (
    <div className="page page--wide">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link>
        </nav>
        <header className="page-head">
          <h1>Application features</h1>
          <p className="lead">Every part of Onedesk, by module. Each guide has the steps, screenshots and the fixes for common problems.</p>
        </header>
        {MODULES.map((m) => (
          <section key={m.id} className="section" aria-labelledby={`m-${m.id}`}>
            <h2 id={`m-${m.id}`}>
              <Icon name={m.icon} size={20} />
              <Link to={`/features/${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                {m.title}
              </Link>
            </h2>
            <div className="cards">
              {featuresOf(m.id).map((f) => (
                <FeatureCard key={f.id} feature={f} />
              ))}
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}
