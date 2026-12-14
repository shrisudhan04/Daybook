import { ArrowRight, MessageCircleQuestion, Play } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { canStart, countdownLabel, isRunning, meetingDuration, durationLabel, meetingPhase, meetingTitle, questionCounts } from '../../utils/meetings';
import { formatTime, relativeDay } from '../../utils/date';
import { cx, plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { AvatarStack } from './People';

/** The meeting that is on now, or the next one, with the one thing to do about it. */
export function NextMeeting({ meeting: m, onOpen, onRun, className }) {
  const { now, todayKey } = useClock();
  const live = meetingPhase(m, now) === 'live';
  const running = isRunning(m, now);
  const isToday = m.meeting.date === todayKey;
  const counts = questionCounts(m);
  const when = [
    relativeDay(m.meeting.date, todayKey),
    m.meeting.time && formatTime(m.meeting.time),
    durationLabel(meetingDuration(m)),
  ].filter(Boolean);

  return (
    <section className={cx('next-meeting', live && 'is-live', className)} aria-label={live ? 'Meeting happening now' : 'Next meeting'}>
      <p className="next-meeting__count">
        {live && <span className="live-dot" aria-hidden />}
        <mark>{countdownLabel(m, now)}</mark>
      </p>
      <h2 className="next-meeting__title">{meetingTitle(m)}</h2>
      <p className="next-meeting__when">{when.join(' · ')}</p>
      <div className="next-meeting__facts">
        <AvatarStack names={m.meeting.attendees} size="md" />
        <span>
          <MessageCircleQuestion size={14} aria-hidden />
          {counts.total ? `${plural(counts.open, 'question')} to ask` : 'No questions prepared yet'}
        </span>
      </div>
      <div className="next-meeting__actions">
        {(running || (isToday && canStart(m, now))) && (
          <Button variant="primary" icon={Play} onClick={() => onRun(m.id)}>
            {running ? 'Back to the meeting' : 'Start meeting'}
          </Button>
        )}
        <Button variant={isToday || running ? 'ghost' : 'primary'} icon={ArrowRight} onClick={() => onOpen(m.id)}>
          {counts.total ? 'Open' : 'Prepare questions'}
        </Button>
      </div>
    </section>
  );
}
