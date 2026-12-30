import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { cx, newId } from '../utils/cx';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (toast) => {
      const id = newId();
      const item = { id, tone: 'default', duration: 4500, ...toast };
      setToasts((list) => [...list.slice(-3), item]);
      if (item.duration) timers.current.set(id, setTimeout(() => dismiss(id), item.duration));
      return id;
    },
    [dismiss],
  );

  const api = useMemo(
    () => ({
      push,
      dismiss,
      success: (message, opts) => push({ message, tone: 'success', ...opts }),
      error: (message, opts) => push({ message, tone: 'error', duration: 7000, ...opts }),
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cx('toast', `toast--${t.tone}`)}>
            {t.tone === 'error' ? <CircleAlert size={16} aria-hidden /> : t.tone === 'success' ? <CircleCheck size={16} aria-hidden /> : null}
            <span className="toast__message">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            {t.other && (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  t.other.onClick();
                  dismiss(t.id);
                }}
              >
                {t.other.label}
              </button>
            )}
            <button type="button" className="toast__close" aria-label="Dismiss message" onClick={() => dismiss(t.id)}>
              <X size={14} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
