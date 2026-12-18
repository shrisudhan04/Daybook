import { ArrowRight, Download, FileDown, Monitor, PlayCircle, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ModuleCard } from '../components/FeatureCard';
import { HeroArt, WelcomeArt } from '../components/Illustrations';
import { SearchBar } from '../components/SearchBar';
import { VideoCard } from '../components/VideoCard';
import { FEATURES, GETTING_STARTED, MANUALS, MODULES, POPULAR, RECENT, SITE, VIDEO_LIST, featureById, featuresOf, moduleById } from '../content';
import { formatBytes, formatDate } from '../lib/format';
import { Icon } from '../lib/icons';
import { usePlatform } from '../lib/usePlatform';
import { useTitle } from '../lib/useTitle';

export default function Home() {
  useTitle(null);
  const [, setPlatform] = usePlatform();
  const popular = SITE.popularGuides.map(featureById).filter(Boolean);
  const videos = VIDEO_LIST.filter((v) => v.file).slice(0, 3);
  const manual = (id) => MANUALS.find((m) => m.id === id);
  return (
    <div className="home">
      <section className="hero">
        <div className="hero__inner hero__inner--art">
          <div className="hero__text">
          <div className="hero__logo">
            <img src="/icon-192.png" alt="" width="44" height="44" /> Onedesk {SITE.version} · User Manual
          </div>
          <h1>Learn everything Onedesk can do.</h1>
          <p className="lead">{SITE.intro}</p>
          <SearchBar hero />
          <div className="hero__popular">
            Popular:
            {POPULAR.slice(0, 5).map((p) => (
              <Link key={p} className="chip" to={`/search?q=${encodeURIComponent(p)}`}>
                {p}
              </Link>
            ))}
          </div>
          </div>
          <div className="hero__art">
            <HeroArt />
          </div>
        </div>
      </section>

      <div className="home-grid">
        <section className="home-section" aria-labelledby="welcome">
          <div className="split">
            <div className="card welcome-card">
              <WelcomeArt />
              <h2 id="welcome">Welcome</h2>
              <p style={{ fontSize: 'var(--text-base)' }}>{SITE.welcome}</p>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <Link className="btn" to={`/getting-started/${GETTING_STARTED[0].id}`}>
                  Start here <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link className="btn btn--ghost" to="/features">
                  Browse all {FEATURES.length} guides
                </Link>
                <a className="btn btn--ghost" href="/demo/index.html" target="_blank" rel="noopener">
                  Try the live demo
                </a>
              </div>
            </div>
            <ul className="list-card" aria-label="Getting started">
              {GETTING_STARTED.map((g) => (
                <li key={g.id}>
                  <Link to={`/getting-started/${g.id}`}>
                    <span className="card__icon" style={{ width: 34, height: 34, margin: 0, flex: 'none' }}>
                      <Icon name={g.icon} size={17} />
                    </span>
                    <span>
                      <strong style={{ display: 'block', fontSize: 'var(--text-sm)' }}>{g.title}</strong>
                      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>{g.summary}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="home-section" aria-labelledby="popular">
          <div className="home-section__head">
            <div>
              <h2 id="popular">Popular topics</h2>
              <p>What most people look up first.</p>
            </div>
          </div>
          <ul className="list-card" style={{ columns: 'auto 320px', columnGap: 6 }}>
            {popular.map((f) => (
              <li key={f.id} style={{ breakInside: 'avoid' }}>
                <Link to={`/features/${f.module}/${f.id}`}>
                  <Icon name={moduleById(f.module).icon} size={17} style={{ color: 'var(--accent-text)', flex: 'none' }} />
                  {f.title}
                  <small>{moduleById(f.module).title}</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-section" aria-labelledby="modules">
          <div className="home-section__head">
            <div>
              <h2 id="modules">Features by module</h2>
              <p>Every part of Onedesk, with step-by-step guides.</p>
            </div>
            <Link to="/features" className="text-btn">
              All guides <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="cards">
            {MODULES.map((m) => (
              <ModuleCard key={m.id} module={m} count={featuresOf(m.id).length} />
            ))}
          </div>
        </section>

        <section className="home-section" aria-labelledby="platforms">
          <div className="home-section__head">
            <div>
              <h2 id="platforms">On a computer or on a phone</h2>
              <p>Pick yours: the guides then show the steps for it first. You can switch on any guide.</p>
            </div>
          </div>
          <div className="split">
            <Link className="platform-card" to={`/getting-started/${SITE.desktopStart}`} onClick={() => setPlatform('desktop')}>
              <span className="dl__icon">
                <Monitor size={26} aria-hidden="true" />
              </span>
              <span>
                <strong>Desktop documentation</strong>
                <p>The Windows app and Onedesk in a browser: keyboard shortcuts, right-click menus, the tray and reminder cards.</p>
              </span>
            </Link>
            <Link className="platform-card" to={`/getting-started/${SITE.phoneStart}`} onClick={() => setPlatform('phone')}>
              <span className="dl__icon">
                <Smartphone size={26} aria-hidden="true" />
              </span>
              <span>
                <strong>Mobile documentation</strong>
                <p>The Android app: the bottom bar, long presses and swipes, alarms, the Today widget and filling logins.</p>
              </span>
            </Link>
          </div>
        </section>

        <section className="home-section" aria-labelledby="recent">
          <div className="split">
            <div>
              <div className="home-section__head">
                <h2 id="recent">Recently updated</h2>
              </div>
              <ul className="list-card">
                {RECENT.map((f) => (
                  <li key={f.id}>
                    <Link to={`/features/${f.module}/${f.id}`}>
                      {f.title}
                      <small>{formatDate(f.updated)}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="home-section__head">
                <h2>Download the manuals</h2>
                <Link to="/downloads" className="text-btn">
                  Download center <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
              <ul className="list-card">
                {[
                  ['desktop-manual', 'Desktop manual', Monitor],
                  ['phone-manual', 'Mobile manual', Smartphone],
                ].map(([id, label, I]) => {
                  const m = manual(id);
                  return (
                    <li key={id}>
                      {m?.file ? (
                        <a href={m.file} download={m.fileName}>
                          <I size={18} aria-hidden="true" style={{ color: 'var(--accent-text)' }} /> {label} (PDF)
                          <small>
                            <FileDown size={13} aria-hidden="true" /> {formatBytes(m.size)}
                          </small>
                        </a>
                      ) : (
                        <Link to="/downloads">
                          <I size={18} aria-hidden="true" /> {label} (PDF)
                        </Link>
                      )}
                    </li>
                  );
                })}
                <li>
                  <Link to="/downloads#guides">
                    <Download size={18} aria-hidden="true" style={{ color: 'var(--accent-text)' }} /> A guide for each feature
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {videos.length > 0 && (
          <section className="home-section" aria-labelledby="videos">
            <div className="home-section__head">
              <div>
                <h2 id="videos">Video tutorials</h2>
                <p>Short recordings of Onedesk being used, with captions.</p>
              </div>
              <Link to="/videos" className="text-btn">
                <PlayCircle size={15} aria-hidden="true" /> All {VIDEO_LIST.filter((v) => v.file).length} videos
              </Link>
            </div>
            <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
              {videos.map((v) => (
                <VideoCard key={v.id} video={v} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
