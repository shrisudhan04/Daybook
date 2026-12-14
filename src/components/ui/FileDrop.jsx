import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { cx } from '../../utils/cx';
import { Button } from './Button';

/** A place to drop or choose one file. `name` is the file chosen so far. */
export function FileDrop({ label, icon: Icon, accept, name, hint, choose, busy, error, onFile }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <div className="excel">
      <span className="field__label">{label}</span>
      <div
        className={cx('excel__drop', over && 'is-over')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files[0]);
        }}
      >
        <Icon size={22} aria-hidden />
        <p className="excel__name">{busy ? 'Reading…' : name || hint}</p>
        <Button size="sm" icon={Upload} disabled={busy} onClick={() => input.current.click()}>
          {name ? 'Choose again' : choose}
        </Button>
        <input
          ref={input}
          type="file"
          accept={accept}
          hidden
          onChange={(e) => {
            onFile(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
