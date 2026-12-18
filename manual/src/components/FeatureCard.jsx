import { ArrowRight, Monitor, PlayCircle, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Icon } from '../lib/icons';
import { ModuleArt } from './Illustrations';

/** A feature in a grid of cards: opens its documentation page. */
export function FeatureCard({ feature, module }) {
  return (
    <Link to={`/features/${feature.module}/${feature.id}`} className="card">
      {module && (
        <span className="card__icon">
          <Icon name={module.icon} size={20} />
        </span>
      )}
      <h3>{feature.title}</h3>
      <p>{feature.summary}</p>
      <span className="card__foot">
        {feature.platforms?.includes('desktop') && <Monitor size={14} aria-label="On computers" />}
        {feature.platforms?.includes('phone') && <Smartphone size={14} aria-label="On phones" />}
        {feature.video && <PlayCircle size={14} aria-label="Has a video" />}
        <ArrowRight size={14} style={{ marginLeft: 'auto' }} aria-hidden="true" />
      </span>
    </Link>
  );
}

/** A module in a grid of cards: opens its overview. */
export function ModuleCard({ module, count }) {
  return (
    <Link to={`/features/${module.id}`} className="card">
      <span className="card__art">
        <ModuleArt id={module.id} />
      </span>
      <h3>{module.title}</h3>
      <p>{module.summary}</p>
      <span className="card__foot">
        {count} {count === 1 ? 'guide' : 'guides'}
        <ArrowRight size={14} style={{ marginLeft: 'auto' }} aria-hidden="true" />
      </span>
    </Link>
  );
}
