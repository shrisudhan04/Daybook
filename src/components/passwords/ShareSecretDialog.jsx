import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { FormDialog } from '../modules/FormDialog';
import { shareText } from '../../platform/files';

/**
 * Share for a login or an ID: you tick what goes along, then the phone's or Windows' Share window
 * opens with it as text. The password, number and notes are off until ticked: whatever is shared
 * leaves Onedesk unscrambled, in the chat or email it goes to.
 */
export function ShareSecretDialog({ item, kind, onClose }) {
  const parts =
    kind === 'id'
      ? [
          ['number', 'Number', item.number, false],
          ['notes', 'Notes', item.notes, false],
        ]
      : [
          ['url', 'Website', item.url, true],
          ['username', 'Username', item.username, true],
          ['password', 'Password', item.password, false],
          ['notes', 'Notes', item.notes, false],
        ];
  const there = parts.filter(([, , value]) => value);
  const [chosen, setChosen] = useState(() => new Set(there.filter(([, , , on]) => on).map(([k]) => k)));
  const toggle = (k) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const secretChosen = chosen.has('password') || chosen.has('number') || chosen.has('notes');

  const share = async () => {
    const lines = [item.name, ...there.filter(([k]) => chosen.has(k)).map(([, label, value]) => `${label}: ${value}`)];
    await shareText(lines.join('\n'), item.name);
  };

  return (
    <FormDialog title={`Share ${item.name}`} saveLabel="Share" ready onSave={share} onClose={onClose} size="sm">
      <p className="hint pw-dialog-text">Choose what to send. It goes as plain text to the app you pick next.</p>
      {there.length ? (
        <div className="pw-share-parts">
          {there.map(([k, label]) => (
            <label key={k} className="pw-check pw-check--block">
              <input type="checkbox" checked={chosen.has(k)} onChange={() => toggle(k)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="hint pw-dialog-text">Only the name is filled in, so only the name goes.</p>
      )}
      {secretChosen && (
        <p className="hint pw-share-warning">
          <TriangleAlert size={14} aria-hidden /> Anyone who can read that chat or email can use it. Send it only to someone you trust.
        </p>
      )}
    </FormDialog>
  );
}
