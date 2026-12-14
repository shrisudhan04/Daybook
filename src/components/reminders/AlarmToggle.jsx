import { BellRing } from 'lucide-react';
import { platform } from '../../platform/alerts';

const HINT =
  platform === 'android'
    ? 'Rings with your alarm sound until you stop or snooze it, even on the lock screen.'
    : platform === 'electron'
      ? 'Rings on this computer until you dismiss it.'
      : 'Rings like an alarm in the Android and Windows apps. Here it shows as a normal reminder.';

/** Ring like an alarm clock, or show an ordinary notification. */
export function AlarmToggle({ on, onChange }) {
  return (
    <div className="alarm-toggle">
      <BellRing size={16} aria-hidden />
      <span className="alarm-toggle__text">
        <span className="alarm-toggle__title" id="alarm-label">Ring as an alarm</span>
        <span className="hint">{HINT}</span>
      </span>
      <button type="button" role="switch" className="switch" aria-checked={on} aria-labelledby="alarm-label" onClick={() => onChange(!on)}>
        <span className="switch__thumb" />
      </button>
    </div>
  );
}
