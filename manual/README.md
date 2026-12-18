# Onedesk User Manual

The documentation website for Onedesk: a guide to every feature, screenshots taken from the app, silent captioned video
tutorials, separate Desktop and Mobile PDF manuals, a guide PDF for each feature, plus FAQ, troubleshooting, search and
support pages.

Built with React, Vite, React Router and Lucide icons. It lives in the app's repository, in `manual/`, and has its own
`package.json`. The app itself is not affected by it.

```
npm install
npm run dev        # http://127.0.0.1:5240
npm run build      # the site, in dist/
npm run preview    # the built site, on port 5241
npm run check      # checks the content: ids, links, screenshots, videos, PDFs
```

## What is where

```
manual/
├─ src/
│  ├─ content/              everything the site says (no layout here)
│  │  ├─ site.js            the home page text, popular guides, support links
│  │  ├─ modules.js         the parts of Onedesk, in the app's menu order
│  │  ├─ features/*.js      one file per module: its features, steps, notes, problems
│  │  ├─ gettingStarted.js  introduction, requirements, installation, setup, tours
│  │  ├─ shortcuts.js       keyboard shortcuts and touch gestures
│  │  ├─ faqs.js            questions by category
│  │  ├─ troubleshooting.js general problems (each feature's own problems are added to them)
│  │  ├─ videos.js          the video tutorials' titles, levels and features
│  │  ├─ generated/         made by the scripts below: shots.json, videos.json, manuals.json
│  │  └─ index.js           puts it together, and builds the search index
│  ├─ components/           layout and parts: sidebar, top bar, search, screenshots, lightbox, video player…
│  ├─ pages/                one per route (see src/App.jsx)
│  ├─ lib/                  text markup, search, formatting, the platform and theme choice
│  └─ styles/               tokens.css (Onedesk's colours and fonts, light and dark) and app.css
├─ public/
│  ├─ screenshots/          made by npm run capture
│  ├─ videos/               made by npm run capture (WebM, with a JPEG poster each)
│  └─ manuals/              made by npm run pdf
└─ scripts/
   ├─ capture.mjs           screenshots and videos from a test copy of the app
   ├─ capture/              seed.js (demo data), shots.js, videos.js, fixtures.js, probe.mjs
   ├─ make-pdfs.mjs         the PDF manuals
   └─ check-content.mjs     the content check
```

## Writing content

Text in the content files can use a little markup:

| Write | Shows |
|---|---|
| `[[Add row]]` | a button or menu name, as it is on screen |
| `{{Ctrl+K}}` | keys |
| `**Pending**` | bold, for a field or heading on screen |
| `(Quick add)(/features/tasks/quick-add)` | a link (also `https://…`) |

**Only document what the app does.** Every button name in `[[…]]` must be written exactly as Onedesk shows it, and
every step must be one you can follow in the app. When the app changes, change the guide in the same commit.

### Adding a feature

Add an entry to the module's file in `src/content/features/`. It gets its page, card, sidebar link, search entry,
troubleshooting entries and a place in the PDFs on its own. The fields:

| Field | |
|---|---|
| `id`, `module`, `title`, `summary` | `id` is the address: `/features/<module>/<id>` |
| `purpose` | paragraphs: what it is for |
| `where` | where to find it in the app (optional) |
| `platforms` | `['desktop', 'phone']`, or one of them; `platformNote`, `desktopLabel`, `phoneLabel` to explain |
| `steps` | `{ all: [...] }` when it works the same everywhere, or `{ desktop: [...], phone: [...] }`. A step is a string, or `{ text, shot, note }` to put a screenshot or note beside it |
| `extra` | more sections: `[{ heading, body, list, steps }]` |
| `shots` | screenshot ids for the Screenshots section |
| `video` | a video id from `videos.js` |
| `notes`, `warnings` | short callouts |
| `shortcuts` | `[{ keys, action }]` |
| `issues` | `[{ problem, message, cause, fix: [...] }]`: `message` is the app's own words |
| `related` | other feature ids |
| `keywords` | extra words people search with |
| `updated` | `yyyy-mm-dd` |

Then run `npm run check`.

## Screenshots and videos

They are taken from a **test copy** of Onedesk with made-up data, never from real data:

1. Copy the app (its `src/`, config and `node_modules`) to a folder of its own and start it **without** Supabase,
   so it never signs in or syncs:
   `VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite --port 5231 --host 127.0.0.1`
2. For the sign-in screenshot, start a second copy with a dummy address (nothing is sent anywhere):
   `VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_ANON_KEY=dummy npx vite --port 5232 --host 127.0.0.1`
3. From `manual/`: `ONEDESK_DIR=<the copy> npm run capture`

Options: `-- --only tasks-d,notes-d` for some screenshots, `-- --shots` or `-- --videos` for one kind,
`-- --video v-notes` for one video. Each screenshot is defined in `scripts/capture/shots.js`: where to go, what to do,
what to frame (`clip`) and what to number (`marks`, measured from the page so they stay right). The pictures are taken
at 9:40 in the morning of the day you run it, in a fresh browser profile filled by `scripts/capture/seed.js`.
The vault uses a throwaway master password made for the run, and the recovery key is blurred.

`scripts/capture/probe.mjs` helps when a screen changes: it prints the elements around some text, and the buttons and
fields on a page.

Playwright uses the installed Google Chrome (`channel: 'chrome'`), so no browser download is needed.

## PDF manuals

```
npm run pdf
```

builds the site, prints `/print/desktop`, `/print/phone` and `/print/feature/<id>` with Chrome into `public/manuals/`,
writes `src/content/generated/manuals.json` (size, pages, date) and builds the site again so the Download Center shows
them. Run it after changing content or screenshots.

## The live demo (Try it)

Guides and module pages have a **Try it** section: the real Onedesk in a frame, with made-up data that stays in the
reader's browser (no cloud). Readers sign in with any email, without a password: each email has its own database
in the browser (`onedesk-demo:<email>`), filled with sample data the first time (`demo/SignIn.jsx`, `demo/main.jsx`). Four guides also have a guided **Practise** exercise that watches the demo and
ticks each step off as it is done (`src/content/practice.js`). Which page each guide opens on is in `src/lib/demo.js`.

The demo is built from the app, not committed: in the repository root run `npm run demo:build` (sources in `demo/`,
config `vite.demo.config.js`). It writes `manual/public/demo/`, which the site serves at `/demo/`. Build it before
deploying, and again after an app change. Its sample data is `demo/seed.js`.

## Deploying to Vercel

The demo is not in the repository, so deploy from this folder with the Vercel CLI (`vercel deploy --prod`) after
`npm run demo:build`. A Git-connected Vercel project would deploy the site without the demo.

1. Import the repository in Vercel.
2. Set **Root Directory** to `manual`.
3. Framework preset: **Vite** (build `npm run build`, output `dist`).
4. Deploy.

`vercel.json` sends every page address to the app (so links like `/features/tasks/quick-add` open directly) and sets
how long files are cached. The Download buttons download the PDFs; "Open in the browser" shows them. The screenshots, videos and PDFs are committed files in `public/`;
nothing is generated on Vercel.

Any static host works the same way: serve `dist/`, and send unknown paths to `index.html`.

## Accessibility and layout

- Keyboard: every control can be reached with Tab; `Ctrl+K` or `/` opens search; the lightbox has arrow keys, `+`/`-`/`0`
  and `Esc`, and keeps focus inside.
- Screenshots have alt text and captions; numbered marks have a legend in text.
- Videos are silent, with captions burned in, and every one links to the written steps.
- Light and dark themes (following the system until you choose); reduced motion is respected.
- Below 900 px the sidebar becomes a drawer; below 1180 px the table of contents is hidden.
