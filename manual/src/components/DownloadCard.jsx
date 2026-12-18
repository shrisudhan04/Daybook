import { Download, FileDown } from 'lucide-react';
import { formatBytes, formatDate } from '../lib/format';

/** A PDF in the Download Center, with its size, format and date, or a plain note when it hasn't been made. */
export function DownloadCard({ manual, icon: I = FileDown }) {
  return (
    <article className="dl">
      <span className="dl__icon">
        <I size={26} aria-hidden="true" />
      </span>
      <div className="dl__body">
        <h3>{manual.title}</h3>
        <p>{manual.description}</p>
        {manual.file ? (
          <>
            <div className="meta-row" style={{ margin: '0 0 12px' }}>
              <span className="tag">PDF</span>
              <span className="tag">{formatBytes(manual.size)}</span>
              {manual.pages ? <span className="tag">{manual.pages} pages</span> : null}
              <span className="tag">Updated {formatDate(manual.updated)}</span>
            </div>
            <div className="btn-row">
              <a className="btn" href={manual.file} download={manual.fileName}>
                <Download size={17} aria-hidden="true" /> Download {manual.short || 'PDF'}
              </a>
              <a className="btn btn--ghost" href={manual.file} target="_blank" rel="noreferrer">
                Open in the browser
              </a>
            </div>
          </>
        ) : (
          <p className="missing">This PDF hasn't been made yet. Run "npm run pdf" in the manual folder to make it.</p>
        )}
      </div>
    </article>
  );
}
