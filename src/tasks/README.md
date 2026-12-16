# Tasks

A private task manager at `/tasks` on this website. It shows today's to-dos, waiting items, dated items, and hard deadlines, a timeline of projects, and a Projects page where projects are grouped into categories (Research, Teaching, and so on). A category can be deleted once it has no projects, archived ones included. The top bar has a text size control and, on the Today page, a switch between a side panel for adding tasks (on windows 1000 px and wider) and the Add button; both choices are remembered on each device. Data lives in a Supabase database and only the one signed-in owner can read or change it. The page is hidden from search engines (`noindex, nofollow`) and left out of the sitemap.

## One-time setup (site owner)

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project, open the SQL editor and run each file in `supabase/migrations/` once, in order: `0001_core.sql` (tables and row-level security), then `0002_grants.sql` (table access for signed-in users), then `0003_calendar.sql` (calendar feed).
3. Under Authentication, add one user (your email and a password). Then, in the Authentication settings, **turn off new sign-ups.** Otherwise strangers could create accounts; they could not see your rows, but they could store their own data in your project.
4. In the project's API settings, copy the Project URL and the `anon` public key.
5. On GitHub, open the repository's Settings > Secrets and variables > Actions > Variables, and add two repository variables:
   - `PUBLIC_SUPABASE_URL` = the Project URL
   - `PUBLIC_SUPABASE_ANON_KEY` = the anon public key
6. Push to `main` (or run the deploy workflow). The next build includes the settings, and `/tasks` shows the sign-in screen.
7. To use the real database on your own computer, copy `.env.example` to `.env` in the repository folder and fill in the same two lines. The `.env` file is git-ignored and never uploaded.

8. Calendar feed: run `node scripts/build_calendar_function.mjs`, which writes `dist-functions/calendar.js`. In Supabase, open Edge Functions, deploy a new function named `calendar` through the editor with that file's contents, and in the function's settings turn off JWT verification (Apple Calendar cannot sign in; the secret token in the feed address is the lock). Then, on the app's Projects page, use "Make calendar link" and "Subscribe in Calendar". Offline viewing, the export, and the feed need no other setup.

About the keys:

- The anon key is designed to be public. It ends up in the page's code, and that is expected. Privacy comes from the row-level security rules in the SQL file, which let each signed-in user see and change only their own rows.
- The `service_role` key bypasses those rules. Never put it in the repository, in `.env`, or in these GitHub variables.

Until both variables are set, the live page shows "Tasks is not set up yet."

## For developers

- `npm run dev`, then open `http://localhost:4321/tasks/?demo` for a local demo with invented sample data, kept in memory and never saved. The demo runs only when the two Supabase variables are not set.
- `npm test` runs the Vitest suite. Tests sit beside the code as `*.test.ts(x)`.
- `npm run build` builds the whole site, including `dist/tasks/index.html`.

### File map (`src/tasks/`)

| File | Purpose |
| --- | --- |
| `types.ts` | Shared types: areas (shown as "categories"), projects, entries, occurrences, snapshot |
| `dates.ts` | Day arithmetic on `YYYY-MM-DD` strings; "today" in `America/Chicago` |
| `repeat.ts` | Weekly repeats: occurrence days and outstanding occurrences |
| `today.ts` | What the Today page shows: hard deadlines, to-dos, dates, waiting |
| `timeline.ts` | Rows and bars for the timeline |
| `actions.ts` | Pure edits that return the rows to save |
| `config.ts` | Reads the two public Supabase variables and makes the client |
| `auth.ts` | Sign-in for Supabase and an always-signed-in demo |
| `useTasks.ts` | Preact hook that loads the data and applies edits |
| `fixtures.ts` | Invented sample data for tests |
| `store/store.ts` | The storage interface |
| `store/memory.ts` | In-memory store and the demo data |
| `store/supabase.ts` | Supabase store |
| `store/contract.ts` | Shared tests every store must pass |
| `ui/App.tsx` | Entry point: picks the store, sign-in gate, tabs |
| `ui/Login.tsx` | Sign-in form |
| `ui/TodayPage.tsx` | Today page |
| `ui/Timeline.tsx` | Timeline view |
| `ui/EntryForm.tsx`, `ui/entryDraft.ts` | Add and edit form and its draft logic |
| `ui/DatePicker.tsx` | Date picker |
| `ui/ProjectsPage.tsx` | Projects page |
| `ui/prefs.ts` | Per-device preferences: text size and how tasks are added |
| `ui/tasks.css` | Styles, all scoped under `.tasks-app` |

The page itself is `src/pages/tasks/index.astro`; the database schema is in `supabase/migrations/`.

### Pinned versions

Preact 10, Vitest 3, Vite 5, and TypeScript 5.9. The site runs on Astro 4, which is built on Vite 5; newer Vitest releases require a newer Vite and would clash with it. Upgrade these only together with Astro.
