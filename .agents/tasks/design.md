# Technical Design — SAT Reading & Writing Wrong-Question Tracker

## Overview

This is a static, three-page web app that lets one student log SAT Reading & Writing questions she answered wrong, auto-tag each with a vision LLM, and view a compiled weakness analysis. It reuses the stack and visual/code patterns of the reference MCAT app (`mcatproj/`) but is a fresh, independent project with no planner, calendar, exam, or OCR features. The biggest departure from the reference app is the analysis path: `mcatproj` runs a Tesseract OCR pipeline and then feeds extracted text to an LLM; this app instead sends the screenshot image directly to a multimodal (vision) model, which is simpler, removes the Tesseract dependency, and produces better tags for the short, highlight-heavy SAT R&W screenshots. Data flows: upload/paste image → client compress → vision model returns strict JSON → user reviews/edits tags → save to localStorage (always) and Supabase (when enabled) → Analysis page aggregates.

The technology stack is locked: plain HTML5, CSS3 (hand-written, dark theme, Outfit + JetBrains Mono from Google Fonts), and vanilla ES2017+ JavaScript loaded via `<script>` tags in dependency order. No framework, no bundler, no build step, no TypeScript. Optional cloud sync uses `@supabase/supabase-js@2` from the jsDelivr CDN. Persistence is Supabase Postgres + Storage when configured, with localStorage as cache and offline fallback. There is no server component; the app is served as static files. These choices are fixed on approval.

## File layout

The repo root is `sat-rw-tracker/`. Files the implementation step will create:

```
sat-rw-tracker/
  index.html          # Log a Question (home)
  analysis.html       # Analysis / weakness breakdown
  settings.html       # Settings
  styles.css          # ported & trimmed from mcatproj/styles.css
  config.example.js   # committed placeholder config
  config.js           # gitignored, user-created (NOT committed)
  supabase-sync.js    # Supabase client + wrong_questions + image storage
  ai-tagger.js        # vision-model request builders + JSON validation
  store.js            # localStorage model, merge/reconcile, export/import
  app-log.js          # controller for index.html
  app-analysis.js     # controller for analysis.html
  app-settings.js     # controller for settings.html
  taxonomy.js         # domain→skills map, source list, why-missed list (shared constants)
  supabase-schema.sql # DB schema (run manually in Supabase SQL editor)
  README.md           # setup, written by a later step
  .gitignore
```

Script load order on each page (mirrors reference `<script>` convention): `config.js` → Supabase CDN → `taxonomy.js` → `supabase-sync.js` → `ai-tagger.js` → `store.js` → the page's `app-*.js`. `config.js` is loaded first and must be safe to be absent (see Graceful degradation). Because a missing `config.js` would 404 but not break execution, each page includes it with a plain `<script src="config.js"></script>`; the code only ever reads `window.APP_CONFIG?.…`.

`taxonomy.js` is the single source of truth for the taxonomy and lists, exported as `window.SATTaxonomy`. Every dropdown, validator, and the AI prompt derive from it so the labels cannot drift apart.

## Shared constants (`taxonomy.js`)

```js
window.SATTaxonomy = {
  DOMAINS: {
    "Information and Ideas": [
      "Central Ideas and Details",
      "Command of Evidence (Textual)",
      "Command of Evidence (Quantitative)",
      "Inferences"
    ],
    "Craft and Structure": [
      "Words in Context",
      "Text Structure and Purpose",
      "Cross-Text Connections"
    ],
    "Expression of Ideas": [
      "Rhetorical Synthesis",
      "Transitions"
    ],
    "Standard English Conventions": [
      "Boundaries",
      "Form, Structure, and Sense"
    ]
  },
  SOURCES: [
    "Bluebook (Official Practice Test)",
    "Student Question Bank (SQB)",
    "My Practice / College Board",
    "Khan Academy (Official SAT Prep)",
    "UWorld College Prep",
    "OnePrep",
    "EdisonOS",
    "LearnQ.ai",
    "Princeton Review",
    "PrepScholar",
    "Kaplan",
    "Barron's",
    "The Test Advantage",
    "Other",
    "Unknown"
  ],
  WHY_MISSED: [
    "Didn't understand the question",
    "Vocabulary gap",
    "Misread / careless error",
    "Ran out of time",
    "Narrowed to two, picked wrong",
    "Didn't know the rule/concept",
    "Other"
  ],
  UNDERSTANDING: ["get-it", "kinda", "lost"], // labels in UI: "Get it now" / "Kinda" / "Still lost"
  GEMINI_MODEL: "gemini-2.0-flash",           // single source of truth for the default Gemini model (v1 endpoint)
  OPENAI_MODEL: "gpt-4o"                       // single source of truth for the OpenAI model
};
```

Helper exports: `domainList()`, `skillsFor(domain)`, `isValidDomain(d)`, `isValidSkill(domain, skill)`, `isValidSource(s)`.

## Data model

### localStorage shape (`store.js`)

A single key `sat_rw_data` holds `{ version: 1, wrongQuestions: [ ... ] }`. Each question object:

```js
{
  id: string,            // crypto.randomUUID()
  date: "YYYY-MM-DD",    // date_logged; set to the local date at first save, not user-editable
  domain: string,        // one of 4 domains
  skill: string,         // skill within that domain
  source: string,        // exact source label or "Unknown"
  sourceOther: string,   // free text, only when source === "Other", else ""
  whyMissed: string,     // one of WHY_MISSED
  specificError: string, // short AI/user text
  explanation: string,   // AI explanation
  understanding: string, // "get-it" | "kinda" | "lost"
  notes: string,
  imageUrl: string,      // Supabase Storage public URL, or base64 data URL fallback, or "" (manual entry, no image)
  aiModelUsed: string,   // e.g. "gemini-2.0-flash" | "gpt-4o" | "" (manual, no AI)
  createdAt: string,     // ISO
  updatedAt: string      // ISO
}
```

### Supabase schema (`supabase-schema.sql`)

One table only, in the reference app's style (RLS on, allow-all policy, shared `update_updated_at_column()` trigger function). Column list and types:

```sql
-- ============================================
-- SAT R&W Wrong-Question Tracker - Supabase Schema
-- Run this in the Supabase SQL Editor
-- ============================================

CREATE TABLE IF NOT EXISTS wrong_questions (
    id            TEXT PRIMARY KEY,            -- client UUID
    user_id       TEXT NOT NULL,              -- 'default_user'
    date_logged   TEXT,                       -- 'YYYY-MM-DD', local date at first save (not user-editable)
    domain        TEXT,                       -- one of 4 SAT R&W domains
    skill         TEXT,                       -- skill within the domain
    source        TEXT,                       -- exact source label or 'Unknown'
    source_other  TEXT,                       -- free text when source = 'Other'
    why_missed    TEXT,                       -- one of the why-missed reasons
    specific_error TEXT,                      -- short concept/gap text
    explanation   TEXT,                       -- AI explanation
    understanding TEXT,                       -- 'get-it' | 'kinda' | 'lost'
    notes         TEXT,
    image_url     TEXT,                       -- Storage public URL, base64 data URL, or '' (no image)
    ai_model_used TEXT,                       -- 'gemini-2.0-flash' | 'gpt-4o' | NULL (manual)
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    updated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wrong_questions_user   ON wrong_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_date   ON wrong_questions(user_id, date_logged);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_domain ON wrong_questions(user_id, domain);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_skill  ON wrong_questions(user_id, skill);

ALTER TABLE wrong_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for wrong_questions" ON wrong_questions;
CREATE POLICY "Allow all for wrong_questions" ON wrong_questions FOR ALL USING (true);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_wrong_questions_updated_at ON wrong_questions;
CREATE TRIGGER update_wrong_questions_updated_at
    BEFORE UPDATE ON wrong_questions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
```

No `user_config`, `daily_logs`, or `scheduled_exams` tables. The permissive allow-all RLS matches the reference app and the single-user, anon-key, non-sensitive-data assumption stated in requirements.

## Supabase sync (`supabase-sync.js`)

Ported from `mcatproj/supabase-sync.js`, stripped to what this app needs. It exposes `window.SupabaseSync` with: `init()`, `configure(url,key)`, `isEnabled()`, `loadAllWrongQuestions()`, `saveWrongQuestion(q)`, `deleteWrongQuestion(id)`, `uploadImage(blob)`, `deleteImage(url)`. It keeps the same `getSupabaseUrl()/getSupabaseKey()` resolution (`window.APP_CONFIG?.… || localStorage || ''`), the `USER_ID = 'default_user'` constant, and the `isEnabled = syncEnabled && client !== null` guard. Every method returns early (empty/false/null) when `!isEnabled()` so the caller never needs to branch on config. Field mapping translates camelCase JS keys to snake_case columns exactly as the schema lists them (e.g. `q.sourceOther` ↔ `source_other`, `q.whyMissed` ↔ `why_missed`, `q.aiModelUsed` ↔ `ai_model_used`). Auto-init on `DOMContentLoaded` mirrors the reference app.

**`uploadImage(blob)` signature (do NOT copy the reference line verbatim).** The reference `uploadImage(file)` derives its extension with `file.name.split('.').pop()`, which throws `TypeError` on a `canvas.toBlob` `Blob` because a `Blob` has no `.name`. This app passes the compressed `Blob` directly and derives the extension from its MIME type instead:

```js
async function uploadImage(blob) {
  if (!isEnabled()) return null;
  try {
    const ext = (blob.type && blob.type.split('/')[1]) || 'jpg'; // "image/jpeg" -> "jpeg"
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const path = `questions/${filename}`;
    const { error } = await supabaseClient.storage.from('question-images')
      .upload(path, blob, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    return supabaseClient.storage.from('question-images').getPublicUrl(path).data.publicUrl;
  } catch (e) {
    console.warn('Image upload failed, falling back to base64:', e);
    return null; // caller stores the base64 data URL instead
  }
}
```

The path convention (`questions/<timestamp>-<rand>.<ext>`) and `getPublicUrl` usage match the reference; only the extension-derivation line changes.

**Reconciliation (`store.js` + sync):** on page load, read localStorage first and render immediately; then, if `SupabaseSync.isEnabled()`, fetch `loadAllWrongQuestions()` and call the shared `mergeById(localArr, remoteArr)` reconciler (union by `id`, newer `updatedAt` wins), write the merged set back to localStorage, and re-render. The same `mergeById` is reused by JSON import so merge semantics are identical in both paths. A Supabase read/write failure is caught, logged at `console.error`, surfaced as a toast ("Cloud sync unavailable, saved locally"), and never blocks the localStorage path. This satisfies the "list never empty due to a transient Supabase error" criterion.

## AI tagging (`ai-tagger.js`)

Exposes `window.AITagger = { analyze(imageBase64, { provider, apiKey }) }`, returning a validated result object `{ domain, skill, source, specificError, explanation, confidence }` or throwing a typed error the caller turns into a toast. Internals follow the reference app's `callGemini`/`callOpenAI` isolation: two private request-builder functions, one per provider, each responsible only for formatting the HTTP request and extracting the raw text, so a future API-format fix touches exactly one function.

### Prompt contract

The system/user prompt instructs the model to act as an SAT R&W question analyst and to return **only** a JSON object with exactly these fields and no prose:

- `domain` — exactly one of the four strings in `DOMAINS` keys.
- `skill` — exactly one skill string that belongs to the chosen `domain` (the prompt embeds the full domain→skill map so the model picks a valid pair).
- `source` — exactly one label from `SOURCES`, or `"Unknown"`. The prompt states: *"This is a screenshot with no URL metadata. Infer the source ONLY from visible text, URLs, logos, watermarks, or UI styling in the image. If you cannot identify it with reasonable confidence, return 'Unknown'."* The prompt lists the exact allowed source labels.
- `specificError` — a short phrase naming the concept/knowledge gap tested (no preamble).
- `explanation` — 2–4 sentences on what the question tests and the likely reason it was missed.
- `confidence` — one of `"get-it"`, `"kinda"`, `"lost"`, representing the model's read of how well the test-taker likely understands this (a starting value the user can override via the toggle).

The prompt embeds the taxonomy by interpolating `SATTaxonomy.DOMAINS` and `SATTaxonomy.SOURCES` so the model's allowed values and the client validator are generated from the same constants.

The model is asked for exactly these six fields and no others. In particular, the model is **never** asked for `source_other`: that field is UI-only, captured solely from the free-text input shown when the user sets `source === "Other"`, and must not appear in the prompt or the parsed JSON contract.

### Client validation / sanitization

`parseJson(raw)` extracts the first `{...}` block (`raw.match(/\{[\s\S]*\}/)`, same technique as the reference `parseLLMResponse`) and `JSON.parse`s it; any failure throws `AIError('Could not read AI response')`. Then:

1. `domain`: if `!isValidDomain(domain)` → throw `AIError` (fields stay empty/editable; non-fatal in UI).
2. `skill`: if `!isValidSkill(domain, skill)` → set `skill = ""` (user picks from the dependent dropdown).
3. `source`: if `!isValidSource(source)` → `source = "Unknown"`.
4. `specificError`, `explanation`: coerce to string and `.trim()`; cap length (e.g. 2000 chars) to protect row size.
5. `confidence`: if not in `UNDERSTANDING` → default `"kinda"`.

The returned object is always well-formed; the UI never sees raw model output.

### Per-provider request builders

Each builder sends the compressed image as base64. **The exact request body for image input must be verified against each provider's current API during implementation** — the shapes below are the intended structure and are deliberately isolated.

The default model names are single constants in `taxonomy.js` — `GEMINI_MODEL = "gemini-2.0-flash"` and `OPENAI_MODEL = "gpt-4o"` — referenced by the builders, the `aiModelUsed` value written on save, and the schema comment, so the version can never drift between places. These match the verified-working reference app (`mcatproj/review.js`, `mcatproj/llm-refiner.js`), which call `gemini-2.0-flash` on the `v1` endpoint, not `gemini-1.5-flash` on `v1beta`.

- **Gemini** (`GEMINI_MODEL = "gemini-2.0-flash"`): `POST https://generativelanguage.googleapis.com/v1/models/${GEMINI_MODEL}:generateContent?key=<API_KEY>` (note: `v1`, matching the reference), body `{ contents: [{ parts: [{ text: <prompt> }, { inline_data: { mime_type, data: <base64-no-prefix> } }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 1024 } }`. Extract `data.candidates[0].content.parts[0].text`.
- **OpenAI** (`OPENAI_MODEL = "gpt-4o"`): `POST https://api.openai.com/v1/chat/completions` with `Authorization: Bearer <API_KEY>`, body a chat message whose `content` is an array mixing `{ type: "text", text: <prompt> }` and `{ type: "image_url", image_url: { url: "data:<mime>;base64,<...>" } }`, with `max_tokens: 500`. This matches the verified reference OpenAI vision call (`analyzeImage`), which sends **no** `response_format` and relies on the `parseJson` regex extraction below; `response_format: { type: "json_object" }` is deliberately **not** used, because the reference does not use it and that mode additionally requires the literal token "json" to appear in the messages. If a later implementer wants stricter JSON mode, it is a deliberate departure to be verified against the current OpenAI API, and the prompt must then contain the word "JSON". Extract `data.choices[0].message.content`.

Both builders check `response.ok`; on failure they read the error JSON and throw `AIError(error.error?.message || '<provider> request failed')`, mirroring the reference app. The base64 payload handling differs per provider (Gemini wants the bare base64 string + mime separately; OpenAI wants a full `data:` URL), which is exactly why the two are kept separate.

## Image storage decision

**Chosen: Supabase Storage with a public-URL in `image_url`; compressed base64 data URL as the fallback.** When Supabase is enabled, the compressed image blob is uploaded to a `question-images` bucket under `questions/<timestamp>-<rand>.<ext>` (same path convention as the reference app's `uploadImage`), and only `getPublicUrl(...)` is stored in `image_url`. When Supabase is not configured, or when the upload fails, the app stores the compressed base64 data URL directly in `image_url`. Rationale: keeping only a URL keeps Postgres rows tiny and lets images load lazily, matching the reference app's approach and avoiding bloating the localStorage/export JSON with large base64 blobs; the base64 fallback preserves full offline/localStorage-only functionality so the app still works with no cloud at all. The `question-images` bucket must be created as **public** in the Supabase dashboard (documented in README); the schema file covers tables only, since Storage buckets are not created via SQL here.

**Client-side compression (`store.js` helper `compressImage(file)`):** draw the source onto a canvas scaled so the longest edge ≤ 1600px, then `canvas.toBlob(..., 'image/jpeg', 0.8)`. JPEG is used unconditionally (every mainstream browser supports JPEG encoding from a canvas); there is no speculative WebP/PNG fallback. If `toBlob` ever yields `null` (the documented failure mode — it does not throw), the compression promise rejects and the upload handler treats it as an unreadable image (toast, prior preview kept).

Because `toBlob` re-encodes to a single JPEG frame, all accepted inputs (PNG, JPEG, WebP, GIF) are normalized to one static JPEG frame **by design**: GIF animation and PNG/WebP transparency are intentionally not preserved. This is acceptable because the inputs are static question screenshots.

`compressImage` has one explicit return contract so that each of the four consumers reads a named field rather than re-deriving anything:

```js
// Returns a resolved object (never a bare Blob or bare string):
// {
//   blob,      // the compressed image/jpeg Blob  -> SupabaseSync.uploadImage(blob)
//   dataUrl,   // "data:image/jpeg;base64,AAAA..." -> preview <img>.src, and base64 fallback for image_url
//   base64,    // "AAAA..." (no "data:" prefix)     -> Gemini inline_data.data
//   mimeType,  // "image/jpeg"                       -> Gemini inline_data.mime_type; OpenAI data-URL prefix
//   width, height
// }
async function compressImage(file) { /* canvas scale -> toBlob -> FileReader.readAsDataURL -> split */ }
```

Consumer map:
- **Supabase Storage upload** uses `result.blob`.
- **Preview `<img>.src`** and the **base64 fallback written to `image_url`** (no cloud, or upload failed) use `result.dataUrl`.
- **Gemini** builder uses `result.base64` (bare, no prefix) plus `result.mimeType`.
- **OpenAI** builder uses `result.dataUrl` directly as `image_url.url`.

`compressImage` runs once per selected image, before any network call, so the same single result object feeds Storage, preview, the AI request, and the fallback without recomputation. This satisfies AC #3.

## Pages and components

All three pages share the header/nav markup (`Log Question` / `Analysis` / `Settings`, active tab marked) and the ported CSS. Toast (`#toast`), modal overlay, filter buttons, and the model toggle reuse the reference app's class names and behavior.

### `index.html` + `app-log.js` (Log a Question)
Left: upload zone (`#upload-zone`, hidden file input) supporting click, drag-drop (`dragover`/`drop` handlers), and paste (`document` `paste` event reading `clipboardData.items`), plus a preview with a remove button. Right: a model toggle (Gemini / GPT-4o, default from Settings), an "Analyze" button, and the editable analysis form: domain `<select>`, dependent skill `<select>`, source `<select>` (with a `source_other` text input shown only when "Other"), specific-error field, explanation field, a why-missed `<select>`, an understanding toggle, a notes field, and "Save". Below: a domain pie chart card (reused for quick context) and the logged-questions list with filter buttons (`All`, `This Week`, one per domain) and an edit/delete modal. Each list item shows a thumbnail when `imageUrl` is non-empty and a neutral placeholder block when `imageUrl === ""` (manual entry with no screenshot). Saving is allowed with no image attached; only the Analyze action requires one. An API-key-missing state disables Analyze and shows an inline message linking to Settings.

**Dependent-dropdown behavior:** the skill `<select>` is populated by a `renderSkillOptions(domain)` function called (a) when AI results arrive, (b) on every `change` of the domain `<select>`, and (c) when opening the edit modal. Changing the domain always clears the current skill selection and repopulates options from `SATTaxonomy.skillsFor(domain)`; if no domain is selected the skill select is disabled with a "Select a domain first" placeholder.

### `analysis.html` + `app-analysis.js` (Analysis)
Loads all questions (reconciled store), computes aggregates in memory: counts + percentages per domain and per skill, per why-missed reason, and per source. Renders a canvas pie chart of the domain split (ported `drawPie`/hover-tooltip code from `review.js`), four breakdown tables/bar lists, and a "weakest areas" highlight (top domains and skills by miss count, with percentage). Empty state when there are zero questions. Percentages are computed as `count / total` rounded to whole numbers; a guard returns the empty state when `total === 0` (prevents divide-by-zero — see edge cases).

### `settings.html` + `app-settings.js` (Settings)
API-key password input + save (localStorage key `sat_rw_api_key`), default-model radio/toggle (localStorage `sat_rw_default_model`), a read-only Supabase status line driven by `SupabaseSync.isEnabled()` ("Cloud sync enabled" vs "localStorage-only mode"), export-to-JSON (download a Blob of the store), import-from-JSON (file input → validate shape → **merge** → re-render), and a reset-data button guarded by a `confirm()` dialog.

**Import is always a non-destructive merge, never a replace.** It validates the shape, re-sanitizes each imported question through the same validators, then reconciles it into the current store with the exact same `mergeById` function used for Supabase reconciliation: union by `id`, keeping the record with the newer `updatedAt`. Import never discards existing local rows. A destructive "replace everything" is intentionally not offered here; the only destructive action is the separate reset-data button behind its `confirm()` guard.

## Error handling (per fallible operation)

- **Image decode/compression fails** (corrupt or unsupported file): recoverable. Caught in the upload handler; show toast "Couldn't read that image"; leave the previous preview untouched; not logged beyond `console.warn`. (AC #2)
- **AI request network/HTTP error** (offline, 401/403 bad key, 429, 5xx): recoverable. `AITagger.analyze` throws `AIError` with the provider message; the controller shows a toast and, for 401/403, a prompt to re-enter the key in Settings; fields remain editable so the user can tag manually. Logged at `console.error`. (AC #5, #12)
- **AI response not JSON / invalid `domain`**: recoverable. Validator throws `AIError('Could not read AI response')`; toast shown; form left empty/editable; no throw propagates. (AC #5)
- **AI `skill` invalid / `source` invalid**: sanitized silently (skill cleared, source → "Unknown"); no user-facing error. (AC #6, #7)
- **Supabase save fails**: recoverable. Caught in `saveWrongQuestion`; returns `false`; the record is already in localStorage, so the save still "succeeds" from the user's view; toast "Saved locally, cloud sync unavailable"; logged at `console.error`. (AC #10, #11)
- **Supabase load fails on startup**: recoverable. Caught; app renders from localStorage; toast once; logged. The list is never empty due to a cloud error.
- **Image upload to Storage fails**: recoverable. Fall back to storing the base64 data URL in `image_url`; logged at `console.warn`; save proceeds.
- **Import JSON malformed**: recoverable. Validate top-level shape (`version`, `wrongQuestions` array); on failure, toast "Invalid backup file" and make no changes. A valid file is merged via `mergeById` (never a destructive replace), so a successful import can only add or update rows, never delete existing ones.
- **Reset data**: destructive but user-initiated; guarded by `confirm()` before clearing localStorage (and it does not touch Supabase rows — documented so the user isn't surprised).
- **Missing `config.js` / missing library**: not an error; `window.APP_CONFIG` is simply undefined and all reads use optional chaining. (AC #11)

All catch blocks fail soft: no uncaught exception may reach the console as an unhandled rejection; async entry points (`analyze`, save, load, import) wrap their bodies in try/catch.

## Input validation rules (external inputs)

- **Uploaded image**: required to run **AI analysis**, but **optional for saving**. A question may be saved with no image (manual entry); in that case `image_url` / `imageUrl` is the empty string `""`, and the list and edit UI render a neutral placeholder (not a broken `<img>`) wherever that question's image would appear. When an image is provided it must be an image MIME type (`file.type.startsWith('image/')`); max accepted source size ~15MB before compression (reject larger with a toast); re-encoded to ≤1600px longest edge. On failure: reject, keep prior state. The Analysis page and the home list both tolerate `image_url === ""`.
- **AI API key**: optional (app works without it); type string; trimmed; stored in localStorage; empty key disables analysis. Never validated for format (providers differ); invalidity surfaces as a 401 at call time.
- **Supabase URL / anon key**: optional; strings from `config.js` or localStorage; if either is empty, sync stays disabled. No format validation beyond non-empty.
- **AI JSON response fields**: validated/sanitized exactly as in the AI section (domain strict, skill domain-consistent, source whitelist, text trimmed+capped, confidence enum).
- **`source_other` free text**: optional; only meaningful when `source === "Other"`; trimmed; capped (e.g. 200 chars).
- **Notes**: optional free text; trimmed; capped (e.g. 2000 chars) to bound row size.
- **Import file**: must parse as JSON and match `{ version:Number, wrongQuestions:Array }`; each imported question is re-sanitized through the same validators before entering the store.

## Invariant ownership

- **Taxonomy validity** (every stored `domain` is one of four; every `skill` belongs to its `domain`): owned by the client, enforced at two layers — the dependent-dropdown UI prevents invalid pairs during entry, and `store.js` re-validates via `SATTaxonomy` helpers on every save and on import. The DB column is plain `TEXT` (no CHECK constraint) because the taxonomy may need to track College Board label changes without a migration, and the single trusted client is the only writer; centralizing enforcement in `taxonomy.js` keeps one source of truth.
- **Source whitelist** (`source` is a known label or "Unknown"): owned by the client validator/dropdown, same reasoning.
- **`id` uniqueness**: owned by the client (`crypto.randomUUID()`) and enforced at the DB by `PRIMARY KEY (id)` with upsert `onConflict: 'id'`.
- **`updated_at` monotonicity**: owned by the database trigger (reference-app style), so server-side writes always stamp a fresh timestamp used by the merge-by-`updatedAt` reconciliation.
- **Single user scoping** (`user_id = 'default_user'`): owned by `supabase-sync.js`, applied on every query.

## Testability

- **Unit-testable (pure functions, no DOM/network):** `SATTaxonomy` helpers; the AI JSON validator/sanitizer (feed crafted JSON strings → assert coercion of bad domain/skill/source/confidence); the aggregation functions in `app-analysis.js` (array of questions → expected counts/percentages, including the `total === 0` guard); the shared `mergeById` reconciliation (used by both Supabase sync and JSON import — one test suite covers both); `compressImage` dimension math (the scaling calc split into a pure helper returning `{ width, height }`). These should be extracted as plain functions returning values, not reading globals, so they can be exercised with simple assertions.
- **Integration-testable:** the per-provider request builders against mocked `fetch` (assert URL, headers, body shape, and that an error response becomes an `AIError`); `supabase-sync` against a mocked `supabase` client (assert field mapping and the `!isEnabled()` early return); the upload handler's accept/reject branch with fake `File` objects.
- **Manual/browser:** drag-drop and paste capture, canvas chart rendering and hover, dependent-dropdown reset, and the full save→reload→Analysis path with and without Supabase.
Keeping validation, aggregation, and request-building as isolated functions (rather than inline in event handlers) is a deliberate choice so the logic is testable without a DOM; if any piece proves hard to test in isolation that is the signal to refactor it out of the controller.

## Graceful degradation (explicit)

The app has three capability tiers and must run in all of them without throwing:
1. **Full:** `config.js` present + API key set → cloud sync + AI tagging.
2. **No cloud:** `config.js` absent/empty → localStorage-only; Settings shows "localStorage-only mode"; images stored as base64 data URLs; everything else works.
3. **No AI:** no API key → Analyze disabled with an inline message pointing to Settings; the user tags manually via the dropdowns and saves normally.
These are independent: a user can have AI but no cloud, or cloud but no AI. All config reads use optional chaining against `window.APP_CONFIG`; all Supabase methods short-circuit on `!isEnabled()`; the AI path is only invoked behind a key check. No code path assumes any of config, network, or key is present.

## Config & secrets

`config.example.js` (committed) defines a placeholder global and documents each value:

```js
// Copy this file to config.js and fill in your Supabase project values.
// config.js is gitignored and must never be committed.
window.APP_CONFIG = {
  SUPABASE_URL: "",      // e.g. https://xxxx.supabase.co  (Project Settings → API)
  SUPABASE_ANON_KEY: ""  // the public anon key (safe for client use with RLS)
};
```

`config.js` is the user's filled copy and is gitignored. The AI API key is **not** in config; it is entered in Settings and lives only in localStorage (`sat_rw_api_key`), read from a password input, and never written to logs or any committed file. `.gitignore` contents: `config.js`, `node_modules/`, `.DS_Store`, `Thumbs.db`, editor dirs (`.vscode/`, `.idea/`), `*.swp`.

## Git setup (fresh repo)

Run `git init` inside `sat-rw-tracker/` (independent of `mcatproj`'s repo), add `.gitignore`, stage the source files (never `config.js`), and make one initial commit on branch `main`. No remote is added and nothing is pushed. The implementation step performs this after the files exist and should verify `config.js` is absent from `git status` before committing.

## Edge cases

- Zero logged questions → Analysis and the home chart show empty states; percentage math guarded against divide-by-zero.
- AI returns a valid domain but a skill from a *different* domain → skill cleared, domain kept (AC #6).
- Source "Other" selected but `source_other` left blank → saved with empty `sourceOther`; Analysis groups it under "Other".
- Question saved with no image (manual entry, or AI skipped) → `imageUrl === ""`; list/edit/Analysis render a placeholder, never a broken `<img>`.
- GIF/transparent PNG uploaded → normalized to a single opaque JPEG frame by `compressImage` (animation/transparency intentionally dropped; inputs are static screenshots).
- JSON import whose file contains an `id` already present locally → `mergeById` keeps whichever copy has the newer `updatedAt`; no row is deleted.
- Very large or very tall screenshots → compression caps the longest edge; aspect ratio preserved.
- Clipboard paste of non-image content → ignored (handler checks `item.type.startsWith('image/')`).
- Supabase enabled mid-session (user fills config and reloads) → next load reconciles localStorage into the cloud via upserts.
- Duplicate save of the same question id (edit) → upsert on `id` updates in place; `updated_at` trigger refreshes the timestamp.
- Model toggled between providers between analyses → `aiModelUsed` records whichever produced the saved tags.
- Import of a backup from a future `version` → rejected with a toast (shape check includes a known version).

## Mapping to requirements
Functional 1–3, 13–15 → `app-log.js` + upload/compress; 4–9, 16–18 → `ai-tagger.js` + dependent dropdowns; 10, 19–21 → `store.js` + `supabase-sync.js`; 22–26 → `app-analysis.js`; 27–31 → `app-settings.js`; 32 → shared nav; 33–35 → `config.example.js`, `.gitignore`, `supabase-schema.sql`, git setup. Non-functional 36–40 → Graceful degradation, Config & secrets, ported CSS, static-no-build stack, `taxonomy.js` single source of truth.

---

## Responses to design review findings

This revision addresses every finding in `design-verdict.json` (2 HIGH, 4 MEDIUM, 3 NIT). Each reference claim was re-verified against the actual source before changing the design.

1. **HIGH — `uploadImage` reads `file.name` on a `Blob` (addressed).** Confirmed in `mcatproj/supabase-sync.js`: `const ext = file.name.split('.').pop()`. The Supabase-sync section now defines `uploadImage(blob)` with the full implementation, deriving `ext` from `blob.type.split('/')[1]` and explicitly warning not to copy the reference line verbatim.

2. **HIGH — `compressImage` output type ambiguous (addressed).** The Image-storage section now pins a single return contract `{ blob, dataUrl, base64, mimeType, width, height }` with an explicit consumer map (blob→Storage, dataUrl→preview+fallback+OpenAI, base64+mimeType→Gemini). No consumer re-derives a value.

3. **MEDIUM — Gemini model/endpoint inconsistent (addressed).** Confirmed the reference uses `gemini-2.0-flash` on `v1` (`mcatproj/review.js` line 700, `llm-refiner.js` line 165). Introduced single constants `GEMINI_MODEL="gemini-2.0-flash"` / `OPENAI_MODEL="gpt-4o"` in `taxonomy.js`, referenced by the builders, the `aiModelUsed` value, and the schema comments. All `gemini-1.5-flash`/`v1beta` mentions removed from design and requirements (FR #16 updated).

4. **MEDIUM — OpenAI `response_format` presented as a port (addressed).** Confirmed the reference `analyzeImage` sends `model: 'gpt-4o'`, `max_tokens: 500`, no `response_format`, no `temperature`. The OpenAI builder now matches: `max_tokens: 500`, no `response_format`, relying on the `parseJson` regex. The design states that JSON-mode is a deliberate departure requiring the token "JSON" in the prompt and current-API verification if ever adopted.

5. **MEDIUM — image-required vs. save-without-image conflict (addressed).** Stated explicitly in Input validation, FR #13, and a new AC: an image is required only for AI analysis; a question may be saved with no image (`image_url === ""`); list/edit/Analysis render a placeholder, never a broken `<img>`.

6. **MEDIUM — import "merge/replace" ambiguous (addressed).** Import is now defined as a non-destructive **merge** only, reusing the shared `mergeById(local, remote)` reconciler (union by `id`, newer `updatedAt` wins) also used by Supabase sync. No destructive replace exists; the only destructive action remains the `confirm()`-guarded reset. AC #19 updated accordingly.

7. **NIT — `source_other` not stated as UI-only (addressed).** The AI-tagging section now states the model is never asked for `source_other`; it is captured solely from the UI free-text field shown when `source === "Other"` and must not appear in the prompt or JSON contract.

8. **NIT — GIF re-encode undocumented (addressed).** The Image-storage section and Edge cases now state all inputs (PNG/JPEG/WebP/GIF) are normalized to a single opaque JPEG frame by design; animation and transparency are intentionally not preserved because inputs are static screenshots.

9. **NIT — `date_logged` population unspecified (addressed).** Stated in the data model, schema comment, and a new AC: `date_logged` defaults to the local date at first save and is not user-editable.

Additionally, the speculative "fall back to WebP/PNG if JPEG unavailable" claim (flagged as unverified) was removed; `compressImage` uses JPEG unconditionally and treats a `null` `toBlob` result as an unreadable-image error.
