import { FileQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SearchBar } from '../components/SearchBar';
import { useTitle } from '../lib/useTitle';

export default function NotFound({ what = 'page' }) {
  useTitle('Not found');
  return (
    <div className="page page--wide">
      <div className="empty" style={{ maxWidth: 560, margin: '40px auto' }}>
        <FileQuestion size={40} aria-hidden="true" />
        <h1 style={{ fontSize: 'var(--text-xl)', margin: '6px 0 10px' }}>This {what} isn't in the manual</h1>
        <p>The link may be old, or the {what} may have moved. Search for what you need, or go back to the start.</p>
        <div style={{ margin: '18px 0', textAlign: 'left' }}>
          <SearchBar autoFocus />
        </div>
        <Link className="btn" to="/">Go to the manual's home</Link>
      </div>
    </div>
  );
}
