import { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { alarmSounds, playAlarmSample, setAlarmSound, stopAlarmSample } from '../../platform/alerts';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';

const SAMPLE_MS = 6000;

/** Chooses the sound alarms ring with on this device, and plays a few seconds of it. */
export function AlarmSound() {
  const toast = useToast();
  const [list, setList] = useState({ sounds: [], current: '' });
  const [startedAt, setStartedAt] = useState(0); // 0 while nothing plays

  const stop = () => {
    stopAlarmSample().catch(() => {});
    setStartedAt(0);
  };

  useEffect(() => {
    alarmSounds().then(setList).catch((err) => toast.error(`Couldn't list the alarm sounds: ${err.message}`));
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      stop();
    };
  }, [toast]);

  useEffect(() => {
    if (!startedAt) return undefined;
    const id = setTimeout(stop, SAMPLE_MS);
    return () => clearTimeout(id);
  }, [startedAt]);

  const play = async (id) => {
    try {
      await playAlarmSample(id);
      setStartedAt(Date.now());
    } catch (err) {
      toast.error(`Couldn't play that sound: ${err.message}`);
    }
  };

  const choose = async (id) => {
    try {
      await setAlarmSound(id);
      setList((l) => ({ ...l, current: id }));
    } catch (err) {
      toast.error(`Couldn't change the alarm sound: ${err.message}`);
      return;
    }
    await play(id);
  };

  return (
    <Field
      label="Alarm sound"
      hint="For reminders with Ring as an alarm on. Only for this device."
      addon={
        <Button icon={startedAt ? Square : Play} onClick={() => (startedAt ? stop() : play(list.current))}>
          {startedAt ? 'Stop' : 'Play'}
        </Button>
      }
    >
      <Select value={list.current} onChange={choose} options={list.sounds.map((s) => ({ value: s.id, label: s.title }))} />
    </Field>
  );
}
