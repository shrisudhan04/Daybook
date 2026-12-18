import { Monitor, PlayCircle, Smartphone } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { FeatureBody, featureSections } from '../components/FeatureBody';
import { TableOfContents } from '../components/TableOfContents';
import { featureById, featuresOf, moduleById } from '../content';
import { formatDate } from '../lib/format';
import { usePlatform } from '../lib/usePlatform';
import { useTitle } from '../lib/useTitle';
import NotFound from './NotFound';

export default function FeatureDocumentation() {
  const { module: moduleId, feature: id } = useParams();
  const f = featureById(id);
  const m = moduleById(moduleId);
  const [platform, setPlatform] = usePlatform();
  useTitle(f?.title, f?.summary);
  if (!f || !m || f.module !== m.id) return <NotFound what="guide" />;
  const siblings = featuresOf(m.id);
  const i = siblings.indexOf(f);
  const prev = siblings[i - 1];
  const next = siblings[i + 1];
  return (
    <div className="page">
      <article className="article">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link> › <Link to="/features">Features</Link> › <Link to={`/features/${m.id}`}>{m.title}</Link>
        </nav>
        <header className="page-head">
          <h1>{f.title}</h1>
          <p className="lead">{f.summary}</p>
          <div className="meta-row">
            {f.platforms?.includes('desktop') && (
              <span className="tag">
                <Monitor size={13} aria-hidden="true" /> {f.desktopLabel || 'Computer'}
              </span>
            )}
            {f.platforms?.includes('phone') && (
              <span className="tag">
                <Smartphone size={13} aria-hidden="true" /> {f.phoneLabel || 'Phone'}
              </span>
            )}
            {f.video && (
              <a href="#video" className="tag tag--accent" style={{ textDecoration: 'none' }}>
                <PlayCircle size={13} aria-hidden="true" /> Video
              </a>
            )}
            <span className="tag">Updated {formatDate(f.updated)}</span>
          </div>
        </header>
        <FeatureBody feature={f} platform={platform} setPlatform={setPlatform} />
        <nav className="pager" aria-label="More in this module">
          {prev && (
            <Link to={`/features/${m.id}/${prev.id}`}>
              <small>Previous</small>
              {prev.title}
            </Link>
          )}
          {next && (
            <Link to={`/features/${m.id}/${next.id}`} className="next">
              <small>Next</small>
              {next.title}
            </Link>
          )}
        </nav>
      </article>
      <TableOfContents items={featureSections(f)} />
    </div>
  );
}
