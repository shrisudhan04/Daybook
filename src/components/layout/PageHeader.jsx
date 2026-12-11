import { Link } from 'react-router-dom';
import { Settings } from 'lucide-react';

export function PageHeader({ title, subtitle, actions, showSettingsLink = true }) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      <div className="page-header__actions">
        {actions}
        {showSettingsLink && (
          <Link to="/settings" className="icon-btn mobile-only" aria-label="Settings" title="Settings">
            <Settings size={18} aria-hidden />
          </Link>
        )}
      </div>
    </header>
  );
}
