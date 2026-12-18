export const NOTES = [
  {
    id: 'notes-write',
    module: 'notes',
    title: 'Write and format notes',
    summary: 'Notes that save as you type, with headings, lists, checklists, quotes and links.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    video: 'v-notes',
    keywords: ['new note', 'format', 'bold', 'heading', 'checklist', 'bullet', 'autosave', 'full screen'],
    purpose: [
      'A note has a title and a body you can format like a document. It saves by itself a moment after you stop typing; the bar at the top says **Saving** and then **Saved**.',
      'A new note is only kept once it has a title or some text, so an empty one never clutters the list.',
    ],
    where: 'Menu › [[Notes]] ({{O}}). Onedesk opens on a new note when it starts.',
    steps: {
      desktop: [
        { text: 'Open [[Notes]] and choose [[New note]].', shot: 'notes-d' },
        'Type a title in "Untitled note", then write in the body below.',
        'Use the toolbar for [[Heading 1]]–[[Heading 3]], [[Bold (Ctrl+B)]], [[Italic (Ctrl+I)]], [[Underline (Ctrl+U)]], [[Strikethrough]], [[Bullet list]], [[Numbered list]], [[Checklist]] and [[Quote]].',
        'For a link, select words, choose [[Link]], type the address and choose [[Apply]].',
        'Choose [[Full screen]] to write without distractions; {{Esc}} brings the list back.',
      ],
      phone: [
        { text: 'Open [[More]] › [[Notes]] and tap [[New note]].', shot: 'notes-p' },
        'Type a title and the text. The formatting toolbar sits above the text.',
        'Tap the back arrow ("Back to notes") to see the list again. On a phone the list and the note show one at a time.',
      ],
    },
    shortcuts: [
      { keys: '{{Ctrl+B}} / {{Ctrl+I}} / {{Ctrl+U}}', action: 'Bold / Italic / Underline' },
      { keys: '{{Ctrl+Z}} / {{Ctrl+Y}}', action: 'Undo / Redo' },
      { keys: '{{Esc}}', action: 'Leave the text (so single-key shortcuts work), then leave full screen' },
    ],
    issues: [
      {
        problem: "A note says Couldn't save",
        message: "Couldn't save: This note is too long to save.",
        cause: 'Very long notes (about half a million characters of formatted text) cannot be saved.',
        fix: ['Split the note into two notes, or move large pasted content into a file in Documents.'],
      },
      {
        problem: 'The link address is refused',
        message: 'Enter a valid web address.',
        fix: ['Type the full address, for example **example.com/page**. Onedesk adds https:// if it is missing.'],
      },
    ],
    related: ['notes-organise', 'quick-note', 'link-notes'],
  },
  {
    id: 'notes-organise',
    module: 'notes',
    title: 'Find, tag and pin notes',
    summary: 'Categories, tags, pins and search keep your notes easy to find.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['tags', 'pin note', 'category', 'search notes', 'filter notes'],
    purpose: ['Each note can have one category and up to 20 tags. Pinned notes stay at the top of the list, under **Pinned**.'],
    steps: {
      all: [
        'Under the note\'s title, choose a category in **Note category**.',
        'Type a tag in "Add tags" and press {{Enter}} or a comma. Existing tags are suggested. {{Backspace}} in the empty box removes the last tag.',
        'Choose [[Pin note]] in the bar at the top to keep the note at the top of the list.',
        'In the list, search "Search titles, text and tags", or choose **All**, **Pinned** or **Linked to tasks**, a category and a tag.',
        'To delete a note, choose [[Delete note]]. The message has [[Undo]], and the note stays in the trash in Settings.',
      ],
    },
    shots: ['notes-filter-d'],
    notes: ['A tag can be up to 30 characters.', 'A new note starts with the category and tag you were filtering by.'],
    issues: [
      {
        problem: 'No more tags can be added',
        message: 'A note can have up to 20 tags.',
        fix: ['Remove a tag you don\'t need with its cross, or use the note\'s category instead.'],
      },
    ],
    related: ['notes-write', 'categories', 'trash'],
  },
  {
    id: 'quick-note',
    module: 'notes',
    title: 'Quick note',
    summary: 'Jot something down in a second, from anywhere: the first line becomes the title.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-18',
    keywords: ['quick note', 'jot', 'n key', 'bullet', 'checklist item'],
    purpose: [
      'Quick note saves a note without opening Notes. The first line becomes the title. A line starting **- ** becomes a bullet, and a line starting **[ ]** or **[x]** a checklist item.',
      'In the notes list the preview shows them as •, ☐ and ☑.',
    ],
    where: 'Press {{N}} anywhere, choose [[Quick note]] in the sidebar, or use the Quick note panel on the Dashboard.',
    steps: {
      all: [
        { text: 'Press {{N}} (or choose [[Quick note]]). Quick add opens with [[Note]] chosen.', shot: 'quick-note-d' },
        'Type the title on the first line, and the rest below.',
        'Choose [[Save note]] or press {{Ctrl+Enter}}. The message has [[Open]] to go to the note.',
      ],
    },
    related: ['notes-write', 'quick-add'],
  },
];
