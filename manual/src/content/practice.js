// Guided practice in the live demo: short exercises that watch the real app and tick each step when it is done.
// Each step's `done(doc, ctx)` reads the demo's page (doc is its document, ctx keeps what earlier steps saw);
// `target` is what "Show me" points at. Written for the computer layout, which the demo switches to.

const q = (doc, sel) => doc.querySelector(sel);
const all = (doc, sel) => [...doc.querySelectorAll(sel)];
const text = (doc, sel = 'main') => q(doc, sel)?.textContent || '';
// The reminder dialog's time and date, to notice when the reader changes them.
const when = (doc) => all(doc, '[role="dialog"] input[type="time"], [role="dialog"] input[type="date"]').map((i) => i.value).join(' ');
const at = (doc, path) => doc.defaultView.location.pathname.replace(/^\/demo/, '') === path;

export const PRACTICE = {
  'quick-add': {
    title: 'Add a task in one line',
    start: '/tasks',
    steps: [
      { text: 'Click in the **Add a task** box at the top of My Tasks.', target: '.quick-add__input', done: (d) => d.activeElement?.matches('.quick-add__input') || !!q(d, '.quick-add__input')?.value },
      {
        text: 'Type **Call Sam monday 3pm !high #work**.',
        target: '.quick-add__input',
        done: (d, ctx) => {
          const v = q(d, '.quick-add__input')?.value.toLowerCase() || '';
          if (v.includes('call sam') && v.includes('monday')) ctx.typed = true;
          return ctx.typed && v.includes('#work');
        },
      },
      { text: 'Press **Enter** (or choose [[Add]]).', target: '.quick-add button[type="submit"]', done: (d) => !q(d, '.quick-add__input')?.value && /call sam/i.test(text(d)) },
      { text: 'Choose the **Upcoming** tab: the task is on Monday at 3:00 PM, marked high, in Work.', target: '.segmented__opt', done: (d) => all(d, '.is-active, [aria-selected="true"]').some((e) => /upcoming/i.test(e.textContent)) && /call sam/i.test(text(d)) },
    ],
  },
  'notes-write': {
    title: 'Write a note with a checklist',
    start: '/notes',
    steps: [
      { text: 'Choose [[New note]].', target: 'main .btn--primary', done: (d) => !!q(d, '.note-editor__title') },
      { text: 'Give it a title, for example **Weekend plans**.', target: '.note-editor__title', done: (d) => !!q(d, '.note-editor__title')?.value.trim() },
      { text: 'Click in the page under the title and type a line.', target: '.ProseMirror', done: (d) => (q(d, '.ProseMirror')?.textContent.trim().length || 0) > 2 },
      { text: 'Choose the **Checklist** button in the toolbar and type two items, pressing **Enter** after the first.', target: 'button[aria-label="Checklist"]', done: (d) => all(d, '.ProseMirror ul[data-type="taskList"] > li').filter((li) => li.textContent.trim()).length >= 2 },
      { text: 'Tick the first box. The note saves by itself: go back to Notes and it is at the top.', target: '.ProseMirror ul[data-type="taskList"] > li input', done: (d) => !!q(d, '.ProseMirror li[data-checked="true"]') },
    ],
  },
  'reminders-page': {
    title: 'Set a reminder',
    start: '/reminders',
    steps: [
      { text: 'Choose [[New reminder]].', target: 'main .btn--primary', done: (d) => !!q(d, '[role="dialog"] .input--title') },
      {
        text: 'Type what to be reminded of, for example **Stretch**.',
        target: '[role="dialog"] .input--title',
        done: (d, ctx) => {
          const v = q(d, '[role="dialog"] .input--title')?.value.trim();
          ctx.when ??= when(d);
          if (v) ctx.title = v;
          return !!v;
        },
      },
      { text: 'Choose **In 30 minutes**, or set a time and a date yourself.', target: '[role="dialog"] .btn--secondary.btn--sm', done: (d, ctx) => ctx.timeSet || (ctx.timeSet = when(d) !== ctx.when) },
      { text: 'Choose [[Set reminder]]. It is now in the list, with its time.', target: '[role="dialog"] button[type="submit"]', done: (d, ctx) => !q(d, '[role="dialog"] .input--title') && !!ctx.title && text(d).includes(ctx.title) },
    ],
  },
  'settings-sections': {
    title: 'Open and close Settings sections',
    start: '/settings',
    steps: [
      {
        text: 'Open **Appearance and calendar** by choosing its header.',
        target: '#appearance .panel__fold',
        done: (d, ctx) => {
          ctx.theme ??= d.documentElement.dataset.theme;
          return !!q(d, '#appearance.is-open');
        },
      },
      { text: 'Under **Theme**, choose **Dark** (or **Light**, if Onedesk is dark already). The colours change at once.', target: '#appearance', done: (d, ctx) => d.documentElement.dataset.theme !== ctx.theme },
      { text: 'Choose the theme you had before.', target: '#appearance', done: (d, ctx) => d.documentElement.dataset.theme === ctx.theme },
      { text: 'Choose [[Close all]] at the top of the page.', target: '.page-header__actions button', done: (d) => at(d, '/settings') && !q(d, '.panel--fold.is-open') },
      { text: 'Choose [[Open all]]: every section opens.', target: '.page-header__actions button', done: (d) => all(d, '.panel--fold').length > 0 && all(d, '.panel--fold').every((p) => p.classList.contains('is-open')) },
    ],
  },
};
