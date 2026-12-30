import { useState } from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** What to put the rows under headings by: [{ value, label }], or not at all. */
export function GroupDialog({ options, value, onPick, onClose }) {
  const [by, setBy] = useState(value || options[0]?.value || '');
  return (
    <Modal
      title="Group rows"
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              onPick(by || null);
              onClose();
            }}
          >
            OK
          </Button>
        </>
      }
    >
      <div className="shift-choices" role="radiogroup" aria-label="Group rows by">
        {[...options, { value: '', label: 'No groups' }].map((o) => (
          <label key={o.value} className="shift-choice">
            <input type="radio" name="group" value={o.value} checked={by === o.value} onChange={() => setBy(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      <p className="hint">Only how you see the table on this device. The rows keep their own order, and headings you added show again without groups.</p>
    </Modal>
  );
}
