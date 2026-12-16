import { useState } from 'react';
import { Plus, Users, X } from 'lucide-react';
import { ATTENDEES_MAX } from '../../services/meetingService';
import { initials, personSlot } from '../../utils/meetings';
import { cx } from '../../utils/cx';

/** A person's initials in their own colour. The name is always available as text. */
export function Avatar({ name, size = 'md' }) {
  return (
    <span className={cx('avatar', `avatar--${size}`)} style={{ '--person': `var(--cat-${personSlot(name)})` }} title={name} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ names, max = 4, size = 'sm' }) {
  if (!names?.length) return null;
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="avatar-stack" title={names.join(', ')}>
      {shown.map((n) => (
        <Avatar key={n} name={n} size={size} />
      ))}
      {rest > 0 && (
        <span className={cx('avatar avatar--more', `avatar--${size}`)} aria-hidden>
          +{rest}
        </span>
      )}
      <span className="sr-only">With {names.join(', ')}</span>
    </span>
  );
}

/**
 * Attendees: Enter or comma adds a name, Backspace on an empty field removes the
 * last, and people you meet often can be added with one tap.
 */
export function AttendeeInput({ attendees, people, onChange, quickPicks = 4, placeholder = 'Who is attending?', addLabel = 'Add someone', inputLabel = 'Add an attendee', picksLabel = 'People you meet with' }) {
  const [value, setValue] = useState('');
  const has = (name) => attendees.some((a) => a.toLowerCase() === name.toLowerCase());
  const add = (raw) => {
    const name = raw.trim();
    setValue('');
    if (!name || attendees.length >= ATTENDEES_MAX || has(name)) return;
    onChange([...attendees, name]);
  };
  const others = people.filter((p) => !has(p));
  const picks = others.filter((p) => p.toLowerCase().includes(value.trim().toLowerCase())).slice(0, quickPicks);

  return (
    <div className="attendees">
      <div className="tag-input attendee-input">
        <Users size={14} aria-hidden className="tag-input__icon" />
        {attendees.map((a) => (
          <span key={a} className="person-chip">
            <Avatar name={a} size="xs" />
            {a}
            <button type="button" aria-label={`Remove ${a}`} onClick={() => onChange(attendees.filter((x) => x !== a))}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        <input
          className="tag-input__field"
          value={value}
          onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setValue(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(value);
            } else if (e.key === 'Backspace' && !value && attendees.length) {
              onChange(attendees.slice(0, -1));
            }
          }}
          onBlur={() => value && add(value)}
          placeholder={attendees.length ? addLabel : placeholder}
          aria-label={inputLabel}
        />
      </div>
      {picks.length > 0 && (
        <div className="attendees__picks" role="group" aria-label={picksLabel}>
          {picks.map((p) => (
            // Keep focus in the field, so its half-typed text isn't added as a name first.
            <button key={p} type="button" className="person-pick" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)}>
              <Plus size={12} aria-hidden />
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
