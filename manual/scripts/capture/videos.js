// The video tutorials: each one is played in the seeded test copy of Onedesk and recorded silently, with captions
// (`say`) shown at the bottom of the screen. The ids match src/content/videos.js.

/** Moves the pointer to an element in a visible glide, then clicks it. */
async function tap(page, locator, opts = {}) {
  const el = locator.first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (!box) throw new Error('nothing to click');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
  await page.waitForTimeout(250);
  await el.click(opts);
  await page.waitForTimeout(450);
}
const type = (page, text) => page.keyboard.type(text, { delay: 55 });
const dialog = (p) => p.getByRole('dialog').last();
const btn = (p, name, exact = false) => p.getByRole('button', { name, exact });
const ribbonTab = (p, name) => p.locator('.ribbon__tab').filter({ hasText: name });
const td = (p, t) => p.locator('td').filter({ hasText: t });
const blurKey = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('body *'))
      if (el.childElementCount === 0 && /^[A-Z0-9]{4,6}(-[A-Z0-9]{4,6}){3,}$/.test(el.textContent.trim())) el.style.filter = 'blur(6px)';
  });

async function open(page, base, path) {
  await page.goto(base + path);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
}

export const RECORDINGS = [
  {
    id: 'v-quick-add',
    run: async (page, { say, base }) => {
      await open(page, base, '/tasks');
      await say('My Tasks. Press T, or Ctrl+K, to open quick add.');
      await page.keyboard.press('t');
      await page.waitForTimeout(500);
      await say('Write the task, with its day, time and priority.', 800);
      await type(page, 'Call the bank monday 4pm !high');
      await say('"Will be added" shows what Onedesk understood: Monday, 4:00 PM, High.', 2600);
      await say('Add a category with #, if it exists in Settings.', 800);
      await type(page, ' #Work');
      await page.waitForTimeout(1200);
      await say('Press Enter to add it.', 900);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(800);
      await say('The task is added for Monday.', 1500);
      await tap(page, page.getByText(/^Upcoming/));
      await say('It is under Upcoming, with its time, priority and category.', 2500);
    },
  },
  {
    id: 'v-task-editor',
    run: async (page, { say, base }) => {
      await open(page, base, '/tasks');
      await say('Choose New task for the full task editor.');
      await tap(page, page.getByRole('button', { name: 'New task', exact: true }).last());
      await say('Type the title.', 600);
      await type(page, 'Prepare the quarterly budget');
      await say('Pick when it is due.', 600);
      await tap(page, dialog(page).getByRole('button', { name: 'Tomorrow', exact: true }));
      await say('Choose the priority.', 600);
      await tap(page, dialog(page).getByText('High', { exact: true }));
      await say('Add subtasks: type one and press Enter.', 600);
      await tap(page, dialog(page).getByPlaceholder(/Add a subtask/));
      for (const s of ['Collect the invoices', 'Update the sheet', 'Send for review']) {
        await type(page, s);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
      }
      await say('Then Add task, or press Ctrl+Enter.', 1000);
      await tap(page, dialog(page).getByRole('button', { name: /^Add task$/ }));
      await page.waitForTimeout(500);
      await tap(page, page.getByText(/^Upcoming/));
      await say('The task is in Upcoming, with its subtasks.', 2400);
    },
  },
  {
    id: 'v-notes',
    run: async (page, { say, base }) => {
      await open(page, base, '/notes');
      await say('Notes. Choose New note.');
      await tap(page, btn(page, /^New note$/));
      await say('Give it a title.', 500);
      await type(page, 'Holiday checklist');
      await tap(page, page.getByLabel('Note content'));
      await say('Write in the body. The toolbar formats it.', 900);
      await tap(page, btn(page, 'Checklist', true));
      for (const s of ['Book the flights', 'Pack the charger', 'Water the plants before leaving']) {
        await type(page, s);
        await page.keyboard.press('Enter');
      }
      await say('Add tags to find it again.', 600);
      await tap(page, page.getByLabel('Add a tag'));
      await type(page, 'travel');
      await page.keyboard.press('Enter');
      await say('Notes save by themselves as you type.', 2400);
    },
  },
  {
    id: 'v-meetings',
    run: async (page, { say, base }) => {
      await open(page, base, '/meetings');
      await say('Meetings. Open the menu and choose Use a template.');
      await tap(page, btn(page, 'Actions', true));
      await tap(page, page.locator('.row-menu__item').filter({ hasText: 'Use a template' }));
      await say('Say what it is about.', 500);
      await type(page, 'Kitchen fitting: plan the week');
      await say('Pick a template. It adds three starter questions.', 600);
      await tap(page, dialog(page).getByRole('button', { name: /Team sync/ }));
      await page.waitForTimeout(800);
      await say('Choose when and how long.', 600);
      await tap(page, dialog(page).getByRole('button', { name: 'Tomorrow', exact: true }));
      await tap(page, dialog(page).getByRole('button', { name: '45 min', exact: true }));
      await say('Add the people. Those you met before are offered.', 600);
      await tap(page, dialog(page).getByRole('button', { name: /Priya Nair/ }));
      await say('Then Add meeting.', 700);
      await tap(page, dialog(page).getByRole('button', { name: /^Add meeting$/ }));
      await say('The meeting opens with its questions, ready for the answers.', 2600);
    },
  },
  {
    id: 'v-meeting-mode',
    run: async (page, { say, base, ids }) => {
      await open(page, base, `/meetings?id=${ids.meeting}`);
      await say('A meeting with four questions. Choose Start meeting.');
      await tap(page, page.getByRole('button', { name: 'Start meeting', exact: true }).last());
      await page.waitForTimeout(600);
      await say('Meeting mode shows one question at a time, and the timer.', 2000);
      await tap(page, page.locator('.focus-question__answer'));
      await type(page, 'From Monday, starting with the product pages.');
      await say('Writing an answer marks the question answered. Next goes on.', 1600);
      await tap(page, btn(page, 'Next', true));
      await say('The dots at the top jump to any question.', 1800);
      await tap(page, btn(page, 'End meeting', true));
      await page.waitForTimeout(700);
      await say('The wrap-up shows what was answered and how long it took.', 3000);
    },
  },
  {
    id: 'v-tables-basics',
    run: async (page, { say, base, ids }) => {
      await open(page, base, `/modules?id=${ids.module}&table=${ids.table}`);
      await say('A table in a module. Click a cell to select it.');
      await page.mouse.move(800, 500);
      await page.mouse.wheel(0, 330);
      await page.waitForTimeout(400);
      await tap(page, td(page, 'Shelf brackets'));
      await say('Type to replace it, and press Enter.', 500);
      await type(page, 'Shelf brackets (black)');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      await say('Shift+click selects a range. The name box shows it.', 700);
      await tap(page, td(page, 'Worktop'));
      await tap(page, td(page, 'Wall tiles'), { modifiers: ['Shift'] });
      await page.waitForTimeout(1400);
      await say('Drag the small square at the corner to fill the cells below.', 2200);
      await say('Ctrl+Z undoes a change.', 600);
      await tap(page, td(page, 'Shelf brackets'));
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(1600);
    },
  },
  {
    id: 'v-formulas',
    run: async (page, { say, base, ids }) => {
      await open(page, base, `/modules?id=${ids.module}&table=${ids.table}`);
      await say('The Total column uses formulas. Select one to see it in the fx bar.');
      await page.mouse.move(800, 500);
      await page.mouse.wheel(0, 330);
      await page.waitForTimeout(400);
      await tap(page, td(page, /^850$/).nth(1));
      await page.waitForTimeout(1500);
      await say('Type = to write your own, for example in Remarks.', 600);
      const remarks = page.locator('tr').filter({ hasText: 'Shelf brackets' }).locator('td').nth(6);
      await tap(page, remarks);
      await type(page, '=C5*D5*1.05');
      await page.keyboard.press('Enter');
      await say('Press Enter: the cell shows the result.', 2000);
      await say('The Formulas tab lists every function, and AutoSum adds a total.', 700);
      await page.mouse.wheel(0, -330);
      await tap(page, ribbonTab(page, 'Formulas'));
      await page.waitForTimeout(1800);
      await tap(page, btn(page, /Show formulas/));
      await say('Show formulas shows the formulas instead of their results.', 2600);
    },
  },
  {
    id: 'v-tables-view',
    run: async (page, { say, base, ids }) => {
      await open(page, base, `/modules?id=${ids.module}&table=${ids.table}`);
      await page.mouse.move(800, 500);
      await page.mouse.wheel(0, 330);
      await page.waitForTimeout(400);
      await say('The arrow beside a column name sorts and filters.');
      await tap(page, page.locator('th').filter({ hasText: 'Status' }).getByRole('button').first());
      await say('Untick the values to hide, then OK.', 600);
      await tap(page, page.getByRole('checkbox', { name: /Completed/ }).or(page.getByText('Completed', { exact: true }).last()).first());
      await tap(page, btn(page, 'OK', true));
      await say('Only the rows still to do are shown. The chip above removes the filter.', 2600);
      await say('Right-click a column name to hide that column.', 600);
      await page.locator('th').filter({ hasText: 'Unit price' }).first().click({ button: 'right' });
      await page.waitForTimeout(500);
      await tap(page, page.getByText('Hide column', { exact: true }));
      await say('A chip above the table brings it back. Hidden columns are kept on this device only.', 3000);
    },
  },
  {
    id: 'v-documents',
    run: async (page, { say, base }) => {
      await open(page, base, '/modules?view=documents');
      await say('Documents is a tab in Modules. Make a folder with New folder.');
      await tap(page, btn(page, /New folder/));
      await type(page, 'Insurance');
      await tap(page, dialog(page).getByRole('button', { name: /Create folder/ }));
      await page.waitForTimeout(600);
      await say('Choose a folder to open it.', 600);
      await open(page, base, '/modules?view=documents');
      await tap(page, page.getByText('Travel', { exact: true }).first());
      await say('Click a file to open it in the viewer.', 600);
      await tap(page, page.getByText(/Holiday itinerary/));
      await page.waitForTimeout(1500);
      await say('Zoom with the buttons or Ctrl and the mouse wheel. Ctrl+F finds words.', 800);
      await tap(page, btn(page, /^Zoom in/));
      await page.waitForTimeout(500);
      await page.keyboard.press('Control+f');
      await page.waitForTimeout(400);
      await type(page, 'Beach');
      await page.waitForTimeout(1800);
      await say('Esc closes the viewer.', 800);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1200);
    },
  },
  {
    id: 'v-passwords',
    noVault: true,
    run: async (page, { say, base }) => {
      await open(page, base, '/passwords');
      await say('Passwords. First, choose a master password of at least 10 characters.', 2200);
      const pw = `Video-${Math.random().toString(36).slice(2, 10)}-demo`;
      await tap(page, page.getByLabel('Master password', { exact: true }));
      await type(page, pw);
      await tap(page, page.getByLabel(/Type it again/));
      await type(page, pw);
      await tap(page, btn(page, /Set up Passwords/));
      await page.waitForTimeout(1200);
      await blurKey(page);
      await say('Onedesk shows your recovery key once. Copy it or save it as a file, and keep it safe. (Blurred here.)', 3200);
      await tap(page, page.getByText(/kept my recovery key/));
      await tap(page, btn(page, /^Done$/));
      await say('Now add a login.', 600);
      await tap(page, btn(page, /Add login/));
      const box = dialog(page).getByRole('textbox');
      await tap(page, box.nth(0));
      await type(page, 'Example Library');
      await tap(page, box.nth(1));
      await type(page, 'library.example.com');
      await tap(page, box.nth(2));
      await type(page, 'alex@example.com');
      await say('Make a strong password with the wand.', 600);
      await tap(page, dialog(page).getByRole('button', { name: /Make a password/ }));
      await page.waitForTimeout(800);
      await tap(page, page.getByRole('button', { name: /Use this password/ }));
      await tap(page, dialog(page).getByRole('button', { name: /Save login/ }));
      await say('The login is saved, scrambled with your master password.', 2600);
    },
  },
  {
    id: 'v-calendar',
    run: async (page, { say, base }) => {
      await open(page, base, '/calendar');
      await say('The Calendar shows tasks on their days, with trips and reminders.', 2400);
      await say('Switch to Week or Day.', 500);
      await tap(page, page.getByRole('button', { name: 'Week', exact: true }).or(page.getByText('Week', { exact: true })).first());
      await page.waitForTimeout(1800);
      await tap(page, page.getByRole('button', { name: 'Day', exact: true }).or(page.getByText('Day', { exact: true })).first());
      await page.waitForTimeout(1800);
      await say('Back to the month. The arrows move to the next or previous one.', 600);
      await tap(page, page.getByRole('button', { name: 'Month', exact: true }).or(page.getByText('Month', { exact: true })).first());
      await page.waitForTimeout(1600);
    },
  },
  {
    id: 'v-reminders',
    run: async (page, { say, base }) => {
      await open(page, base, '/reminders');
      await say('Reminders. Choose New reminder.');
      await tap(page, btn(page, /New reminder/));
      await type(page, 'Stretch break');
      await say('Pick a time.', 600);
      await tap(page, dialog(page).getByRole('button', { name: /In 1 hour/ }));
      await say('Ring as an alarm makes the apps ring until you stop it.', 1800);
      await tap(page, dialog(page).getByRole('button', { name: /Set reminder/ }));
      await say('It is on, with its switch to turn it off.', 2400);
    },
  },
  {
    id: 'v-tickets',
    run: async (page, { say, base, fixtures }) => {
      await open(page, base, '/tickets');
      await say('Tickets. Choose Add ticket and pick the ticket file.');
      const chooser = page.waitForEvent('filechooser');
      await tap(page, btn(page, /Add ticket/));
      await (await chooser).setFiles({ name: 'Train ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fixtures.ticketBytes) });
      await page.waitForTimeout(2500);
      await say('Onedesk reads the route, date, time, seat and booking number. Check them.', 3200);
      await say('Choose when to be reminded before departure, then save.', 900);
      await dialog(page).getByText('Remind me').first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(1200);
      await tap(page, dialog(page).getByRole('button', { name: /Save ticket/ }));
      await say('The ticket is listed by its month of travel, and the trip is on the Reminders page.', 3000);
    },
  },
  {
    id: 'v-phone-tour',
    platform: 'phone',
    run: async (page, { say, base }) => {
      await open(page, base, '/');
      await say('Onedesk on a phone: Today opens the Dashboard.', 2000);
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(900);
      await say('Tasks in the bottom bar opens My Tasks.', 600);
      await tap(page, page.getByText('Tasks', { exact: true }).last());
      await page.waitForTimeout(900);
      await say('More opens every other page.', 600);
      await tap(page, page.getByText('More', { exact: true }).last());
      await page.waitForTimeout(1600);
      await tap(page, page.getByText('Notes', { exact: true }).last());
      await say('Here, Notes.', 2000);
    },
  },
];
