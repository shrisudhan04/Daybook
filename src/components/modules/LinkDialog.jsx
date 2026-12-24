import { useState } from 'react';
import { FormDialog } from './FormDialog';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { linkAddress } from '../../utils/textLinks';

/** A link in a cell: the words to show and the address they open. `onSave(text, href)`; `onRemove` keeps the words. */
export function LinkDialog({ text, href, onSave, onRemove, onClose }) {
  const [shown, setShown] = useState(text);
  const [address, setAddress] = useState(href.replace(/^mailto:/i, ''));
  const to = linkAddress(address);
  return (
    <FormDialog
      title={href ? 'Change link' : 'Add link'}
      saveLabel={href ? 'Save link' : 'Add link'}
      size="sm"
      ready={!!to}
      onClose={onClose}
      onSave={() => onSave(shown.trim() ? shown : address.trim(), to)}
    >
      <Field label="Link" error={address.trim() && !to ? 'Enter a web address or an email.' : undefined}>
        <input className="input" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={address} placeholder="https://example.com" onChange={(e) => setAddress(e.target.value)} data-autofocus />
      </Field>
      <Field label="Text to show" hint="Only these words are the link. Leave it empty to show the address.">
        <textarea className="input" rows={2} value={shown} onChange={(e) => setShown(e.target.value)} />
      </Field>
      {onRemove && (
        <div>
          <Button
            size="sm"
            onClick={() => {
              onRemove();
              onClose();
            }}
          >
            Remove link
          </Button>
        </div>
      )}
    </FormDialog>
  );
}
