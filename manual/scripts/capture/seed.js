// Runs inside the test copy of Onedesk (page.evaluate): fills it with made-up demo data through the app's own
// services, so every screenshot shows real screens with believable content. Nothing here is real: names, places,
// logins and numbers are invented, and the vault's master password is a throwaway made for the capture run.
export async function seedApp({ masterPassword, pdfBytes, docxBytes, csvBytes }) {
  const imp = (p) => import(/* @vite-ignore */ p);
  const tasks = await imp('/src/services/taskService.js');
  const notes = await imp('/src/services/noteService.js');
  const meetings = await imp('/src/services/meetingService.js');
  const modules = await imp('/src/services/moduleService.js');
  const docs = await imp('/src/services/documentService.js');
  const reminders = await imp('/src/services/reminderService.js');
  const tickets = await imp('/src/services/ticketService.js');
  const vault = await imp('/src/services/passwordService.js');
  const settings = await imp('/src/services/settingsService.js');
  const groups = await imp('/src/services/groupService.js');
  const T = await imp('/src/utils/tables.js');
  const { db } = await imp('/src/db/database.js');

  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const hour = (h) => `${String(h).padStart(2, '0')}:00`;
  const later = (mins) => {
    const d = new Date(Date.now() + mins * 60000);
    return { date: day(0) === d.toISOString().slice(0, 10) ? day(0) : day(1), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
  };
  const out = {};

  await settings.updateSettings({ name: 'Alex' });

  // Tasks: today, earlier (carried over), later, no date and done.
  const t = async (draft) => (await tasks.createTask(draft)).id;
  out.report = await t({ title: 'Send the monthly report', dueDate: day(0), dueTime: '11:00', priority: 'high', category: 'Work', description: 'Figures from the shared sheet, then a short summary.', reminder: { mode: 'offset', offsetMin: 30 } });
  out.groceries = await t({
    title: 'Buy groceries',
    dueDate: day(0),
    dueTime: '18:30',
    priority: 'medium',
    category: 'Personal',
    subtasks: [{ title: 'Milk', done: true }, { title: 'Bread' }, { title: 'Tomatoes' }, { title: 'Coffee' }],
  });
  await t({ title: 'Call the plumber about the kitchen tap', dueDate: day(0), dueTime: '15:00', priority: 'medium', category: 'Projects' });
  await t({ title: 'Evening walk', dueDate: day(0), dueTime: '19:30', priority: 'low', category: 'Health', recurrence: 'daily' });
  await t({ title: 'Read chapter 4 of the course', dueDate: day(0), priority: 'low', category: 'Learning' });
  out.pending1 = await t({ title: 'Renew the car insurance', dueDate: day(-1), priority: 'high', category: 'Personal' });
  out.pending2 = await t({ title: 'Reply to the landlord', dueDate: day(-2), priority: 'medium', category: 'Personal' });
  await t({ title: 'Plan the team offsite', dueDate: day(2), dueTime: '10:00', priority: 'medium', category: 'Work' });
  await t({ title: 'Dentist appointment', dueDate: day(3), dueTime: '09:30', priority: 'high', category: 'Health' });
  await t({ title: 'Pay the electricity bill', dueDate: day(5), priority: 'medium', category: 'Personal', recurrence: 'monthly' });
  await t({ title: 'Book flights for the holiday', dueDate: day(8), priority: 'low', category: 'Personal' });
  await t({ title: 'Learn the new spreadsheet formulas', priority: 'low', category: 'Learning' });
  await t({ title: 'Sort out the photo library', priority: 'low' });
  for (const title of ['Water the plants', 'Back up the laptop', 'Send the invoice to Studio North']) {
    const id = await t({ title, dueDate: day(0), priority: 'medium' });
    await tasks.setTaskDone(id, true);
  }
  // The rollover marks earlier unfinished tasks as carried over, as it does when the date changes.
  await tasks.rolloverTasks(day(0));

  // Notes
  const note = (title, html, text, extra = {}) => notes.createNote({ title, content: html, contentText: text, ...extra });
  out.noteKitchen = (
    await note(
      'Kitchen renovation ideas',
      '<h2>What we want</h2><ul><li>More light over the worktop</li><li>A deeper sink</li><li>Open shelves by the window</li></ul><h2>Before we start</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Measure the walls</p></li><li data-type="taskItem" data-checked="false"><p>Get three quotes</p></li><li data-type="taskItem" data-checked="false"><p>Choose the tiles</p></li></ul><blockquote><p>Budget: keep it under the amount in the Home module.</p></blockquote>',
      'What we want More light over the worktop A deeper sink Open shelves by the window Before we start Measure the walls Get three quotes Choose the tiles',
      { tags: ['home', 'ideas'], category: 'Projects', pinned: true, linkedTaskIds: [] },
    )
  ).id;
  await note('Book list', '<p>Books friends recommended this year.</p><ul><li>The Long Way Home</li><li>Notes on Small Gardens</li><li>A Year of Bread</li></ul>', 'Books friends recommended this year. The Long Way Home Notes on Small Gardens A Year of Bread', { tags: ['reading'], category: 'Learning' });
  await note('Weekly review', '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Clear the inbox</p></li><li data-type="taskItem" data-checked="false"><p>Plan next week</p></li></ul><p>Wins: finished the course module.</p>', '[x] Clear the inbox [ ] Plan next week Wins: finished the course module.', { tags: ['review'], category: 'Work' });
  await note('Gift ideas', '<ul><li>Sam: a plant stand</li><li>Priya: cooking class</li></ul>', 'Sam: a plant stand Priya: cooking class', { tags: ['ideas'], category: 'Personal' });

  // Meetings
  const sync = await meetings.createMeeting({
    title: 'Website relaunch: weekly sync',
    date: day(0),
    time: '14:00',
    duration: 30,
    attendees: ['Sam Rivera', 'Priya Nair', 'Jordan Lee'],
    questions: [
      { text: 'Is the new home page design signed off?', answer: 'Yes, signed off on Monday. Small change to the header colour.' },
      { text: 'When can the content team start moving pages?' },
      { text: 'Who checks the forms on phones?', waitingFor: 'Jordan Lee', waitingSince: new Date().toISOString() },
      { text: 'Do we keep the old blog addresses working?' },
    ],
  });
  out.meeting = sync.id;
  await meetings.createMeeting({ title: 'One-to-one with Sam', date: day(2), time: '10:30', duration: 30, attendees: ['Sam Rivera'], questions: ['How is the workload this month?', 'Anything blocking you?', 'Training you would like next quarter?'] });
  await meetings.createMeeting({ title: 'Client call: Studio North', date: day(-3), time: '16:00', duration: 45, attendees: ['Mia Chen'], questions: [{ text: 'Confirm the delivery date', answer: 'End of next month.' }, { text: 'Agree the payment terms', answer: '30 days from the invoice.' }] });

  // Modules and tables
  const status = (labels) => labels.map((l) => T.newOption(l));
  const cols = [T.newColumn('Item'), { ...T.newColumn('Status', 'status'), options: status(['Pending', 'In progress', 'Completed']) }, T.newColumn('Qty', 'number'), T.newColumn('Unit price', 'number'), T.newColumn('Total'), T.newColumn('Due', 'date'), T.newColumn('Remarks')];
  const opt = (label) => cols[1].options.find((o) => o.label === label).id;
  const [item, st, qty, price, total, due, remarks] = cols.map((c) => c.id);
  const rows = [
    { section: 'Kitchen' },
    ['Worktop', 'Completed', 1, 850, day(-6), 'Oak, fitted'],
    ['Sink and tap', 'In progress', 1, 320, day(2), 'Deeper sink'],
    ['Wall tiles', 'Pending', 14, 22, day(6), 'Choose colour'],
    ['Shelf brackets', 'Pending', 6, 9, day(6), ''],
    { section: 'Living room' },
    ['Paint (litres)', 'Completed', 10, 14, day(-10), 'Warm white'],
    ['Curtain rails', 'In progress', 2, 38, day(1), ''],
    ['Floor lamp', 'Pending', 1, 120, day(12), 'Reading corner'],
  ].map((r, i) =>
    r.section !== undefined
      ? r
      : { cells: { [item]: r[0], [st]: opt(r[1]), [qty]: r[2], [price]: r[3], [total]: `=C${i + 1}*D${i + 1}`, [due]: r[4], ...(r[5] ? { [remarks]: r[5] } : {}) } },
  );
  const home = await modules.createModule({ title: 'Home renovation', subtitle: 'Kitchen and living room', tables: [{ title: 'Shopping list', subtitle: 'What to buy and what it costs', table: T.buildTable(cols, rows) }] });
  out.module = home.module.id;
  out.table = home.tables[0].id;
  const c2 = [T.newColumn('Task'), { ...T.newColumn('Status', 'status'), options: status(['Pending', 'In progress', 'Completed']) }, T.newColumn('Owner'), T.newColumn('Due', 'date')];
  const o2 = (l) => c2[1].options.find((o) => o.label === l).id;
  await modules.addTables(home.module.id, [
    {
      title: 'Jobs and trades',
      table: T.buildTable(c2, [
        { cells: { [c2[0].id]: 'Electrician: new sockets', [c2[1].id]: o2('Completed'), [c2[2].id]: 'Volt & Co', [c2[3].id]: day(-4) } },
        { cells: { [c2[0].id]: 'Plumber: sink', [c2[1].id]: o2('In progress'), [c2[2].id]: 'Flowline', [c2[3].id]: day(2) } },
        { cells: { [c2[0].id]: 'Tiler', [c2[1].id]: o2('Pending'), [c2[2].id]: '', [c2[3].id]: day(9) } },
      ]),
    },
  ]);
  const c3 = [T.newColumn('Topic'), { ...T.newColumn('Status', 'status'), options: status(['Pending', 'In progress', 'Completed']) }, T.newColumn('Notes')];
  const o3 = (l) => c3[1].options.find((o) => o.label === l).id;
  const course = await modules.createModule({
    title: 'Spanish course',
    subtitle: 'Evening classes, level A2',
    tables: [{ title: 'Lessons', table: T.buildTable(c3, ['Greetings', 'Numbers and time', 'At the market', 'Travel', 'Past tense'].map((x, i) => ({ cells: { [c3[0].id]: x, [c3[1].id]: o3(i < 2 ? 'Completed' : i === 2 ? 'In progress' : 'Pending'), [c3[2].id]: '' } }))) }],
  });
  await modules.createModule({ title: 'Team offsite', subtitle: 'Two days in June', tables: [] });
  const g = await groups.addGroup('modules', 'Home');
  await groups.putInGroup(home.module.id, g.id || g);
  await groups.setPinned(home.module.id, true);
  const g2 = await groups.addGroup('modules', 'Learning');
  await groups.putInGroup(course.module.id, g2.id || g2);

  // Documents: folders, and a few files made for the capture run.
  const travel = await docs.createFolder('Travel');
  const homeDocs = await docs.createFolder('Home');
  await docs.createFolder('Receipts', homeDocs.id);
  await docs.createFolder('Manuals', homeDocs.id);
  const file = (bytes, name, type) => new File([new Uint8Array(bytes)], name, { type });
  await docs.addFiles(travel.id, [
    file(pdfBytes, 'Holiday itinerary.pdf', 'application/pdf'),
    file(docxBytes, 'Packing list.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    file(csvBytes, 'Trip budget.csv', 'text/csv'),
  ]);
  out.travelFolder = travel.id;

  // Reminders
  const soon = later(90);
  await reminders.saveReminder(null, { title: 'Take the medicine', dueDate: soon.date, dueTime: soon.time, recurrence: 'daily', alarm: true });
  await reminders.saveReminder(null, { title: 'Gym', dueDate: day(1), dueTime: '07:00', recurrence: 'days', repeatDays: [1, 3, 5], alarm: true });
  await reminders.saveReminder(null, { title: 'Call Mum', dueDate: day(0) , dueTime: '20:00', recurrence: 'weekly', alarm: false }).catch(() => reminders.saveReminder(null, { title: 'Call Mum', dueDate: day(1), dueTime: '20:00', recurrence: 'weekly', alarm: false }));
  const off = await reminders.saveReminder(null, { title: 'Water the garden', dueDate: day(1), dueTime: '18:00', recurrence: 'none', alarm: false });
  await reminders.setReminderOn(off.id, false);

  // Tickets
  const ticketPdf = file(pdfBytes, 'Train ticket.pdf', 'application/pdf');
  await tickets.addTicket(ticketPdf, { mode: 'train', from: 'Chennai Central', to: 'Bengaluru', date: day(4), time: '06:00', endDate: day(4), endTime: '11:00', operator: '', seat: 'C4, 32', pnr: '4521 873 960', travellers: ['Alex', 'Sam Rivera'], remindBefore: '120' });
  await tickets.addTicket(file(pdfBytes, 'Bus ticket.pdf', 'application/pdf'), { mode: 'bus', from: 'Bengaluru', to: 'Mysuru', date: day(6), time: '09:15', endDate: day(6), endTime: '12:30', operator: '', seat: '14', pnr: 'BX20981', travellers: ['Alex'], remindBefore: '60' });
  await tickets.addTicket(file(pdfBytes, 'Flight ticket.pdf', 'application/pdf'), { mode: 'flight', from: 'Bengaluru', to: 'Goa', date: day(20), time: '13:40', endDate: day(20), endTime: '15:05', operator: '', seat: '17A', pnr: 'QX7KD2', travellers: ['Alex', 'Priya Nair'], remindBefore: '1440' });

  // Passwords: a throwaway master password and made-up logins on example addresses.
  if (masterPassword) {
    await vault.setUpVault(masterPassword);
    for (const l of [
      { name: 'Example Mail', url: 'https://mail.example.com', username: 'alex@example.com', password: 'Tq8#rLm2-vXe9pWz' },
      { name: 'Example Bank', url: 'https://bank.example.com', username: 'alex.demo', password: 'Kd4!zR8u#Nq1sYb6' },
      { name: 'Streaming', url: 'https://watch.example.org', username: 'alex@example.com', password: 'sunshine1' },
      { name: 'Electricity account', url: 'https://power.example.net', username: 'alex-home', password: 'sunshine1' },
      { name: 'Online shop', url: 'https://shop.example.com', username: 'alex@example.com', password: 'Hm3$eW7k!pZ2' },
    ]) await vault.saveLogin(l);
  }
  return out;
}
