import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDuration } from '../lib/format';

/** A tutorial in a list: thumbnail, length, level and a line on what it shows. Opens its watch page. */
export function VideoCard({ video }) {
  return (
    <Link to={`/videos/${video.id}`} className="vcard">
      <div className="vcard__thumb">
        {video.poster ? <img src={video.poster} alt="" loading="lazy" /> : null}
        <div className="vcard__play">
          <span>
            <Play size={22} fill="currentColor" aria-hidden="true" />
          </span>
        </div>
        {video.duration ? <span className="vcard__time">{formatDuration(video.duration)}</span> : null}
      </div>
      <div className="vcard__body">
        <h3>{video.title}</h3>
        <p>{video.description}</p>
        <div className="meta-row" style={{ marginTop: 4 }}>
          <span className="tag">{video.level}</span>
          <span className="tag">{video.platform === 'phone' ? 'Phone' : 'Computer'}</span>
          {!video.file && !video.embed && <span className="tag">Coming soon</span>}
        </div>
      </div>
    </Link>
  );
}
