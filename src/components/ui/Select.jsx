import { useEffect, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cx } from '../../utils/cx';
import { Popup } from './Popup';

/** The rows of a dropdown or suggestion list. */
function Options({ id, options, value, active, onActive, onPick }) {
  const activeRef = useRef(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return options.map((o, i) => (
    <div
      key={o.value}
      id={`${id}-${i}`}
      ref={i === active ? activeRef : undefined}
      role="option"
      aria-selected={o.value === value}
      aria-disabled={o.disabled || undefined}
      className={cx('option', i === active && 'is-active', o.value === value && 'is-selected')}
      onMouseMove={() => !o.disabled && i !== active && onActive(i)}
      onClick={() => !o.disabled && onPick(o)}
    >
      {o.dot && <span className={cx('status-dot', `status--${o.dot}`)} aria-hidden />}
      <span className="option__label" style={o.font ? { fontFamily: o.font } : undefined}>{o.label}</span>
      {o.value === value && <Check size={14} aria-hidden />}
    </div>
  ));
}

/**
 * A dropdown in Onedesk's own style. `options` are { value, label, disabled, dot, font }, where `dot`
 * is the colour of a status and `font` the font the label shows in; `onChange` gets the value. With `placeholder`, it can show a prompt while nothing is chosen.
 */
export function Select({ value, options, onChange, placeholder = '', className, disabled, ...rest }) {
  const id = useId();
  const ref = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const selected = options.findIndex((o) => o.value === value);
  const enabled = (i) => options[i] && !options[i].disabled;

  const show = () => {
    if (disabled) return;
    setActive(enabled(selected) ? selected : options.findIndex((o) => !o.disabled));
    setOpen(true);
  };
  const pick = (o) => {
    setOpen(false);
    if (o && o.value !== value) onChange(o.value);
  };
  /** The next usable row from `from`, going up or down; stays put at the ends. */
  const step = (from, by) => {
    for (let i = from + by; i >= 0 && i < options.length; i += by) if (enabled(i)) return i;
    return from;
  };
  const findTyped = (key) => {
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : '') + key.toLowerCase();
    typed.current = { text, at: now };
    return options.findIndex((o) => !o.disabled && String(o.label).toLowerCase().startsWith(text));
  };

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey) return false;
    if (e.key === 'ArrowDown') setActive(step(active, 1));
    else if (e.key === 'ArrowUp') setActive(step(active, -1));
    else if (e.key === 'Home') setActive(step(-1, 1));
    else if (e.key === 'End') setActive(step(options.length, -1));
    else if (e.key === 'Enter' || (e.key === ' ' && Date.now() - typed.current.at > 700)) pick(options[active]);
    else if (e.key === 'Tab') {
      pick(options[active]);
      return false;
    } else if (e.key.length === 1) {
      const found = findTyped(e.key);
      if (found >= 0) setActive(found);
    } else return false;
    return true;
  };

  return (
    <>
      <button
        {...rest}
        ref={ref}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        className={cx('input select', open && 'is-open', className)}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          show();
        }}
      >
        {options[selected]?.dot && <span className={cx('status-dot', `status--${options[selected].dot}`)} aria-hidden />}
        <span className="select__value" style={options[selected]?.font ? { fontFamily: options[selected].font } : undefined}>{options[selected]?.label ?? placeholder}</span>
      </button>
      {open && (
        <Popup anchor={ref} matchWidth onClose={() => setOpen(false)} onKey={onKey} className="popup--list" role="listbox" id={`${id}-list`}>
          <Options id={id} options={options} value={value} active={active} onActive={setActive} onPick={pick} />
        </Popup>
      )}
    </>
  );
}

const MOST = 8;

/** A text field that suggests earlier values while you type, or with the down arrow. */
export function SuggestInput({ value, onChange, suggestions, onPick, onBlur, onKeyDown, ...rest }) {
  const id = useId();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const text = value.trim().toLowerCase();
  const options = suggestions
    .filter((s) => s.toLowerCase().includes(text) && s.toLowerCase() !== text)
    .slice(0, MOST)
    .map((s) => ({ value: s, label: s }));
  const shown = open && options.length > 0;
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const pick = (o) => {
    close();
    onPick(o.value);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') setActive(Math.min(active + 1, options.length - 1));
    else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, -1));
    else if (e.key === 'Enter' && options[active]) pick(options[active]);
    else return false;
    return true;
  };
  return (
    <>
      <input
        {...rest}
        ref={ref}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? `${id}-list` : undefined}
        aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
        onChange={(e) => {
          setOpen(e.target.value.trim() !== '');
          setActive(-1);
          onChange(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !shown) setOpen(true);
          else onKeyDown?.(e);
        }}
        onBlur={(e) => {
          close();
          onBlur?.(e);
        }}
      />
      {shown && (
        <Popup anchor={ref} modal={false} onClose={close} onKey={onKey} className="popup--list" role="listbox" id={`${id}-list`}>
          <Options id={id} options={options} active={active} onActive={setActive} onPick={pick} />
        </Popup>
      )}
    </>
  );
}
