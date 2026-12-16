import { useState } from 'react';
import { Button } from '../components/ui/Button';
import { cancelClaim, resolveClaim } from '../sync/syncService';
import { plural } from '../utils/cx';

/**
 * The first sign-in on a device that already has data from before accounts. It may belong to someone else, so it
 * joins this account only if the person says it's theirs.
 */
export default function ClaimData({ claim }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const run = (fn) => async () => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="sign-in">
      <section className="sign-in__card" aria-labelledby="claim-title">
        <img className="sign-in__logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="48" height="48" />
        <h1 id="claim-title" className="sign-in__title sign-in__title--sm">
          Is this your data?
        </h1>
        <p className="sign-in__lead">
          This device already has {plural(claim.count, 'item')} (tasks, notes, meetings, tables or logins) from before you signed
          in as <strong>{claim.email}</strong>.
        </p>
        {!sure ? (
          <div className="sign-in__choices">
            <Button variant="primary" disabled={busy} onClick={run(() => resolveClaim('keep'))}>
              Yes, add them to my account
            </Button>
            <Button disabled={busy} onClick={() => setSure(true)}>
              No, they aren't mine
            </Button>
            <Button variant="ghost" disabled={busy} onClick={run(cancelClaim)}>
              Cancel and sign out
            </Button>
          </div>
        ) : (
          <div className="sign-in__choices">
            <p className="hint">
              They'll be removed from this device, and only {claim.email}'s data will show. Their owner can't get them back
              unless they signed in before. To keep them, cancel, and have their owner sign in on this device first.
            </p>
            <Button variant="danger" disabled={busy} onClick={run(() => resolveClaim('remove'))}>
              Remove them from this device
            </Button>
            <Button disabled={busy} onClick={() => setSure(false)}>
              Back
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
