import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/**
 * A form in a dialog that closes once `onSave` has worked, and shows why when it hasn't. Without a `saveLabel` there is
 * nothing to save, only to read or choose; `onBack` goes to the step before.
 */
export function FormDialog({ title, saveLabel, ready, size, danger = false, onSave, onBack, onClose, children }) {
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
          {onBack && (
            <Button className="form-back" disabled={saving} onClick={onBack}>
              Back
            </Button>
          )}
          <Button onClick={onClose}>{saveLabel || !onBack ? 'Cancel' : 'Close'}</Button>
          {saveLabel && (
            <Button variant={danger ? 'danger' : 'primary'} type="submit" form="module-form" disabled={!ready || saving}>
              {saveLabel}
            </Button>
          )}
        </>
      }
    >
      <form id="module-form" className="module-form" onSubmit={submit}>
        {children}
      </form>
    </Modal>
  );
}
