import { useState } from 'react';
import { Copy, ExternalLink, Trash2, WandSparkles } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../../context/ToastContext';
import { saveLogin } from '../../services/passwordService';
import { siteLink, siteName } from '../../utils/passwords';
import { copySecret, copyText } from '../../platform/vault';
import { Generator, PasswordInput, StrengthBar } from './PasswordParts';

/** Adds a login, or shows and changes one. */
export function LoginDialog({ login, folders = [], onClose, onDelete }) {
  const toast = useToast();
  const isNew = !login?.id;
  const [form, setForm] = useState(() => ({ name: '', url: '', username: '', password: '', notes: '', ...login, folderId: login?.folderId || '' }));
  const [making, setMaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const ready = !!(form.name.trim() || form.url.trim()) && !!(form.password || form.username.trim());

  const save = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await saveLogin({ ...form, name: form.name.trim() || siteName(form.url) });
      toast.success(isNew ? 'Login saved.' : 'Changes saved.');
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };
  const copy = (text, secret) =>
    (secret ? copySecret(text) : copyText(text))
      .then(() => toast.push({ message: secret ? 'Copied the password. The clipboard clears in 30 seconds.' : 'Copied.' }))
      .catch(() => toast.error("Couldn't copy to the clipboard."));

  return (
    <Modal
      title={isNew ? 'Add a login' : form.name || 'Login'}
      onRequestClose={onClose}
      footer={
        <>
          {!isNew && <Button variant="ghost" icon={Trash2} className="pw-delete" onClick={() => onDelete(login)}>Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="pw-login-form" disabled={!ready || saving}>
            {isNew ? 'Save login' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="pw-login-form" className="module-form" onSubmit={save} autoComplete="off">
        <Field label="Name">
          <input className="input" value={form.name} maxLength={200} placeholder="Gmail" onChange={(e) => set({ name: e.target.value })} data-autofocus={isNew || undefined} />
        </Field>
        <Field
          label="Website"
          addon={form.url.trim() && <a className="icon-btn" href={siteLink(form.url)} target="_blank" rel="noopener noreferrer" aria-label="Open website" title="Open website"><ExternalLink size={16} aria-hidden /></a>}
        >
          <input className="input" value={form.url} inputMode="url" maxLength={2000} placeholder="mail.google.com" autoCapitalize="off" spellCheck={false} onChange={(e) => set({ url: e.target.value })} />
        </Field>
        <Field label="Username or email" addon={form.username && <IconButton icon={Copy} label="Copy username" onClick={() => copy(form.username, false)} />}>
          <input className="input" value={form.username} maxLength={500} autoCapitalize="off" spellCheck={false} onChange={(e) => set({ username: e.target.value })} />
        </Field>
        <Field
          label="Password"
          addon={
            <>
              {form.password && <IconButton icon={Copy} label="Copy password" onClick={() => copy(form.password, true)} />}
              <IconButton icon={WandSparkles} label="Make a password" active={making} onClick={() => setMaking(!making)} />
            </>
          }
        >
          <PasswordInput value={form.password} shown={isNew} autoComplete="new-password" maxLength={1000} onChange={(password) => set({ password })} />
        </Field>
        <StrengthBar password={form.password} />
        {making && (
          <Generator
            onUse={(password) => {
              set({ password });
              setMaking(false);
            }}
          />
        )}
        <Field label="Folder">
          <Select value={form.folderId || ''} onChange={(folderId) => set({ folderId })} options={[{ value: '', label: 'No folder' }, ...folders]} />
        </Field>
        <Field label="Notes">
          <textarea className="input pw-notes" rows={3} value={form.notes} maxLength={10000} placeholder="Recovery codes, PIN, security questions" onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}
