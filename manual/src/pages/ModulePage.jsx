import { Link, useParams } from 'react-router-dom';
import { FeatureCard } from '../components/FeatureCard';
import { ModuleArt } from '../components/Illustrations';
import { Screenshot } from '../components/Screenshot';
import { featuresOf, moduleById } from '../content';
import { Paras, Rich } from '../lib/Rich';
import { Icon } from '../lib/icons';
import { useTitle } from '../lib/useTitle';
import { TryIt } from '../components/TryIt';
import { modulePath } from '../lib/demo';
import NotFound from './NotFound';

export default function ModulePage() {
  const { module: id } = useParams();
  const m = moduleById(id);
  useTitle(m?.title, m?.summary);
  if (!m) return <NotFound what="module" />;
  const list = featuresOf(m.id);
  return (
    <div className="page page--wide">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link> › <Link to="/features">Features</Link>
        </nav>
        <header className="page-head page-head--art">
          <div>
            <span className="card__icon" style={{ width: 48, height: 48, marginBottom: 12 }}>
              <Icon name={m.icon} size={24} />
            </span>
            <h1>{m.title}</h1>
            <p className="lead">{m.summary}</p>
          </div>
          <ModuleArt id={m.id} />
        </header>
        <div className="split" style={{ alignItems: 'start' }}>
          <div className="prose">
            <Paras text={m.intro} />
            {m.where && (
              <p>
                <strong>Where to find it: </strong>
                <Rich text={m.where} />
              </p>
            )}
          </div>
          {m.shot && <Screenshot id={m.shot} />}
        </div>
        <h2 style={{ margin: '36px 0 14px' }}>Guides in {m.title}</h2>
        <div className="cards">
          {list.map((f) => (
            <FeatureCard key={f.id} feature={f} />
          ))}
        </div>
        {modulePath(m.id) && (
          <>
            <h2 style={{ margin: '36px 0 14px' }}>Try {m.title} in the demo</h2>
            <TryIt key={m.id} path={modulePath(m.id)} />
          </>
        )}
      </article>
    </div>
  );
}
