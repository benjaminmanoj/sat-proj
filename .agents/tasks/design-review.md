# Design Review — SAT Reading & Writing Wrong-Question Tracker

Reviewed: `/.agents/tasks/design.md` against `/.agents/tasks/requirements.md`, with reference-app claims verified against `mcatproj/` source.

Verdict: **CHANGES_REQUESTED** (1 HIGH, 2 MEDIUM, 4 NIT).

The design is strong and covers the seven focus areas well. The data model matches the required column list exactly, the AI JSON contract and validation are specified, the dependent dropdown is specified, the image-storage decision is explicit and justified, graceful degradation and secrets/git handling are present, and the three-page/no-planner scope is clean. The findings below are the remaining gaps that would bite a coder working from this document alone.

---

## Findings

### 1. HIGH — The AI result key `confidence` is never mapped to the stored field `understanding`

The AI contract (`ai-tagger.js` section and the `analyze()` return type) returns an object keyed `{ domain, skill, source, specificError, explanation, confidence }`. The stored record (localStorage shape and the `wrong_questions` schema) has no `confidence` field; it has `understanding`. The validation step 5 even sanitizes a field it calls `confidence` against `UNDERSTANDING`. Nowhere does the design state that `result.confidence` becomes `question.understanding`. The `supabase-sync.js` field-mapping sentence enumerates only `sourceOther`, `whyMissed`, and `aiModelUsed` as camelCase→snake_case translations and omits this one entirely.

A coder can reasonably (a) write `confidence` straight through and end up with an `understanding` column that is always empty, or (b) invent a `confidence` column, breaking the required column list.

**Fix:** state the mapping explicitly in the AI section and the data model, e.g.:

> The AI result field `confidence` is the suggested initial value for the record's `understanding` field. On accepting AI results, the controller sets `question.understanding = result.confidence` (already validated against `UNDERSTANDING`). There is no separate `confidence` column; `confidence` exists only in the transient AI result object.

### 2. MEDIUM — Reconciliation does not push locally-newer rows back to Supabase, contradicting the edge-case claim

The Reconciliation paragraph (`store.js` + sync) describes: read localStorage, render, fetch remote, `mergeById`, **write the merged set back to localStorage**, re-render. It never writes the merged result (or locally-newer rows) **back up to Supabase**. But the Edge cases section asserts: *"Supabase enabled mid-session (user fills config and reloads) → next load reconciles localStorage into the cloud via upserts."* and *"next load reconciles localStorage into the cloud via upserts."* These two sections conflict: one specifies a localStorage-only write-back, the other promises cloud upserts.

**Fix:** pick one and specify it. Recommended rule:

> After `mergeById`, write the merged set to localStorage. Then, if `SupabaseSync.isEnabled()`, upsert every merged row whose `updatedAt` is newer than (or absent from) the remote copy back to Supabase via `saveWrongQuestion`, so a cloud that was empty/stale when sync was first enabled is backfilled. Upsert failures are caught per the Supabase-save error rule and do not block rendering.

If cloud backfill is intentionally out of scope, instead delete the "reconciles localStorage into the cloud via upserts" edge-case claim so the two sections agree.

### 3. MEDIUM — Storage-image cleanup on delete and on image-replace is unspecified

`supabase-sync.js` exposes `deleteImage(url)`, but no flow ever calls it. When the user deletes a logged question (FR #15, `app-log.js` edit/delete modal) or replaces an attached image before saving, the design does not say whether the orphaned object in the `question-images` bucket is removed. Because the bucket is public and images accumulate under `questions/<timestamp>-<rand>`, this is both an orphaned-storage leak and an unspecified flow. It also matters because `deleteImage` only works for Storage URLs, not base64 fallbacks.

**Fix:** specify the delete flow, e.g.:

> On deleting a question: if `imageUrl` is a Supabase Storage URL (starts with the project Storage origin, not `data:`), call `SupabaseSync.deleteImage(imageUrl)` best-effort (failure logged at `console.warn`, delete still proceeds). Base64 (`data:`) image URLs need no cleanup. Replacing an image before the first save does not touch Storage because nothing was uploaded yet; editing a saved question's image is out of scope for v1 (document this), or if supported, delete the old Storage object after the new upload succeeds.

### 4. NIT — The `date → date_logged` mapping is implied but not listed with the other field mappings

The field-mapping sentence in `supabase-sync.js` lists `sourceOther`, `whyMissed`, `aiModelUsed` but not `date ↔ date_logged`, even though the JS field is `date` and the column is `date_logged` (the reference app maps `date_logged: question.date`). It is inferable from the schema comment, but listing it removes doubt.

**Fix:** add `q.date ↔ date_logged` (and `q.createdAt ↔ created_at`, `q.updatedAt ↔ updated_at`) to the explicit mapping list.

### 5. NIT — `specificError`/`explanation` length cap stated as "e.g. 2000 chars"

Validation step 4 caps `specificError` and `explanation` at "(e.g. 2000 chars)", and `source_other`/`notes` likewise use "e.g." values. "e.g." makes the limit an example rather than a rule, which is exactly the "multiple valid interpretations" trap. Two coders will pick different caps.

**Fix:** fix the numbers as rules: `specificError` ≤ 500, `explanation` ≤ 2000, `source_other` ≤ 200, `notes` ≤ 2000 (or whatever is chosen) — drop "e.g." so they are binding.

### 6. NIT — `confidence` sanitization default differs from the empty-skill convention without rationale

Validation defaults an invalid `confidence` to `"kinda"` (a real value), while an invalid `skill` is cleared to `""` for the user to choose. Defaulting understanding to a middle value silently asserts a state the model did not validly produce. This is defensible (understanding is user-overridable via the toggle) but the asymmetry is unexplained.

**Fix:** one line of rationale: "confidence defaults to `kinda` rather than empty because the understanding toggle has no empty state and the user can override it immediately." No behavior change needed.

### 7. NIT — "~15MB" max upload size appears only in Input validation, not in requirements or AC

The 15MB pre-compression reject threshold is a reasonable rule but appears only in the design's Input validation section with a "~". Leaving it approximate invites inconsistent enforcement.

**Fix:** pin an exact byte threshold (e.g. `15 * 1024 * 1024`) and the exact toast text for the reject path.

---

## Verified Assumptions

These design claims were checked against actual `mcatproj/` source and hold:

- **Reference `uploadImage(file)` uses `file.name.split('.').pop()`** — confirmed at `mcatproj/supabase-sync.js:438`. It would throw/misbehave on a `canvas.toBlob` `Blob` (no `.name`). The design's rewrite to `uploadImage(blob)` deriving `ext` from `blob.type.split('/')[1]` is correct and necessary.
- **Gemini uses `gemini-2.0-flash` on the `v1` endpoint** — confirmed at `mcatproj/review.js:700` and `mcatproj/llm-refiner.js:165` (`https://generativelanguage.googleapis.com/v1/models/gemini-2.0-flash:generateContent`). No `v1beta`/`gemini-1.5` present. The design and FR #16 are consistent with the source.
- **Reference OpenAI vision call sends `model: 'gpt-4o'`, `max_tokens: 500`, no `response_format`, no `temperature`** — confirmed in `analyzeImage` at `mcatproj/review.js:659–681`. The design's OpenAI builder matches, and its decision to omit `response_format` is correctly justified.
- **Reference uses a `/\{[\s\S]*\}/` regex to extract JSON** — confirmed in `parseLLMResponse` (`llm-refiner.js:223`) and `analyzeImage` (`review.js:629`). The design's `parseJson` mirrors this.
- **Reference `saveWrongQuestion` upserts with `{ onConflict: 'id' }`** — confirmed at `mcatproj/supabase-sync.js:384`. Supports the design's `id`-uniqueness/upsert invariant.
- **Reference sync resolution and guards** — `getSupabaseUrl()`/`getSupabaseKey()` read `window.APP_CONFIG?.… || localStorage || ''` (`supabase-sync.js:6–13`), `USER_ID = 'default_user'` (:14), `isSupabaseEnabled()` returns `syncEnabled && supabaseClient !== null` (:53–55), every method early-returns on `!isSupabaseEnabled()`, and auto-init runs on `DOMContentLoaded` (:654). All match the design's description.
- **Reference OpenAI `image_url` shape** (`{ type: 'image_url', image_url: { url: <data URL> } }`) — confirmed at `review.js:673–677`, matching the design's OpenAI body.
- **Data model / schema column list** — the design's `wrong_questions` columns exactly match the required set (`id, user_id, date_logged, domain, skill, source, source_other, why_missed, specific_error, explanation, understanding, notes, image_url, ai_model_used, created_at, updated_at`), with RLS enabled, a single allow-all policy, and the shared `update_updated_at_column()` trigger. No `user_config`/`daily_logs`/`scheduled_exams` tables. Verified against the SQL block in the design.
- **Scope**: three pages (index/analysis/settings) with shared nav, no calendar/planner/exam/OCR — consistent across design and requirements.

## Unverified / Wrong Assumptions

- **`canvas.toBlob` returning `null` without throwing** — the design relies on this as "the documented failure mode." This is a correct reading of the HTML spec (callback receives `null` on encode failure; it does not throw), so the handling is sound. Not a source claim; noted for completeness.
- **The `wrong_questions` table name collides with an existing, differently-shaped table in the reference project.** The reference `mcatproj` already has a `wrong_questions` table with columns `discipline/topic/subtopic/question_manner/comfort_level` plus OCR fields (`supabase-sync.js:358–384`). The design assumes a **fresh Supabase project** where the new schema applies cleanly. This is consistent with requirements (fresh, independent project), but the design never states that the Supabase project must be new/separate from the MCAT one. If the user points the new app at the same Supabase project, `supabase-schema.sql` will not reconcile with the existing table. **Recommend** the README/schema note state: "Use a Supabase project with no pre-existing `wrong_questions` table (or a fresh project); this schema assumes the table does not already exist with different columns." This is a documentation gap, not a code defect — folded into no finding above because it is out of the design's stated scope, but flagged here so the implementer documents it.
- **No other design claim was found to be wrong.** All reference-app assertions checked resolved to the actual source.
