// ============================================
// SAT R&W Tracker - Config Example
// ============================================
// Copy this file to `config.js` and fill in your Supabase project values.
// `config.js` is gitignored and must NEVER be committed.
//
// The app works fully WITHOUT this file (localStorage-only mode): a missing
// config.js just 404s harmlessly, and every config read uses optional chaining
// on `window.APP_CONFIG`. Supabase cloud sync turns on only when both values
// below are non-empty.
//
// - SUPABASE_URL:  your project URL, e.g. "https://xxxxxxxx.supabase.co"
// - SUPABASE_KEY:  your project's PUBLISHABLE key (starts with "sb_publishable_").
//                  Find it in: Supabase Dashboard -> Project Settings -> API Keys.
//                  This is the frontend-safe, low-privilege key; access is still
//                  governed by your Row Level Security (RLS) policies.
//                  NEVER use the SECRET key (sb_secret_...) here -- it bypasses RLS
//                  and must never appear in client-side code.
//                  (Legacy projects' "anon" key also still works until Supabase
//                  retires it at the end of 2026; prefer the publishable key.)
//
// The AI API key is NOT stored here. It lives only in localStorage
// (key: sat_rw_api_key), entered from the Settings page.

window.APP_CONFIG = {
    SUPABASE_URL: '',
    SUPABASE_KEY: ''
};
