import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** A form in a dialog that closes once `onSave` has worked, and shows why when it hasn't. */
export function FormDialog({ title, saveLabel, ready, size, danger = false, onSave, onClose, children }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await onSave();
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };
  return (
    <Modal
      title={title}
      size={size}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} type="submit" form="module-form" disabled={!ready || saving}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <form id="module-form" className="module-form" onSubmit={submit}>
        {children}
      </form>
    </Modal>
  );
}
