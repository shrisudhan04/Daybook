import { Download } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

const megabytes = (bytes) => (bytes ? ` ${(bytes / 1048576).toFixed(1)} MB` : ' small');

/** Offers a new version of the phone app, and shows the download while it runs. */
export function UpdateDialog({ update }) {
  const { latest, status, progress, error, current } = update;
  // While Android's installer is open the buttons stay usable: backing out of it must not strand you.
  const working = status === 'downloading';
  const close = () => !working && update.later();

  return (
    <Modal
      title={`Onedesk ${latest.version} is ready`}
      onRequestClose={close}
      size="sm"
      className="update-dialog"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={working}>
            Later
          </Button>
          <Button variant="primary" icon={Download} onClick={update.install} disabled={working} data-autofocus>
            {status === 'downloading' ? 'Downloading…' : 'Update now'}
          </Button>
        </>
      }
    >
      <p className="hint">
        You have {current}. The download is{megabytes(latest.androidSize)}, and your tasks and notes stay as they are.
      </p>
      {latest.notes && <div className="update-dialog__notes">{latest.notes}</div>}
      {status === 'downloading' && (
        <div
          className="update-dialog__progress"
          role="progressbar"
          aria-label="Downloading the update"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress >= 0 ? progress : undefined}
        >
          <span style={{ width: `${progress >= 0 ? progress : 100}%` }} className={progress < 0 ? 'is-unknown' : undefined} />
        </div>
      )}
      {status === 'installing' && <p className="hint">Android will ask you to confirm. If it asks, allow Onedesk to install apps.</p>}
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
