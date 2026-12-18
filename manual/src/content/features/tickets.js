export const TICKETS = [
  {
    id: 'add-ticket',
    module: 'tickets',
    title: 'Add a ticket',
    summary: 'Upload a ticket file: Onedesk reads the route, date, time, seat and booking number.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-18',
    video: 'v-tickets',
    keywords: ['upload ticket', 'pdf ticket', 'pnr', 'train', 'bus', 'flight', 'remind me'],
    purpose: [
      'Onedesk reads the text of a PDF (its first 3 pages), text, web page or email file. It finds the kind of trip, From and To, the departure and arrival, the PNR or booking number, the seat and the travellers.',
      'Pictures are kept with the ticket but not read: fill those details in yourself.',
    ],
    steps: {
      all: [
        { text: 'Open [[Tickets]] ({{I}}) and choose [[Add ticket]], or drop the file on the page (computer).', shot: 'tickets-d' },
        { text: 'Check what was read in **Add a ticket**: kind, **From**, **To**, departure and arrival dates and times, **Seat** and **PNR or booking number**.', shot: 'ticket-dialog-d' },
        'Add the **Travellers** (called **Passengers** for trains and flights): type a name and press {{Enter}}. People from earlier tickets are offered.',
        'Choose **Remind me**: from at departure to 2 days before (1 hour before unless you change it), or **No reminder**. The line under it says when it will ring.',
        'Choose [[Save ticket]]. The reminder is on the Reminders page and the trip shows in the Calendar.',
      ],
    },
    notes: ['A ticket file can be up to 25 MB.', 'Choose a ticket to open its file again.'],
    issues: [
      {
        problem: "Couldn't read the details",
        message: "Couldn't read the details from this file. Fill them in below.",
        cause: 'The file is a picture, or its text is not laid out in a way Onedesk recognises.',
        fix: ['Fill in **From**, **To** and the **Departure date** yourself, then save.'],
      },
      {
        problem: 'The arrival is before the departure',
        message: 'The arrival is before the departure.',
        fix: ['Check the **Arrival date** and time; clear them if the ticket has none.'],
      },
    ],
    related: ['tickets-list', 'trip-reminders'],
  },
  {
    id: 'tickets-list',
    module: 'tickets',
    title: 'Your tickets and trips',
    summary: 'Find tickets by kind or traveller, change the date order, and see your trips on a timeline.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-17',
    keywords: ['traveller filter', 'sort tickets', 'trips timeline', 'past trips'],
    purpose: ['Tickets are grouped by month of travel. Past trips are dimmed. The **Trips** panel lists them in date order with "today", "tomorrow" or "in 3 days".'],
    steps: {
      all: [
        'Choose **All**, **Bus**, **Train** (and **Flight** or **Other** once used) to show one kind.',
        'Pick a person in the traveller list (it starts on **Everyone**) to see only their tickets.',
        'Choose [[Latest first]] / [[Earliest first]] to change the order.',
        'Choose a ticket\'s Edit button to change it, attach another file, or [[Delete]] it. Deleting has [[Undo]].',
      ],
    },
    related: ['add-ticket', 'calendar-views'],
  },
];
