import { Link, useParams } from 'react-router-dom';
import { VideoCard } from '../components/VideoCard';
import { VideoPlayer } from '../components/VideoPlayer';
import { Steps } from '../components/FeatureBody';
import { VIDEO_LIST, featureById, moduleById, videoById } from '../content';
import { useTitle } from '../lib/useTitle';
import NotFound from './NotFound';

export default function VideoPage() {
  const { id } = useParams();
  const v = videoById(id);
  useTitle(v?.title, v?.description);
  if (!v) return <NotFound what="video" />;
  const m = moduleById(v.module);
  const doc = featureById(v.feature);
  const more = VIDEO_LIST.filter((x) => x.module === v.module && x.id !== v.id).slice(0, 3);
  return (
    <div className="page page--wide">
      <article className="article" style={{ maxWidth: 980, margin: '0 auto', width: '100%' }}>
        <nav className="crumbs" aria-label="You are here">
          <Link to="/">Home</Link> › <Link to="/videos">Video tutorials</Link> › {m?.title}
        </nav>
        <header className="page-head">
          <h1>{v.title}</h1>
          <p className="lead">{v.description}</p>
        </header>
        <VideoPlayer id={v.id} />
        {v.chapters?.length > 0 && (
          <section className="section">
            <h2>What the video shows</h2>
            <Steps list={v.chapters} />
          </section>
        )}
        {doc && (
          <p style={{ marginTop: 20 }}>
            The written steps, screenshots and fixes are in the guide{' '}
            <Link to={`/features/${doc.module}/${doc.id}`}>{doc.title}</Link>.
          </p>
        )}
        {more.length > 0 && (
          <section className="section">
            <h2>More on {m?.title}</h2>
            <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              {more.map((x) => (
                <VideoCard key={x.id} video={x} />
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
