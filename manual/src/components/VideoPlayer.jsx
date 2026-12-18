import { FileText, VideoOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { featureById, videoById } from '../content';
import { formatDuration } from '../lib/format';

/**
 * A recorded tutorial: the browser's own player (play, pause, seek, volume, full screen) for a video file, or the
 * host's player for one kept elsewhere (`embed`). Says so plainly when the recording isn't there.
 */
export function VideoPlayer({ id, showDoc = true }) {
  const video = videoById(id);
  if (!video || (!video.file && !video.embed)) {
    return (
      <div className="missing" role="note">
        <VideoOff size={18} aria-hidden="true" /> The video for this isn't available yet. The written steps cover everything it shows.
      </div>
    );
  }
  const doc = video.feature && featureById(video.feature);
  return (
    <figure className={`video video--${video.platform || 'desktop'}`} id={`video-${video.id}`}>
      <div className="video__frame">
        {video.embed ? (
          <iframe src={video.embed} title={video.title} loading="lazy" allow="fullscreen; picture-in-picture" allowFullScreen />
        ) : (
          <video controls preload="metadata" playsInline poster={video.poster} width={video.width} height={video.height} aria-label={video.title}>
            <source src={video.file} type={video.type || 'video/webm'} />
            <p>
              This browser can't play the video. <a href={video.file} download>Download it</a> to watch it in another player.
            </p>
          </video>
        )}
      </div>
      <figcaption>
        <strong>{video.title}</strong>
        {video.duration ? <span className="tag">{formatDuration(video.duration)}</span> : null}
        {video.level && <span className="tag">{video.level}</span>}
        <span className="tag">{video.platform === 'phone' ? 'Phone' : 'Computer'}</span>
        {showDoc && doc && (
          <Link to={`/features/${doc.module}/${doc.id}`} className="chip">
            <FileText size={14} aria-hidden="true" /> Read the steps
          </Link>
        )}
      </figcaption>
    </figure>
  );
}
