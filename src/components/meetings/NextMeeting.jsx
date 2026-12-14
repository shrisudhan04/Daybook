import { ArrowRight, Play } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import {
  canStart, countdownLabel, durationLabel, isRunning, meetingDuration, meetingPhase, meetingTitle, questionCounts,
} from '../../utils/meetings';
import { formatTime, relativeDay } from '../../utils/date';
import { plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { AvatarStack } from './People';

/** A strip with the meeting that is on now, or the next one. */
export function NextMeeting({ meeting: m, onOpen, onRun }) {
  const { now, todayKey } = useClock();
  const live = meetingPhase(m, now) === 'live';
  const running = isRunning(m, now);
  const counts = questionCounts(m);
  const facts = [
    relativeDay(m.meeting.date, todayKey),
    m.meeting.time && formatTime(m.meeting.time),
    durationLabel(meetingDuration(m)),
    counts.open > 0 && `${plural(counts.open, 'question')} to ask`,
  ].filter(Boolean);

  return (
    <section className="next-meeting" aria-label={live ? 'Meeting happening now' : 'Next meeting'}>
      <p className="next-meeting__count">
        {live && <span className="live-dot" aria-hidden />}
        <mark>{countdownLabel(m, now)}</mark>
      </p>
      <div className="next-meeting__text">
        <h2 className="next-meeting__title">{meetingTitle(m)}</h2>
        <p className="next-meeting__when">{facts.join(' · ')}</p>
      </div>
      <AvatarStack names={m.meeting.attendees} />
      <div className="next-meeting__actions">
        <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => onOpen(m.id)}>
          Open
        </Button>
        {(running || (m.meeting.date === todayKey && canStart(m, now))) && (
          <Button variant="primary" size="sm" icon={Play} onClick={() => onRun(m.id)}>
            {running ? 'Back to the meeting' : 'Start meeting'}
          </Button>
        )}
      </div>
    </section>
  );
}
