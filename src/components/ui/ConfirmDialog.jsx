import { Modal } from './Modal';
import { Button } from './Button';

export function ConfirmDialog({ title, message, confirmLabel, tone = 'danger', onConfirm, onCancel, busy }) {
  return (
    <Modal
      title={title}
      size="sm"
      onRequestClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy} data-autofocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="confirm__message">{message}</p>
    </Modal>
  );
}
