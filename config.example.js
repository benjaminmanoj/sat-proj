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
// - SUPABASE_URL:      your project URL, e.g. "https://xxxxxxxx.supabase.co"
// - SUPABASE_ANON_KEY: your project's public anon key
//
// The AI API key is NOT stored here. It lives only in localStorage
// (key: sat_rw_api_key), entered from the Settings page.

window.APP_CONFIG = {
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: ''
};
