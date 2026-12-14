import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import { CalendarPlus, MessageCircleQuestion, Pin, Plus, Search, SearchX, Users, X } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { PageHeader } from '../components/layout/PageHeader';
import { LooseEnds } from '../components/meetings/LooseEnds';
import { MeetingEditor, meetingWhen } from '../components/meetings/MeetingEditor';
import { NewMeetingDialog } from '../components/meetings/NewMeetingDialog';
import { NextMeeting } from '../components/meetings/NextMeeting';
import { AvatarStack } from '../components/meetings/People';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { Segmented } from '../components/ui/Segmented';
import {
  countdownLabel, dayNumber, frequentPeople, groupMeetings, matchesMeeting, meetingPhase, meetingTitle, nextMeeting,
  openQuestionsByMeeting, questionCounts,
} from '../utils/meetings';
import { fromDayKey } from '../utils/date';
import { cx, plural } from '../utils/cx';

export default function Meetings() {
  const { meetings, loading } = usePlanner();
  const { now, todayKey } = useClock();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const focusQuestionId = params.get('q');

  const [query, setQuery] = useState('');
  const [view, setView] = useState('all');
  const [creating, setCreating] = useState(false);

  const matching = useMemo(() => meetings.filter((m) => matchesMeeting(m, query)), [meetings, query]);
  const { upcoming, past } = useMemo(() => groupMeetings(matching, now), [matching, now]);
  const next = useMemo(() => nextMeeting(meetings, now), [meetings, now]);
  const openGroups = useMemo(() => openQuestionsByMeeting(matching), [matching]);
  const openTotal = useMemo(
    () => openQuestionsByMeeting(meetings).reduce((n, g) => n + g.questions.length, 0),
    [meetings],
  );

  const selected = meetings.find((m) => m.id === selectedId);
  const select = (id, questionId) => setParams(id ? { id, ...(questionId ? { q: questionId } : {}) } : {}, { replace: !id });

  // The full-screen view has its own address, so Back leaves it and a reload returns to it.
  const run = (id) => (id ? setParams({ id, run: '1' }) : setParams({ id: selectedId }, { replace: true }));
  const newMeeting = () => setCreating(true);

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const renderItem = (m) => {
    const c = questionCounts(m);
    const phase = meetingPhase(m, now);
    const date = m.meeting.date;
    return (
      <li key={m.id}>
        <button
          type="button"
          className={cx('note-item meeting-item', `meeting-item--${phase}`, m.id === selectedId && 'is-selected')}
          onClick={() => select(m.id)}
          aria-current={m.id === selectedId ? 'true' : undefined}
        >
          <span className={cx('date-tile', date === todayKey && 'is-today')} aria-hidden>
            <span>{date ? format(fromDayKey(date), 'MMM') : ''}</span>
            <strong>{dayNumber(date)}</strong>
          </span>
          <span className="meeting-item__body">
            <span className="note-item__title">
              {m.pinned && <Pin size={12} aria-label="Pinned" />}
              {meetingTitle(m)}
            </span>
            <span className="meeting-item__when">
              {phase === 'live' && <span className="live-dot" aria-hidden />}
              {phase === 'done' ? meetingWhen(m, todayKey) : countdownLabel(m, now)}
            </span>
            <span className="meeting-item__foot">
              <AvatarStack names={m.meeting.attendees} max={4} />
              {c.total > 0 && (
                <span className={cx('chip', c.open ? 'chip--warning' : 'chip--success')}>
                  {c.open ? `${c.open} open` : c.carried ? 'Moved on' : 'All answered'}
                </span>
              )}
            </span>
          </span>
        </button>
      </li>
    );
  };

  const renderGroups = (list) =>
    list.map((g) => (
      <section key={g.label} className="meeting-group">
        <h3 className="task-group__label">{g.label}</h3>
        <ul className="note-items">{g.meetings.map(renderItem)}</ul>
      </section>
    ));

  const groups = view === 'upcoming' ? upcoming : view === 'past' ? past : [...upcoming, ...past];
  const nothing = view === 'questions' ? openGroups.length === 0 : groups.length === 0;

  return (
    <div className={cx('page page--notes page--meetings', selectedId && 'has-selection')}>
      <PageHeader
        title="Meetings"
        subtitle={
          meetings.length
            ? `${plural(meetings.length, 'meeting')}${openTotal ? `, ${plural(openTotal, 'open question')}` : ''}`
            : 'Questions to raise, the answers you got, and the minutes'
        }
        actions={
          <Button variant="primary" icon={Plus} onClick={newMeeting}>
            New meeting
          </Button>
        }
      />

      {meetings.length === 0 && !selectedId ? (
        <div className="notes-empty-canvas">
          <EmptyState
            icon={Users}
            title="No meetings yet"
            action={
              <Button variant="primary" icon={Plus} onClick={newMeeting}>
                Add your first meeting
              </Button>
            }
          >
            List the questions you want to discuss before a meeting, write the answers in as you get them, and carry
            anything unanswered to the next one.
          </EmptyState>
        </div>
      ) : (
        <div className="notes-layout">
          <aside className="notes-list" aria-label="Meetings list">
            <div className="notes-search">
              <Search size={16} aria-hidden />
              <input
                className="input input--bare"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search meetings, people, questions"
                aria-label="Search meetings"
              />
              {query && (
                <button type="button" className="notes-search__clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>

            <Segmented
              size="sm"
              label="Which meetings"
              value={view}
              onChange={setView}
              options={[
                { value: 'all', label: 'All' },
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'past', label: 'Past' },
                { value: 'questions', label: 'Open questions', count: openTotal || null },
              ]}
            />

            {nothing ? (
              <EmptyState
                icon={view === 'questions' && !query ? MessageCircleQuestion : SearchX}
                title={
                  query
                    ? 'Nothing matches'
                    : view === 'questions'
                      ? 'No open questions'
                      : view === 'upcoming'
                        ? 'No upcoming meetings'
                        : 'No past meetings'
                }
                compact
                action={query && <Button size="sm" onClick={() => setQuery('')}>Clear search</Button>}
              >
                {view === 'questions' && !query ? 'Every question has an answer.' : 'Try another word or view.'}
              </EmptyState>
            ) : (
              <div className="notes-list__scroll">
                {view === 'questions' ? (
                  openGroups.map(({ meeting: m, questions }) => (
                    <section key={m.id} className="open-group">
                      <button type="button" className="open-group__head" onClick={() => select(m.id)}>
                        <span>{meetingTitle(m)}</span>
                        <span className="open-group__when">{meetingWhen(m, todayKey)}</span>
                      </button>
                      <ul className="open-group__list">
                        {questions.map((q) => (
                          <li key={q.id}>
                            <button
                              type="button"
                              className={cx('open-question', selectedId === m.id && focusQuestionId === q.id && 'is-selected')}
                              onClick={() => select(m.id, q.id)}
                            >
                              {q.text || 'Untitled question'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))
                ) : view === 'all' ? (
                  <>
                    {next && !query && <NextMeeting className="narrow-only" meeting={next} onOpen={select} onRun={run} />}
                    {renderGroups(groups)}
                  </>
                ) : (
                  renderGroups(groups)
                )}
              </div>
            )}
          </aside>

          <section className="note-pane">
            {selected ? (
              <MeetingEditor
                key={selected.id}
                meeting={selected}
                meetings={meetings}
                focusQuestionId={focusQuestionId}
                running={params.get('run') === '1'}
                onRun={run}
                onClose={() => select(null)}
                onOpenMeeting={(id) => select(id)}
              />
            ) : selectedId ? (
              <EmptyState
                icon={SearchX}
                title="This meeting isn't available"
                action={<Button onClick={() => select(null)}>Back to meetings</Button>}
              >
                It may have been moved to the trash. You can restore it from Settings.
              </EmptyState>
            ) : (
              <div className="meeting-overview">
                {next ? (
                  <NextMeeting meeting={next} onOpen={select} onRun={run} />
                ) : (
                  <EmptyState
                    icon={CalendarPlus}
                    title="Nothing coming up"
                    compact
                    action={
                      <Button variant="primary" icon={Plus} onClick={newMeeting}>
                        New meeting
                      </Button>
                    }
                  >
                    Plan the next one and list what you want to ask.
                  </EmptyState>
                )}
                <LooseEnds meetings={meetings} onOpen={select} />
              </div>
            )}
          </section>
        </div>
      )}

      {creating && (
        <NewMeetingDialog
          people={frequentPeople(meetings)}
          onClose={() => setCreating(false)}
          onCreated={(m) => {
            setCreating(false);
            select(m.id);
          }}
        />
      )}
    </div>
  );
}
