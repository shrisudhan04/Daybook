import { useId, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { LIMITS } from '../../utils/validation';

/** Tag chips. Enter or comma adds, Backspace on an empty field removes the last one. */
export function TagInput({ tags, onChange, suggestions = [] }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const listId = useId();

  const add = (raw) => {
    const tag = raw.trim().replace(/^#/, '');
    if (!tag) return;
    if (tag.length > LIMITS.tagLength) return setError(`Tags can be up to ${LIMITS.tagLength} characters.`);
    if (tags.length >= LIMITS.tags) return setError(`A note can have up to ${LIMITS.tags} tags.`);
    if (tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return setValue('');
    onChange([...tags, tag]);
    setValue('');
    setError('');
    return undefined;
  };

  return (
    <div className="tag-input">
      <Tag size={14} aria-hidden className="tag-input__icon" />
      {tags.map((t) => (
        <span key={t} className="tag">
          #{t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
      <input
        className="tag-input__field"
        value={value}
        list={listId}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(',')) add(v.slice(0, -1));
          else {
            setValue(v);
            setError('');
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(value);
          } else if (e.key === 'Backspace' && !value && tags.length) {
            onChange(tags.slice(0, -1));
          }
        }}
        onBlur={() => value && add(value)}
        placeholder={tags.length ? 'Add tag' : 'Add tags'}
        aria-label="Add a tag"
      />
      <datalist id={listId}>
        {suggestions
          .filter((s) => !tags.includes(s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
      {error && <p className="field__error tag-input__error">{error}</p>}
    </div>
  );
}
