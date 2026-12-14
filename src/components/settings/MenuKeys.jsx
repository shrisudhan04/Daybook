import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { updateSettings } from '../../services/settingsService';
import { chooseKey, MENU_SHORTCUTS, menuKeys } from '../../utils/shortcuts';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';

/** The key of each side menu item. Click one, then press the key you want. */
export function MenuKeys({ chosen }) {
  const toast = useToast();
  const [waiting, setWaiting] = useState(null); // the id of the item that gets the next key
  const [error, setError] = useState('');
  const keys = menuKeys(chosen);
  const changed = MENU_SHORTCUTS.some((s) => keys[s.id] !== s.key);

  const save = (shortcuts) => updateSettings({ shortcuts }).catch((err) => toast.error(err.message));
  const stop = () => {
    setWaiting(null);
    setError('');
  };
  const onKeyDown = (e, id) => {
    if (waiting !== id || e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation(); // the key is being chosen, not used
    if (e.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    if (e.key === 'Escape') {
      stop();
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) {
      setError('Choose one key, without Ctrl or Alt.');
      return;
    }
    try {
      save(chooseKey(chosen, id, ['Backspace', 'Delete'].includes(e.key) ? '' : e.key));
      stop();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="menu-keys">
      <p className="hint">Click a key to change it, then press a letter or a number. Backspace removes it, Esc keeps it as it was.</p>
      <ul className="menu-keys__list">
        {MENU_SHORTCUTS.map(({ id, label }) => (
          <li key={id}>
            <span>{label}</span>
            <button
              type="button"
              className={cx('menu-keys__key', waiting === id && 'is-waiting')}
              aria-label={waiting === id ? `Press the new key for ${label}` : `Key for ${label}: ${keys[id].toUpperCase() || 'none'}. Change it`}
              onClick={(e) => {
                e.currentTarget.focus();
                setError('');
                setWaiting(waiting === id ? null : id);
              }}
              onKeyDown={(e) => onKeyDown(e, id)}
              onBlur={() => waiting === id && stop()}
            >
              {waiting === id ? 'Press a key' : keys[id] ? <kbd>{keys[id].toUpperCase()}</kbd> : 'No key'}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {changed && (
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => save({})}>
          Back to the standard keys
        </Button>
      )}
    </div>
  );
}
