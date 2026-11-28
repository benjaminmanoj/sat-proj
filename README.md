# SAT Reading & Writing Wrong-Question Tracker

A small static web app for logging SAT Reading & Writing questions you got wrong,
tagging them (by source, domain/skill, and why-missed reason), and reviewing an
analysis that shows which areas need targeted practice. It is adapted from an
MCAT review tool and scoped to SAT R&W only.

The app is three plain HTML pages backed by vanilla JavaScript — no framework,
bundler, or build step:

- `index.html` — log a wrong question (upload/drag/paste an image, tag it, save)
- `analysis.html` — aggregated breakdown of missed questions by category
- `settings.html` — API key, Supabase status, and data export/import/reset

## Setup

1. **Supabase config (optional — enables cloud sync).**
   Copy the example config and fill in your project values:

   ```sh
   cp config.example.js config.js
   ```

   Then edit `config.js` and set `SUPABASE_URL` and `SUPABASE_KEY`
   (Supabase dashboard → Project Settings → API Keys). Use the **publishable**
   key (`sb_publishable_...`), which is the frontend-safe, low-privilege key —
   access is still controlled by your Row Level Security policies. **Never** put
   the **secret** key (`sb_secret_...`) here; it bypasses RLS and must stay
   server-side only. (Older projects still have a legacy `anon` key, which also
   works until Supabase retires it at the end of 2026; the app accepts it under
   the legacy `SUPABASE_ANON_KEY` name too, but prefer the publishable key.)
   `config.js` is gitignored and must **never** be committed. The app works
   fully without it (see [Capability tiers](#capability-tiers)).

2. **Database schema.** In the Supabase dashboard, open the SQL editor and run
   the contents of `supabase-schema.sql`. This creates the table, row-level
   security policy, and update trigger.

3. **Storage bucket.** In the Supabase dashboard → Storage, create a **public**
   bucket named `question-images`. This bucket is **not** created by the SQL
   script and must be created manually. Uploaded question images are stored
   here; their public URL is saved on each question.

4. **AI API key (optional — enables auto-tagging).** Open the app's **Settings**
   page and paste a Google Gemini or OpenAI API key. The key is stored only in
   your browser's `localStorage` (`sat_rw_api_key`); it is never written to a
   file and never committed. Without a key, tagging is done manually.

## Running the app

There is no build step. Open the HTML files directly, or serve the folder
statically (recommended, so relative script paths and fetches behave):

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. A missing `config.js` produces a harmless
404 and does not break the app.

## Capability tiers

The app runs in three tiers and degrades gracefully — it never throws when a
dependency is absent:

1. **Full** — `config.js` present with valid values **and** an API key set in
   Settings: cloud sync via Supabase plus AI auto-tagging.
2. **No cloud** — `config.js` absent or empty: localStorage-only mode. Images
   are kept as base64 data URLs, everything else works, and Settings shows a
   "localStorage-only mode" indicator.
3. **No AI** — no API key: the Analyze action is disabled with an inline message
   pointing to Settings; you tag questions manually from the dropdowns and save
   normally.

These are independent — you can have AI without cloud, or cloud without AI.

## Data reset

The reset-data button in Settings clears **local** data only (this browser's
`localStorage`). It does **not** delete rows stored in Supabase. To remove cloud
data, delete the rows in the Supabase dashboard.
