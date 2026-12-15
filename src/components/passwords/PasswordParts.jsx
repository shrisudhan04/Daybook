import { useState } from 'react';
import { Copy, Download, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { useToast } from '../../context/ToastContext';
import { GENERATOR_DEFAULTS, makePassword, passwordStrength } from '../../utils/passwords';
import { copySecret } from '../../platform/vault';
import { saveFile } from '../../platform/files';
import { cx } from '../../utils/cx';

/** A password box with a show/hide button. */
export function PasswordInput({ value, onChange, shown: startShown = false, className, ...rest }) {
  const [shown, setShown] = useState(startShown);
  return (
    <span className={cx('pw-input', className)}>
      <input
        className="input"
        type={shown ? 'text' : 'password'}
        value={value}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
      <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)} />
    </span>
  );
}

/** How strong a password is, as a bar and a word. */
export function StrengthBar({ password }) {
  const { score, label } = passwordStrength(password);
  if (!password) return null;
  return (
    <div className={`pw-strength pw-strength--${score}`} aria-live="polite">
      <span className="pw-strength__track">
        <span className="pw-strength__fill" style={{ width: `${(score + 1) * 20}%` }} />
      </span>
      <span className="pw-strength__label">{label}</span>
    </div>
  );
}

const KINDS = [
  ['upper', 'A-Z'],
  ['lower', 'a-z'],
  ['digits', '0-9'],
  ['symbols', '!@#'],
];

/** Makes a random password; "Use this" puts it in the box. */
export function Generator({ onUse }) {
  const [options, setOptions] = useState(GENERATOR_DEFAULTS);
  const [made, setMade] = useState(() => makePassword(GENERATOR_DEFAULTS));
  const change = (patch) => {
    const next = { ...options, ...patch };
    if (!KINDS.some(([k]) => next[k])) return; // at least one kind stays on
    setOptions(next);
    setMade(makePassword(next));
  };
  return (
    <div className="pw-generator">
      <div className="pw-generator__made">
        <code>{made}</code>
        <IconButton icon={RefreshCw} label="Make another" onClick={() => setMade(makePassword(options))} />
      </div>
      <label className="pw-generator__length">
        <span>Length {options.length}</span>
        <input type="range" min={8} max={64} step={1} value={options.length} onChange={(e) => change({ length: Number(e.target.value) })} />
      </label>
      <div className="pw-generator__kinds">
        {KINDS.map(([k, text]) => (
          <label key={k} className="pw-check">
            <input type="checkbox" checked={options[k]} onChange={(e) => change({ [k]: e.target.checked })} />
            <span>{text}</span>
          </label>
        ))}
      </div>
      <Button size="sm" variant="primary" onClick={() => onUse(made)}>
        Use this password
      </Button>
    </div>
  );
}

/** Shows the recovery key once. Closes only after you say it's kept somewhere safe. */
export function RecoveryKeyDialog({ recoveryKey, onDone }) {
  const toast = useToast();
  const [kept, setKept] = useState(false);
  const copy = () =>
    copySecret(recoveryKey, { clearAfterMs: 60000 })
      .then(() => toast.success('Copied. Paste it somewhere safe; the clipboard clears in a minute.'))
      .catch(() => toast.error("Couldn't copy to the clipboard."));
  const save = () =>
    saveFile(
      new Blob([`Onedesk Passwords recovery key\n\n${recoveryKey}\n\nKeep this file somewhere safe and private. With it you can set a new master password if you forget yours.\n`], { type: 'text/plain' }),
      'Onedesk recovery key.txt',
    ).catch((err) => toast.error(err.message));
  return (
    <Modal
      title="Your recovery key"
      onRequestClose={() => {}}
      footer={
        <Button variant="primary" disabled={!kept} onClick={onDone}>
          Done
        </Button>
      }
    >
      <p className="hint pw-dialog-text">
        If you forget your master password, this key is the only way back into your passwords. Write it down or save it
        somewhere safe and private. It won't be shown again.
      </p>
      <p className="pw-recovery-key">{recoveryKey}</p>
      <div className="pw-recovery-actions">
        <Button size="sm" icon={Copy} onClick={copy}>
          Copy
        </Button>
        <Button size="sm" icon={Download} onClick={save}>
          Save as a file
        </Button>
      </div>
      <label className="pw-check pw-check--block">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} />
        <span>I've kept my recovery key somewhere safe</span>
      </label>
    </Modal>
  );
}

/** A small dialog that asks for one or two passwords and runs `onSave`; errors show inside it. */
export function AskDialog({ title, saveLabel, fields, intro, onSave, onClose, danger }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, ''])));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = fields.every((f) => f.optional || values[f.name]);
  const submit = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(values);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} type="submit" form="pw-ask-form" disabled={!ready || busy}>
            {busy ? 'Working…' : saveLabel}
          </Button>
        </>
      }
    >
      <form id="pw-ask-form" className="module-form" onSubmit={submit}>
        {intro && <p className="hint pw-dialog-text">{intro}</p>}
        {fields.map((f, i) => (
          <Field key={f.name} label={f.label} hint={f.hint} error={i === fields.length - 1 ? error : undefined}>
            {f.plain ? (
              <input className="input" value={values[f.name]} autoCapitalize="characters" spellCheck={false} placeholder={f.placeholder} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} data-autofocus={i === 0 || undefined} />
            ) : (
              <PasswordInput
                value={values[f.name]}
                autoComplete={f.newPassword ? 'new-password' : 'current-password'}
                onChange={(v) => setValues({ ...values, [f.name]: v })}
                data-autofocus={i === 0 || undefined}
              />
            )}
          </Field>
        ))}
        {fields.some((f) => f.newPassword) && <StrengthBar password={values[fields.find((f) => f.newPassword).name]} />}
      </form>
    </Modal>
  );
}
