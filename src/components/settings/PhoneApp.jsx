import { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { Panel } from '../ui/misc';
import { Button } from '../ui/Button';
import { useToast } from '../../context/ToastContext';
import { PHONE_APP_URL, downloadPhoneApp } from '../../platform/phoneApp';

export { PHONE_APP_URL };

/** On the computer: a QR code to scan with the phone's camera, and a button to download the Android app here. */
export function PhoneApp() {
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const download = async () => {
    setBusy(true);
    try {
      toast.success(await downloadPhoneApp());
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let live = true;
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(PHONE_APP_URL, { margin: 1, width: 360, errorCorrectionLevel: 'M' }))
      .then((url) => live && setQr(url))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <Panel id="phone-app" title="Get the phone app" icon={Smartphone} tone={2}>
      <div className="phone-app">
        <div className="phone-app__qr" aria-hidden={!qr}>
          {qr ? <img src={qr} alt="QR code that downloads the Onedesk Android app" width="148" height="148" /> : null}
        </div>
        <div className="phone-app__text">
          <p className="settings-row__title">Onedesk for Android</p>
          <p className="hint">
            Scan the code with your phone's camera to download the app, then open the file to install it. Sign in with the same
            email and everything shows up there too.
          </p>
          <Button icon={Download} onClick={download} disabled={busy}>
            {busy ? 'Downloading…' : 'Download the Android app'}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
