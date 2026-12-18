// Every screenshot in the manual: where to go in the app, what to do first, what to frame and what to mark.
// `marks` are [label, page => locator]; their boxes are measured from the page, so they stay right when the app changes.
// `clip` frames one part of the screen (a dialog, a panel); without it the whole window is taken.

const dialog = (p) => p.getByRole('dialog').last();
const btn = (name, exact = false) => (p) => p.getByRole('button', { name, exact }).first();
const text = (t, exact = false) => (p) => p.getByText(t, { exact }).first();
const ph = (t) => (p) => p.getByPlaceholder(t).first();
const table = (ids) => `/modules?id=${ids.module}&table=${ids.table}`;
const row = (p) => p.locator('li.task-row').filter({ hasText: 'Buy groceries' }).first();
const ribbonTab = (p, name) => p.locator('.ribbon__tab').filter({ hasText: name }).first().click();
const cell = (p, t) => p.locator('td').filter({ hasText: t }).first();

/** Makes the report's reminder go off now, for the screens that show a reminder that went off. */
async function fire(p, ids) {
  await p.evaluate(async (id) => {
    const tasks = await import('/src/services/taskService.js');
    const { db } = await import('/src/db/database.js');
    const t = await db.tasks.get(id);
    await tasks.updateTask(id, { ...t, reminder: { mode: 'custom', customAt: new Date(Date.now() - 2 * 60000).toISOString() } });
  }, ids.report);
  await p.waitForTimeout(1500);
}

async function unlockVault(p, master) {
  const field = p.getByLabel('Master password').first();
  if (await field.count()) {
    await field.fill(master);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
  }
}

export const SHOTS = [
  // ---- Getting started and overviews (computer)
  {
    id: 'dashboard-d',
    platform: 'desktop',
    module: 'dashboard',
    url: '/',
    caption: 'The Dashboard on a computer',
    description: "Today's date, the progress bar, the four counts and the day's timeline, with quick add below.",
    marks: [
      ['Progress for today', text(/% done|done \d+ of/)],
      ["The day's timeline", (p) => p.getByText(/timed tasks? today/).first().locator('xpath=..')],
      ['Quick add', ph(/Add a task, e\.g\./)],
    ],
  },
  {
    id: 'tour-d',
    platform: 'desktop',
    module: 'dashboard',
    url: '/tasks',
    caption: 'Finding your way on a computer',
    description: 'The sidebar on the left opens every page; the letter beside each one is its key.',
    marks: [
      ['New task and Quick note', (p) => p.getByRole('button', { name: /New task/ }).first()],
      ['The pages, with their keys', (p) => p.getByRole('link', { name: /Dashboard/ }).first()],
      ['Light or dark', btn(/Switch to (dark|light) theme/)],
    ],
  },
  {
    id: 'dashboard-panels-d',
    platform: 'desktop',
    own: true,
    module: 'dashboard',
    url: '/',
    go: async (p, ids) => {
      await fire(p, ids);
      await p.mouse.move(700, 500);
      await p.mouse.wheel(0, 560);
    },
    caption: 'Panels on the Dashboard',
    description: "Today's priorities, the reminders that went off with their buttons, and more below.",
    marks: [
      ["Today's priorities", text("Today's priorities", true)],
      ['A reminder that went off', btn('Snooze')],
    ],
  },
  {
    id: 'quick-add-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/tasks',
    go: async (p) => {
      await p.keyboard.press('t');
      await p.waitForTimeout(400);
      await p.keyboard.type('Call the bank monday 4pm !high #Work', { delay: 10 });
    },
    clip: dialog,
    caption: 'Quick add reads the day, time, priority and category',
    description: 'Under "Will be added", chips show what Onedesk understood before you add the task.',
    marks: [
      ['Type the task', (p) => dialog(p).getByRole('textbox').first()],
      ['What Onedesk understood', (p) => dialog(p).getByText('Will be added').first()],
      ['Add it', (p) => dialog(p).getByRole('button', { name: /^Add$/ }).first()],
    ],
  },
  {
    id: 'quick-note-d',
    platform: 'desktop',
    module: 'notes',
    url: '/tasks',
    go: async (p) => {
      await p.keyboard.press('n');
      await p.waitForTimeout(400);
      await p.keyboard.type('Ideas for the weekend', { delay: 5 });
      await p.keyboard.press('Shift+Enter');
      await p.keyboard.type('- Visit the market', { delay: 5 });
      await p.keyboard.press('Shift+Enter');
      await p.keyboard.type('[ ] Book the table', { delay: 5 });
    },
    clip: dialog,
    caption: 'A quick note',
    description: 'The first line becomes the title; "- " makes a bullet and "[ ]" a checklist item.',
    marks: [['Save note', (p) => dialog(p).getByRole('button', { name: /Save note/ }).first()]],
  },
  {
    id: 'task-editor-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/tasks',
    go: async (p) => {
      await p.getByText('Buy groceries', { exact: true }).first().click();
      await p.waitForTimeout(600);
    },
    clip: dialog,
    caption: 'The task editor',
    description: 'Title, description, due date and time, priority, category, repeat, reminder and subtasks.',
    marks: [
      ['Due date and time', (p) => dialog(p).getByText('Due date').first()],
      ['Reminder', (p) => dialog(p).getByText('Reminder', { exact: true }).first()],
    ],
  },
  {
    id: 'tasks-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/tasks',
    caption: 'My Tasks on a computer',
    description: 'The views with their counts, quick add, search and filters, and the tasks grouped by day.',
    marks: [
      ['Views', text(/^Upcoming/)],
      ['Search and filters', ph('Search tasks and subtasks')],
      ['Carried over from earlier days', (p) => p.locator('section.task-group').first()],
    ],
  },
  {
    id: 'task-row-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/tasks',
    go: async (p) => p.locator('li.task-row').filter({ hasText: 'Buy groceries' }).first().hover(),
    clip: (p) => p.locator('section.task-group').filter({ hasText: 'Buy groceries' }).first(),
    caption: 'A task in the list',
    description: 'Tick the circle to complete it. Pointing at the row shows its buttons.',
    marks: [
      ['Complete', (p) => row(p).locator('.task-check')],
      ['Show subtasks', (p) => row(p).getByRole('button', { name: 'Show subtasks' })],
      ['Delete', (p) => row(p).locator('.icon-btn--danger')],
    ],
  },
  {
    id: 'pending-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/tasks?view=pending',
    caption: 'Pending: unfinished tasks from earlier days',
    description: 'Move them all to today, or one at a time.',
    marks: [
      ['Move all to today', btn('Move all to today')],
      ['Move one task', btn('Move to today', true)],
    ],
  },
  {
    id: 'history-d',
    platform: 'desktop',
    module: 'tasks',
    url: '/history',
    caption: 'History',
    description: 'Charts of finished tasks, completion and streak, and Look back for any past day.',
  },

  // ---- Notes
  {
    id: 'notes-d',
    platform: 'desktop',
    module: 'notes',
    url: '/notes',
    go: async (p) => p.getByText('Kitchen renovation ideas').first().click(),
    caption: 'Notes on a computer',
    description: 'The list of notes on the left and the open note with its formatting toolbar on the right.',
    marks: [
      ['New note', btn(/^New note$/)],
      ['Formatting', btn('Checklist')],
      ['Tags', (p) => p.getByLabel('Add a tag').first()],
    ],
  },
  {
    id: 'notes-filter-d',
    platform: 'desktop',
    module: 'notes',
    url: '/notes',
    go: async (p) => p.getByText('Kitchen renovation ideas').first().click(),
    clip: (p) => p.getByPlaceholder(/Search titles/).first().locator('xpath=ancestor::*[self::aside or self::section][1]'),
    caption: 'Finding notes',
    description: 'Search, the All / Pinned / Linked to tasks filters, and pinned notes at the top.',
  },

  // ---- Meetings
  {
    id: 'meetings-d',
    platform: 'desktop',
    module: 'meetings',
    url: '/meetings',
    caption: 'Meetings',
    description: 'Your meetings, the next one with its Start button, and the open questions.',
  },
  {
    id: 'meeting-new-d',
    platform: 'desktop',
    module: 'meetings',
    url: '/meetings',
    go: async (p) => {
      await p.getByRole('button', { name: 'Actions', exact: true }).first().click();
      await p.waitForTimeout(300);
      await p.getByText('Use a template').first().click();
      await p.waitForTimeout(500);
      await dialog(p).getByRole('textbox').first().fill('Kitchen fitting: plan the week');
    },
    clip: dialog,
    caption: 'Start a meeting from a template',
    description: 'Pick the template, when, how long and who, and edit the starter questions.',
  },
  {
    id: 'meeting-d',
    platform: 'desktop',
    module: 'meetings',
    url: (ids) => `/meetings?id=${ids.meeting}`,
    caption: 'A meeting with its questions',
    description: 'Each question has a circle to mark it answered and a box for the answer.',
    marks: [
      ['Start meeting', btn(/Start meeting/)],
    ],
  },
  {
    id: 'meeting-mode-d',
    platform: 'desktop',
    module: 'meetings',
    url: (ids) => `/meetings?id=${ids.meeting}&run=1`,
    caption: 'Meeting mode',
    description: 'One question at a time, with a box for the answer and the timer at the top.',
    marks: [
      ['Write the answer', (p) => p.locator('.focus-question__answer').first()],
      ['Next', btn(/^Next/)],
      ['End meeting', btn(/End meeting/)],
    ],
  },
  {
    id: 'meeting-export-d',
    platform: 'desktop',
    module: 'meetings',
    url: (ids) => `/meetings?id=${ids.meeting}`,
    go: async (p) => p.getByRole('button', { name: /Download Word/ }).first().scrollIntoViewIfNeeded(),
    caption: 'Word and Excel in and out',
    description: 'Import Word, download the questions as Word, and export or import them as Excel.',
    marks: [
      ['Download Word', btn(/Download Word/)],
      ['Export Excel', btn(/Export Excel/)],
      ['Import Excel', btn(/Import Excel/)],
    ],
  },

  // ---- Modules and tables
  {
    id: 'modules-d',
    platform: 'desktop',
    module: 'modules',
    url: '/modules',
    caption: 'Modules',
    description: 'Each module card shows its tables, rows and progress. Categories group them; pinned ones come first.',
    marks: [['New module', btn(/^New module$/)]],
  },
  {
    id: 'categories-d',
    platform: 'desktop',
    module: 'modules',
    url: '/modules',
    go: async (p) => {
      await p.getByText('Spanish course').first().click({ button: 'right' });
      await p.waitForTimeout(400);
    },
    caption: 'Move a module to a category',
    description: 'Right-click a card for Pin to the top and Move to.',
  },
  {
    id: 'table-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await cell(p, 'Sink and tap').click();
    },
    caption: 'A table on a computer',
    description: 'The ribbon, the name box and fx bar, the status chips and the rows.',
    marks: [
      ['Ribbon', text('Start', true)],
      ['Name box and fx bar', (p) => p.getByText('fx', { exact: true }).first()],
      ['Selected cell', (p) => cell(p, 'Sink and tap')],
    ],
  },
  {
    id: 'fill-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await cell(p, 'Worktop').click();
      await cell(p, 'Shelf brackets').click({ modifiers: ['Shift'] });
    },
    caption: 'A selected range with its fill handle',
    description: 'Drag the small square at the corner to fill the cells next to it.',
    marks: [['Drag to fill', (p) => p.locator('[aria-label="Drag to fill"], [title="Drag to fill"]').first()]],
  },
  {
    id: 'cell-menu-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await cell(p, 'Wall tiles').click({ button: 'right' });
      await p.waitForTimeout(400);
    },
    caption: 'The cell menu',
    description: 'Right-click a cell (hold it on a phone) to cut, copy, paste, insert, delete, merge and more.',
  },
  {
    id: 'ribbon-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    clip: (p) => p.getByText('Clipboard', { exact: true }).first().locator('xpath=ancestor::*[.//*[normalize-space(text())="Formulas"]][1]'),
    caption: 'The Start tab of the ribbon',
    description: 'Font, colours, alignment, number formats, row colours and highlight rules.',
  },
  {
    id: 'formulas-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await ribbonTab(p, 'Formulas');
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await p.locator('td').filter({ hasText: /^850$/ }).nth(1).click();
    },
    caption: 'Formulas',
    description: 'The Formulas tab lists every function; the fx bar shows the formula of the selected cell.',
    marks: [['AutoSum', btn(/AutoSum/)]],
  },
  {
    id: 'highlight-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await p.locator('td').filter({ hasText: /^850$/ }).nth(1).click();
      await p.mouse.wheel(0, -330);
      await p.getByRole('button', { name: /Highlight rules/ }).first().click();
      await p.waitForTimeout(400);
    },
    caption: 'Highlight rules',
    description: 'Pick a condition to colour the cells that meet it.',
  },
  {
    id: 'filter-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await p.locator('th').filter({ hasText: 'Status' }).getByRole('button').first().click();
      await p.waitForTimeout(400);
    },
    caption: 'Sort and filter a column',
    description: 'Choose a sort, tick the values to show, or choose a condition.',
  },
  {
    id: 'hide-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.waitForTimeout(300);
      await p.locator('th').filter({ hasText: 'Qty' }).first().click({ button: 'right' });
      await p.waitForTimeout(400);
    },
    caption: 'Hide a column',
    description: 'Right-click a column for Hide column. Ctrl+click picks several.',
  },
  {
    id: 'freeze-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await p.locator('td').filter({ hasText: /^850$/ }).first().click();
      await p.mouse.wheel(0, -330);
      await ribbonTab(p, 'View');
      await p.waitForTimeout(300);
      await p.getByRole('button', { name: /^Up to / }).first().click();
      await p.waitForTimeout(300);
    },
    caption: 'Freeze columns from the View tab',
    description: 'Select a cell, then View › Up to that column. Header row keeps the column names in view.',
  },
  {
    id: 'columns-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await ribbonTab(p, 'Data');
      await p.waitForTimeout(300);
      await p.getByRole('button', { name: /Columns/ }).first().click();
      await p.waitForTimeout(500);
      await dialog(p).getByText('Status', { exact: true }).first().click().catch(() => {});
    },
    clip: dialog,
    caption: 'Columns and statuses',
    description: "Each column's name and type; for a status column, its statuses, colours and which count as done.",
  },
  {
    id: 'find-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.mouse.move(800, 500);
      await p.mouse.wheel(0, 330);
      await cell(p, 'Worktop').click();
      await p.keyboard.press('Control+h');
      await p.waitForTimeout(400);
      await p.keyboard.type('Pending');
    },
    caption: 'Find and replace',
    description: 'Matches are highlighted as you type; replace one or all.',
  },
  {
    id: 'import-d',
    platform: 'desktop',
    module: 'modules',
    url: table,
    go: async (p) => {
      await p.getByRole('button', { name: /Table actions|More actions|Shopping list/ }).last().click();
      await p.waitForTimeout(400);
    },
    caption: 'The table menu',
    description: 'Import Excel, Export to Excel, Share as Excel, Columns and statuses, and more.',
  },

  // ---- Documents
  {
    id: 'documents-d',
    platform: 'desktop',
    module: 'documents',
    url: '/modules?view=documents',
    caption: 'Documents',
    description: 'Folders, with the path at the top and a search for the folder that is open.',
    marks: [
      ['Documents tab', (p) => p.getByRole('tab', { name: 'Documents' }).or(p.getByText('Documents', { exact: true })).first()],
      ['New folder', btn(/New folder/)],
    ],
  },
  {
    id: 'documents-files-d',
    platform: 'desktop',
    module: 'documents',
    url: (ids) => `/modules?view=documents&folder=${ids.travelFolder}`,
    caption: 'Files in a folder',
    description: 'Each file shows its kind and size, with Share, Rename, Replace, Save a copy and Delete.',
  },
  {
    id: 'viewer-d',
    platform: 'desktop',
    module: 'documents',
    url: (ids) => `/modules?view=documents&folder=${ids.travelFolder}`,
    go: async (p) => {
      await p.getByText(/Holiday itinerary/).first().click();
      await p.waitForTimeout(2500);
    },
    caption: 'The file viewer',
    description: 'Zoom, find words, go to a page, and move to the next file.',
  },
  {
    id: 'word-d',
    platform: 'desktop',
    module: 'documents',
    url: (ids) => `/modules?view=documents&folder=${ids.travelFolder}`,
    go: async (p) => {
      await p.getByText(/Packing list/).first().click();
      await p.waitForTimeout(2000);
      await p.getByRole('button', { name: /Edit the words/ }).first().click();
      await p.waitForTimeout(1000);
    },
    caption: 'Editing a Word document',
    description: 'Type where you want; the strip at the top adds pictures, tables, shapes and comments.',
  },
  {
    id: 'select-d',
    platform: 'desktop',
    module: 'documents',
    url: (ids) => `/modules?view=documents&folder=${ids.travelFolder}`,
    go: async (p) => {
      await p.getByText(/Packing list/).first().click({ button: 'right' });
      await p.waitForTimeout(300);
      await p.getByText(/Trip budget/).first().click();
      await p.waitForTimeout(300);
    },
    caption: 'Several files selected',
    description: 'Ticked files can be shared, moved or deleted together.',
  },

  // ---- Passwords
  {
    id: 'vault-setup-d',
    platform: 'desktop',
    module: 'passwords',
    url: '/passwords',
    noVault: true,
    caption: 'Setting up Passwords',
    description: 'Choose a master password of at least 10 characters and type it again.',
  },
  {
    id: 'recovery-key-d',
    platform: 'desktop',
    module: 'passwords',
    url: '/passwords',
    noVault: true,
    go: async (p) => {
      const pw = `Shot-${Math.random().toString(36).slice(2)}-${Date.now()}`;
      await p.getByLabel('Master password', { exact: true }).first().fill(pw);
      await p.getByLabel(/Type it again/).first().fill(pw);
      await p.getByRole('button', { name: /Set up Passwords/ }).first().click();
      await p.waitForTimeout(2500);
      // The key on screen is real for this throwaway vault; it is blurred so nobody copies a key from a picture.
      await p.evaluate(() => {
        for (const el of document.querySelectorAll('body *'))
          if (el.childElementCount === 0 && /^[A-Z0-9]{4,6}(-[A-Z0-9]{4,6}){3,}$/.test(el.textContent.trim())) el.style.filter = 'blur(6px)';
      });
    },
    caption: 'Your recovery key',
    description: 'Copy it or save it as a file, and keep it somewhere safe. (Blurred here.)',
  },
  {
    id: 'vault-locked-d',
    platform: 'desktop',
    module: 'passwords',
    url: '/passwords',
    caption: 'Passwords are locked',
    description: 'Type your master password to unlock them.',
  },
  {
    id: 'passwords-d',
    platform: 'desktop',
    module: 'passwords',
    url: '/passwords',
    go: async (p, ids, master) => unlockVault(p, master),
    caption: 'Passwords, unlocked',
    description: 'Logins and IDs, with folders, search and the Weak and Reused filters.',
  },
  {
    id: 'vault-d',
    platform: 'desktop',
    module: 'passwords',
    url: '/passwords',
    go: async (p, ids, master) => {
      await unlockVault(p, master);
      await p.getByRole('button', { name: /Add login/ }).first().click();
      await p.waitForTimeout(500);
      const box = dialog(p).getByRole('textbox');
      await box.nth(0).fill('Example Library');
      await box.nth(1).fill('library.example.com');
      await box.nth(2).fill('alex@example.com');
    },
    clip: dialog,
    caption: 'Add a login',
    description: 'Name, website, username, password (or make one), folder and notes.',
  },

  // ---- Calendar, reminders, tickets
  {
    id: 'calendar-d',
    platform: 'desktop',
    module: 'calendar',
    url: '/calendar',
    caption: 'The Calendar',
    description: 'Tasks on their days, coloured by priority, with trips and reminders. The day you pick is listed beside the month.',
  },
  {
    id: 'calendar-drag-d',
    platform: 'desktop',
    module: 'calendar',
    url: '/calendar',
    go: async (p) => {
      await p.getByRole('button', { name: /^Week$/ }).or(p.getByText('Week', { exact: true })).first().click();
      await p.waitForTimeout(500);
    },
    caption: 'The week in the Calendar',
    description: 'Drag an open task to another day. Double-click a day, or its +, to add a task there.',
  },
  {
    id: 'reminders-d',
    platform: 'desktop',
    module: 'reminders',
    url: '/reminders',
    caption: 'Reminders',
    description: 'Reminders that are on and off, each with its switch, and upcoming trips.',
    marks: [['New reminder', btn(/New reminder/)]],
  },
  {
    id: 'reminder-new-d',
    platform: 'desktop',
    module: 'reminders',
    url: '/reminders',
    go: async (p) => {
      await p.getByRole('button', { name: /New reminder/ }).first().click();
      await p.waitForTimeout(400);
      await dialog(p).getByRole('textbox').first().fill('Take the medicine');
    },
    clip: dialog,
    caption: 'A new reminder',
    description: 'What to remind you of, when, how it repeats and whether it rings as an alarm.',
    marks: [['Quick times', (p) => dialog(p).getByRole('button', { name: /In 10 minutes/ }).first()]],
  },
  {
    id: 'tray-d',
    platform: 'desktop',
    own: true,
    module: 'reminders',
    url: '/tasks',
    go: async (p, ids) => fire(p, ids),
    clip: (p) => p.getByText(/^\d+ reminders?$/).first().locator('xpath=ancestor::*[.//button[normalize-space()="Done"]][1]'),
    caption: 'A reminder that went off',
    description: 'Snooze it, dismiss it, or mark it done.',
  },
  {
    id: 'tickets-d',
    platform: 'desktop',
    module: 'tickets',
    url: '/tickets',
    caption: 'Tickets',
    description: 'Tickets grouped by month, with filters by kind and traveller, and your trips beside them.',
    marks: [['Add ticket', btn(/Add ticket/)]],
  },
  {
    id: 'ticket-dialog-d',
    platform: 'desktop',
    module: 'tickets',
    url: '/tickets',
    go: async (p) => {
      await p.getByRole('button', { name: /^Edit/ }).first().click();
      await p.waitForTimeout(500);
    },
    clip: dialog,
    caption: "A ticket's details",
    description: 'The kind, route, departure and arrival, seat, booking number, travellers and when to remind you.',
  },

  // ---- Settings
  {
    id: 'settings-d',
    platform: 'desktop',
    module: 'settings',
    url: '/settings',
    caption: 'Settings',
    description: 'Profile, appearance, sync, notifications, categories, your data and the trash.',
  },
  {
    id: 'settings-notify-d',
    platform: 'desktop',
    module: 'settings',
    url: '/settings',
    go: async (p) => p.getByText('Reminders and notifications').first().scrollIntoViewIfNeeded(),
    clip: (p) => p.getByText('Reminders and notifications').first().locator('xpath=ancestor::section[1]'),
    caption: 'Reminders and notifications',
    description: 'Turn notifications on, send a test, and choose the deadline warning and default reminder.',
  },
  {
    id: 'sign-in-d',
    platform: 'desktop',
    module: 'settings',
    signin: true,
    url: '/',
    caption: 'Signing in',
    description: 'Type your email and choose Email me a code.',
  },

  // ---- Phone
  { id: 'dashboard-p', platform: 'phone', module: 'dashboard', url: '/', caption: 'The Dashboard on a phone', description: 'The bottom bar has Today, Tasks, the round + for quick add, Modules and More.' },
  {
    id: 'tour-p',
    platform: 'phone',
    module: 'dashboard',
    url: '/tasks',
    caption: 'Finding your way on a phone',
    description: 'The bottom bar: Today, Tasks, + (quick add), Modules and More.',
  },
  {
    id: 'more-p',
    platform: 'phone',
    module: 'dashboard',
    url: '/tasks',
    go: async (p) => {
      await p.getByText('More', { exact: true }).last().click();
      await p.waitForTimeout(500);
    },
    caption: 'The More menu on a phone',
    description: 'Every other page: Notes, Meetings, Passwords, Calendar, Reminders, Tickets and Settings.',
  },
  {
    id: 'quick-add-p',
    platform: 'phone',
    module: 'tasks',
    url: '/tasks',
    go: async (p) => {
      await p.keyboard.press('t');
      await p.waitForTimeout(400);
      await p.keyboard.type('Pick up the parcel tomorrow 5pm', { delay: 10 });
    },
    caption: 'Quick add on a phone',
    description: 'Tap the round + in the bottom bar and type the task.',
  },
  {
    id: 'tasks-p',
    platform: 'phone',
    module: 'tasks',
    url: '/tasks',
    caption: 'My Tasks on a phone',
    description: 'Slide the view tabs sideways; Filters folds the filter boxes away.',
    marks: [['Filters', btn(/^Filters/)]],
  },
  {
    id: 'notes-p',
    platform: 'phone',
    module: 'notes',
    url: '/notes',
    caption: 'Notes on a phone',
    description: 'The list and the open note show one at a time.',
  },
  {
    id: 'table-p',
    platform: 'phone',
    module: 'modules',
    url: table,
    go: async (p) => p.getByText('Sink and tap').first().scrollIntoViewIfNeeded(),
    caption: 'A table on a phone',
    description: 'Each row is a card with every field labelled. Tap a field to write; hold it for the cell menu.',
  },
  {
    id: 'documents-p',
    platform: 'phone',
    module: 'documents',
    url: (ids) => `/modules?view=documents&folder=${ids.travelFolder}`,
    caption: 'Documents on a phone',
    description: 'Tap a file to open it; its … has Share, Rename, Replace, Save a copy and Delete.',
  },
  {
    id: 'calendar-p',
    platform: 'phone',
    module: 'calendar',
    url: '/calendar',
    caption: 'The Calendar on a phone',
    description: 'Swipe for the next or previous month. Tap a day to see its list below.',
  },
  {
    id: 'reminders-p',
    platform: 'phone',
    module: 'reminders',
    url: '/reminders',
    caption: 'Reminders on a phone',
    description: 'Hold a reminder to delete it; flip its switch to turn it on or off.',
  },
];
