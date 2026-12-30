import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Copy, FileUp, History, LayoutTemplate, MessageCircleQuestion, Pin, Plus, Search, SearchX, Users, X } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useNewKey } from '../hooks/useNewKey';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { MeetingEditor, meetingWhen } from '../components/meetings/MeetingEditor';
import { NewMeetingDialog } from '../components/meetings/NewMeetingDialog';
import { NextMeeting } from '../components/meetings/NextMeeting';
import { OpenQuestion } from '../components/meetings/OpenQuestion';
import { Avatar } from '../components/meetings/People';
import { WordImportDialog } from '../components/meetings/WordImportDialog';
import { Button, IconButton } from '../components/ui/Button';
import { ActionsMenu } from '../components/ui/ActionsMenu';
import { EmptyState, SectionBadge } from '../components/ui/misc';
import { Segmented } from '../components/ui/Segmented';
import { createMeeting } from '../services/meetingService';
import {
  groupsWaitingFor, knownPeople, matchesMeeting, meetingTitle, nextMeeting, openQuestionsByMeeting, questionCounts,
  questionsAsText, splitMeetings, waitingPeople,
} from '../utils/meetings';
import { cx, plural } from '../utils/cx';
import { useFullScreen } from '../hooks/useFullScreen';
import { GroupedLists, useGroups } from '../hooks/useGroups';

export default function Meetings() {
  const { meetings, loading } = usePlanner();
  const { now, todayKey } = useClock();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  // The open meeting can fill the whole window; Esc leaves it.
  const [full, setFull] = useFullScreen(!!selectedId);
  const focusQuestionId = params.get('q');

  const [query, setQuery] = useState('');
  const [view, setView] = useState('all');
  const [planning, setPlanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [waitingName, setWaitingName] = useState(null);

  const matching = useMemo(() => meetings.filter((m) => matchesMeeting(m, query)), [meetings, query]);
  const { upcoming, past } = useMemo(() => splitMeetings(matching, todayKey), [matching, todayKey]);
  const openGroups = useMemo(() => openQuestionsByMeeting(matching), [matching]);
  const waiting = useMemo(() => waitingPeople(openGroups), [openGroups]);
  // Back to everyone once nothing waits for that person any more.
  const person = waiting.find((p) => p.name.toLowerCase() === waitingName?.toLowerCase());
  const shownGroups = person ? groupsWaitingFor(openGroups, person.name) : openGroups;
  const people = useMemo(() => knownPeople(meetings), [meetings]);
  const openTotal = useMemo(
    () => openQuestionsByMeeting(meetings).reduce((n, g) => n + g.questions.length, 0),
    [meetings],
  );

  const next = useMemo(() => nextMeeting(meetings, now), [meetings, now]);
  // Categories: what is in one shows under it; the rest stays under Upcoming and Past.
  const meetingGroups = useGroups('meetings', view === 'upcoming' ? upcoming : view === 'past' ? past : [...upcoming, ...past]);

  const selected = meetings.find((m) => m.id === selectedId);
  const select = (id, questionId) => setParams(id ? { id, ...(questionId ? { q: questionId } : {}) } : {}, { replace: !id });

  // The full-screen view has its own address, so Back leaves it and a reload returns to it.
  const run = (id) => (id ? setParams({ id, run: '1' }) : setParams({ id: selectedId }, { replace: true }));

  const newMeeting = async () => {
    try {
      const m = await createMeeting({ date: todayKey });
      select(m.id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useNewKey(params.get('run') ? null : newMeeting); // not in the middle of a meeting

  const copyQuestions = async () => {
    try {
      await navigator.clipboard.writeText(questionsAsText(shownGroups));
      toast.success(`${plural(shownGroups.reduce((n, g) => n + g.questions.length, 0), 'question')} copied. Paste them into a message.`);
    } catch {
      toast.error("Couldn't copy to the clipboard.");
    }
  };

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const renderItem = (m) => {
    const c = questionCounts(m);
    const people = m.meeting?.attendees || [];
    return (
      <li key={m.id} {...meetingGroups.item(m)}>
        <button
          type="button"
          className={cx('note-item meeting-item', m.id === selectedId && 'is-selected')}
          onClick={() => select(m.id)}
          aria-current={m.id === selectedId ? 'true' : undefined}
        >
          <span className="note-item__title">
            {m.pinned && <Pin size={12} aria-label="Pinned" />}
            {meetingTitle(m)}
          </span>
          <span className="meeting-item__when">{meetingWhen(m, todayKey)}</span>
          <span className="note-item__meta">
            {people.length > 0 && (
              <span className="meeting-item__people">
                <Users size={12} aria-hidden />
                {people.length <= 2 ? people.join(', ') : `${people.slice(0, 2).join(', ')} +${people.length - 2}`}
              </span>
            )}
            {c.total > 0 && (
              <span className={cx('chip', c.open ? 'chip--warning' : 'chip--success')}>
                {c.open ? `${c.open} open` : 'All answered'}
                {c.total > 0 && ` · ${c.answered}/${c.total}`}
              </span>
            )}
          </span>
        </button>
        {meetingGroups.pin(m)}
      </li>
    );
  };

  const group = (label, list, icon, tone) =>
    list.length > 0 && (
      <>
        {label && (
          <h3 className="task-group__label">
            <SectionBadge small icon={icon} tone={tone} />
            {label}
          </h3>
        )}
        <ul className="note-items">{list.map(renderItem)}</ul>
      </>
    );

  const pinnedFirst = (list) => [...list.filter((m) => m.pinned), ...list.filter((m) => !m.pinned)];
  const listFor = { upcoming: pinnedFirst(upcoming), past: pinnedFirst(past) };
  const nothing =
    view === 'questions' ? openGroups.length === 0 : view === 'all' ? matching.length === 0 : listFor[view].length === 0;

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
          <>
            <ActionsMenu
              items={[
                { icon: LayoutTemplate, label: 'Use a template', onClick: () => setPlanning(true) },
                { icon: FileUp, label: 'Import Word as a new meeting', onClick: () => setImporting(true) },
              ]}
            />
            <Button variant="primary" icon={Plus} onClick={newMeeting}>
              New meeting
            </Button>
          </>
        }
      />

      {next && <NextMeeting meeting={next} onOpen={select} onRun={run} />}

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
                {view === 'questions' && (
                  <div className="question-filters">
                    {waiting.length > 0 && (
                      <>
                        <button type="button" className={cx('filter-chip', !person && 'is-active')} aria-pressed={!person} onClick={() => setWaitingName(null)}>
                          Everyone
                        </button>
                        {waiting.map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            className={cx('filter-chip', p === person && 'is-active')}
                            aria-pressed={p === person}
                            title={`Waiting for ${p.name}`}
                            onClick={() => setWaitingName(p === person ? null : p.name)}
                          >
                            <Avatar name={p.name} size="xs" />
                            {p.name} {p.count}
                          </button>
                        ))}
                      </>
                    )}
                    <Button variant="ghost" size="sm" icon={Copy} onClick={copyQuestions}>
                      Copy list
                    </Button>
                  </div>
                )}
                {view === 'questions' ? (
                  shownGroups.map(({ meeting: m, questions }) => (
                    <section key={m.id} className="open-group">
                      <button type="button" className="open-group__head" onClick={() => select(m.id)}>
                        <span>{meetingTitle(m)}</span>
                        <span className="open-group__when">{meetingWhen(m, todayKey)}</span>
                      </button>
                      <ul className="open-group__list">
                        {questions.map((q) => (
                          <OpenQuestion
                            key={q.id}
                            meeting={m}
                            question={q}
                            people={people}
                            selected={selectedId === m.id && focusQuestionId === q.id}
                            onOpen={() => select(m.id, q.id)}
                          />
                        ))}
                      </ul>
                    </section>
                  ))
                ) : (
                  <GroupedLists
                    g={meetingGroups}
                    listClass="note-items"
                    render={renderItem}
                    restHeader={false}
                    emptyHint="Drag meetings here, or right-click one (hold on a phone) and choose Move to."
                    rest={(list) => {
                      const left = new Set(list.map((m) => m.id));
                      const keep = (xs) => xs.filter((m) => left.has(m.id));
                      return view === 'all' ? (
                        <>
                          {group('Upcoming', keep(listFor.upcoming), CalendarClock, 1)}
                          {group('Past', keep(listFor.past), History, 2)}
                        </>
                      ) : (
                        group(null, keep(listFor[view]))
                      );
                    }}
                  />
                )}
              </div>
            )}
          </aside>

          {selectedId && (
            <section className={cx('note-pane', full && 'is-full')}>
              {selected ? (
                <MeetingEditor
                  full={full}
                  onFull={setFull}
                  key={selected.id}
                  meeting={selected}
                  meetings={meetings}
                  focusQuestionId={focusQuestionId}
                  running={params.get('run') === '1'}
                  onRun={run}
                  onClose={() => select(null)}
                  onOpenMeeting={(id) => select(id)}
                />
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="This meeting isn't available"
                  action={<Button onClick={() => select(null)}>Back to meetings</Button>}
                >
                  It may have been moved to the trash. You can restore it from Settings.
                </EmptyState>
              )}
            </section>
          )}
        </div>
      )}

      {importing && (
        <WordImportDialog
          onClose={() => setImporting(false)}
          onImport={async (found) => {
            const m = await createMeeting({ date: todayKey, ...found });
            select(m.id);
            toast.success(found.date ? 'Meeting added from the Word document.' : 'Meeting added from the Word document, with today as its date.');
          }}
        />
      )}

      {planning && (
        <NewMeetingDialog
          people={people}
          onClose={() => setPlanning(false)}
          onCreated={(m) => {
            setPlanning(false);
            select(m.id);
          }}
        />
      )}
    </div>
  );
}
