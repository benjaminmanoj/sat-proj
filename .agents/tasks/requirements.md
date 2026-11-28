# Requirements — SAT Reading & Writing Wrong-Question Tracker

## Summary

A standalone web app for a high-school student to log SAT Reading & Writing (R&W) questions she gets wrong, auto-tag them with an AI vision model, and review a compiled analysis of where she struggles so she can target her practice. The user uploads a screenshot of a missed question; a user-selectable vision model (Gemini or GPT-4o, using the user's own API key) reads the image, classifies it into the official College Board R&W domain and skill, infers the source from any visible branding in the pixels, and writes a short explanation of the likely knowledge gap. The user reviews/edits the tags, picks a "why I missed it" reason, and saves. Saved questions persist to Supabase with a localStorage fallback. An Analysis page compiles everything into weakness breakdowns by domain, skill, why-missed reason, and source.

The app is adapted from the reference MCAT app (`mcatproj/`) for stack and UI patterns but is a fresh, separate project in its own git repo at `sat-rw-tracker/`. It carries over no MCAT planner/calendar/exam features — there is no scheduling in this app.

Stack is fixed: plain HTML/CSS/vanilla JS, no build step, no framework, no bundler, scripts loaded via `<script>` tags; optional Supabase sync via the `@supabase/supabase-js@2` CDN; localStorage for cache and offline fallback.

### Assumptions
- Single user ("default_user" convention, as in the reference app). No authentication; Supabase access uses the anon key with permissive RLS. The data is one high-schooler's study log, not sensitive, and this matches the reference app's model.
- "Source inference from the URL" from the original request is reinterpreted: an uploaded screenshot carries no URL metadata, so the AI infers the source only from visible text, branding, watermarks, logos, or UI styling in the pixels, and returns "Unknown" when it cannot tell. This is stated explicitly to the model in the prompt.
- The AI returns exactly one domain, one skill belonging to that domain, and one source label from the fixed list (or "Unknown").
- The "understanding confidence" toggle (get-it / kinda / lost) from the reference app is retained, relabelled for R&W.
- No GitHub remote is created or pushed; the repo stays local.

## Functional Requirements

### Logging a question (`index.html`)
1. The user can add a screenshot of a missed question by clicking an upload zone to pick a file, dragging-and-dropping a file onto the zone, or pasting an image from the clipboard.
2. Accepted inputs are raster images (PNG, JPEG, WebP, GIF). A preview of the chosen image is shown, with a control to remove/replace it.
3. Large screenshots are downscaled and compressed client-side before any storage or AI call, so stored rows stay small.
4. The user can select the AI provider for analysis (Gemini or GPT-4o) via a toggle; the default comes from Settings.
5. On analysis, the app sends the (compressed) image as base64 to the selected vision model and receives a strict-JSON response with: `domain`, `skill`, `source`, `specificError`, `explanation`, `confidence`.
6. The app validates and sanitizes the AI response: `domain` must be one of the four official domains; `skill` must belong to the returned domain (else it is cleared for the user to pick); `source` must be an exact label from the source list or "Unknown" (else coerced to "Unknown"); `specificError` and `explanation` are trimmed text; `confidence` is one of get-it/kinda/lost (else defaulted).
7. The analysis result populates editable fields: a domain dropdown, a skill dropdown, a source dropdown, a read-only-then-editable specific-error field, and an explanation field.
8. The skill dropdown is a dependent dropdown: its options are only the skills of the currently selected domain, and it resets when the domain changes.
9. When source is "Other", a free-text field becomes available for the user to name the source.
10. The user selects one "why I missed it" reason from a fixed single-choice list.
11. The user sets an understanding level via a three-way toggle (get-it / kinda / lost).
12. The user can add optional free-text notes.
13. Saving persists the question with all fields plus date, the AI model used, and the stored image reference. An image is required only to run AI analysis; a question may be saved without an image (manual entry), in which case the image reference is stored as an empty string and the list/edit UI renders a placeholder rather than a broken image.
14. The home page lists logged questions, newest first, and supports filtering by domain (and an "All" / recent filter), mirroring the reference app's filter-button pattern.
15. Each listed question can be opened to edit any field (including re-picking domain/skill/source/why-missed/understanding/notes) or deleted.

### AI tagging
16. The app supports two providers behind one small request-builder function each: Gemini (default `gemini-2.0-flash` on the `v1` endpoint, matching the verified reference app) and OpenAI (`gpt-4o`). Each builder sends the image as base64 and requests strict JSON.
17. The exact provider request format for image input is verified against each provider's current API at implementation time; the two builders are isolated so a change to one does not affect the other.
18. The AI key is supplied by the user in Settings, stored in localStorage via a password field, and never committed or logged.

### Persistence & sync
19. Saved questions are written to a Supabase `wrong_questions` table when Supabase is configured, and always mirrored to localStorage.
20. On load, the app reads from Supabase when enabled and falls back to localStorage otherwise; the two are reconciled so the list is never empty due to a transient Supabase error.
21. Images are stored per the image-storage decision in the design (Supabase Storage public URL preferred, compressed base64 data URL fallback); only the resulting reference is kept in `image_url`.

### Analysis (`analysis.html`)
22. The Analysis page compiles all logged questions and shows counts and percentages per domain and per skill.
23. It renders a chart of the domain breakdown (canvas pie chart, matching the reference app's pattern).
24. It shows a breakdown by why-missed reason and a breakdown by source.
25. It highlights the weakest areas (the domains/skills with the most misses).
26. With no questions logged, it shows a clear empty state instead of erroring.

### Settings (`settings.html`)
27. The user can enter and save the AI API key (password field, stored in localStorage).
28. The user can choose the default model (Gemini or GPT-4o).
29. The page shows the Supabase connection status (configured/enabled vs. localStorage-only).
30. The user can export all data to a JSON file and import data from a JSON file.
31. The user can reset/clear all local data (with a confirmation step).

### Navigation
32. Every page shows nav tabs: "Log Question", "Analysis", "Settings", with the current page marked active.

### Project setup
33. `config.js` holds `SUPABASE_URL` and `SUPABASE_ANON_KEY`, is gitignored, and is created by copying a committed `config.example.js` that contains placeholders and comments. No real keys are hardcoded anywhere.
34. The app is a fresh independent git repo rooted at `sat-rw-tracker/` (its own `git init`, independent of `mcatproj`), with a `.gitignore` covering `config.js`, `node_modules`, and OS cruft, and an initial commit on branch `main`. No remote is created or pushed.
35. A new `supabase-schema.sql` defines the `wrong_questions` table with RLS enabled, permissive allow-all policies, and an `updated_at` trigger, in the reference app's style. No MCAT planner/exam tables are included.

## Non-Functional Requirements
36. **Graceful degradation:** the app must fully function with no `config.js` and no API key (localStorage-only mode), never throwing an uncaught error. Missing Supabase shows a localStorage-only status; missing API key disables AI analysis with a clear message and lets the user tag manually.
37. **Secrets hygiene:** no API keys or Supabase keys committed to the repo or written to console logs.
38. **Visual consistency:** reuse the reference app's design language — Outfit + JetBrains Mono fonts, dark theme, upload zone, toast, modal, filter buttons, canvas chart.
39. **No external build tooling:** the app runs by opening the HTML files / serving the static folder; no compilation.
40. **Taxonomy fidelity:** the domain/skill taxonomy and the source list must match the exact official labels specified below; no invented categories.

## Acceptance Criteria (EARS-style, testable)

1. WHEN the user clicks the upload zone, drag-drops an image file, or pastes an image, THE SYSTEM SHALL display a preview of that image and enable analysis.
2. IF the selected file is not a supported raster image, THEN THE SYSTEM SHALL reject it with a toast message and SHALL NOT alter the current preview.
3. WHEN an image is selected, THE SYSTEM SHALL downscale it so its longest edge is at most 1600px and re-encode it as JPEG (quality ≈ 0.8) before any upload or AI request; animation and transparency are not preserved (inputs are static screenshots).
4. WHEN the user triggers analysis with a valid API key, THE SYSTEM SHALL send the compressed image as base64 to the selected provider and parse a JSON object containing `domain`, `skill`, `source`, `specificError`, `explanation`, and `confidence`.
5. IF the AI response is missing, is not valid JSON, or returns a `domain` outside the four official domains, THEN THE SYSTEM SHALL show a non-fatal error, leave fields editable/empty, and SHALL NOT throw.
6. IF the AI returns a `skill` that does not belong to the returned `domain`, THEN THE SYSTEM SHALL keep the domain and leave the skill unselected for the user to choose.
7. IF the AI returns a `source` that is not an exact label in the source list, THEN THE SYSTEM SHALL set the source to "Unknown".
8. WHEN the user changes the domain dropdown, THE SYSTEM SHALL repopulate the skill dropdown with only that domain's skills and clear any previously selected skill.
9. WHEN the user sets source to "Other", THE SYSTEM SHALL reveal a free-text field, and the saved record SHALL store that text in `source_other`.
10. WHEN the user saves a question, THE SYSTEM SHALL persist all fields (domain, skill, source, source_other, why_missed, specific_error, explanation, understanding, notes, image reference, ai_model_used, date) to localStorage, and additionally to Supabase WHEN Supabase is enabled.
11. WHEN the user saves a question with no image attached, THE SYSTEM SHALL save the record with an empty image reference and SHALL render a placeholder (not a broken image) wherever that question's image would appear; `date_logged` SHALL default to the local date at first save and is not user-editable.
12. WHILE Supabase is not configured (no `config.js` values and nothing in localStorage), THE SYSTEM SHALL operate in localStorage-only mode, show a "localStorage-only" status in Settings, and SHALL NOT throw.
13. WHILE no API key is set, THE SYSTEM SHALL disable AI analysis, show a clear message prompting the user to add a key in Settings, and still allow manual tagging and saving.
14. WHEN the home page renders, THE SYSTEM SHALL list saved questions newest-first and SHALL filter the list to the chosen domain when a domain filter button is active.
15. WHEN the user opens a logged question, THE SYSTEM SHALL allow editing every tag field and deletion, persisting changes to localStorage and to Supabase when enabled.
16. WHEN the Analysis page renders with at least one question, THE SYSTEM SHALL show per-domain and per-skill counts and percentages, a domain pie chart, a why-missed breakdown, a source breakdown, and a weakest-areas highlight.
17. WHEN the Analysis page renders with zero questions, THE SYSTEM SHALL show an empty state and SHALL NOT throw.
18. WHEN the user saves an API key in Settings, THE SYSTEM SHALL store it in localStorage via a password-type field and SHALL NOT write it to the console or any committed file.
19. WHEN the user exports data, THE SYSTEM SHALL produce a downloadable JSON file containing all logged questions; WHEN the user imports a valid JSON file, THE SYSTEM SHALL merge it into the local data by `id` keeping the record with the newest `updatedAt` (never silently discarding existing rows) and refresh the views.
20. WHEN the user resets data, THE SYSTEM SHALL require a confirmation before clearing local data.
21. THE repository SHALL be a standalone git repo at `sat-rw-tracker/` with a `.gitignore` excluding `config.js`, `node_modules`, and OS cruft, and an initial commit on branch `main`, with no configured remote.
22. THE committed tree SHALL contain `config.example.js` (placeholders only) and SHALL NOT contain `config.js` or any real key.
23. THE `supabase-schema.sql` SHALL create the `wrong_questions` table with the specified columns, indexes, RLS enabled, permissive allow-all policy, and an `updated_at` trigger, with no planner/exam tables.

## Out of Scope
- Any calendar, planner, daily-log, or scheduled-exam feature from the reference MCAT app.
- The OCR/Tesseract text-extraction pipeline from the reference app (this app sends the image directly to a vision model instead).
- User authentication / multi-user accounts / per-user RLS.
- SAT Math (this app is Reading & Writing only).
- Creating or pushing a GitHub remote.
- Automated targeted-practice generation or recommendations beyond the weakness breakdown and highlight.
