import { useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../../context/ToastContext';
import { saveId } from '../../services/passwordService';
import { copySecret } from '../../platform/vault';

/** Adds an ID number (Aadhaar, PAN, passport...), or shows and changes one. */
export function IdDialog({ item, folders = [], onClose, onDelete }) {
  const toast = useToast();
  const isNew = !item?.id;
  const [form, setForm] = useState(() => ({ name: '', number: '', notes: '', ...item, folderId: item?.folderId || '' }));
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const ready = !!form.name.trim() && !!form.number.trim();

  const save = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await saveId(form);
      toast.success(isNew ? 'ID saved.' : 'Changes saved.');
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };
  const copy = () =>
    copySecret(form.number.trim())
      .then(() => toast.push({ message: 'Copied the number. The clipboard clears in 30 seconds.' }))
      .catch(() => toast.error("Couldn't copy to the clipboard."));

  return (
    <Modal
      title={isNew ? 'Add an ID' : form.name || 'ID'}
      onRequestClose={onClose}
      footer={
        <>
          {!isNew && <Button variant="ghost" icon={Trash2} className="pw-delete" onClick={() => onDelete(item)}>Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="pw-id-form" disabled={!ready || saving}>
            {isNew ? 'Save ID' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="pw-id-form" className="module-form" onSubmit={save} autoComplete="off">
        <Field label="Name">
          <input className="input" value={form.name} maxLength={200} placeholder="Aadhaar" onChange={(e) => set({ name: e.target.value })} data-autofocus={isNew || undefined} />
        </Field>
        <Field label="ID number" addon={form.number.trim() && <IconButton icon={Copy} label="Copy number" onClick={copy} />}>
          <input className="input pw-number" value={form.number} maxLength={200} autoCapitalize="characters" spellCheck={false} onChange={(e) => set({ number: e.target.value })} />
        </Field>
        <Field label="Folder">
          <Select value={form.folderId || ''} onChange={(folderId) => set({ folderId })} options={[{ value: '', label: 'No folder' }, ...folders]} />
        </Field>
        <Field label="Notes">
          <textarea className="input pw-notes" rows={3} value={form.notes} maxLength={10000} placeholder="Name on the card, issue or expiry date" onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}
