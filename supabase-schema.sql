-- ============================================
-- SAT R&W Wrong-Question Tracker - Supabase Schema
-- Run this in the Supabase SQL Editor
-- ============================================

CREATE TABLE IF NOT EXISTS wrong_questions (
    id            TEXT PRIMARY KEY,           -- client UUID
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

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_wrong_questions_user   ON wrong_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_date   ON wrong_questions(user_id, date_logged);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_domain ON wrong_questions(user_id, domain);
CREATE INDEX IF NOT EXISTS idx_wrong_questions_skill  ON wrong_questions(user_id, skill);

-- Enable Row Level Security
ALTER TABLE wrong_questions ENABLE ROW LEVEL SECURITY;

-- Policy for anonymous access (single-user app using the anon key)
DROP POLICY IF EXISTS "Allow all for wrong_questions" ON wrong_questions;
CREATE POLICY "Allow all for wrong_questions" ON wrong_questions FOR ALL USING (true);

-- Function to auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger for updated_at
DROP TRIGGER IF EXISTS update_wrong_questions_updated_at ON wrong_questions;
CREATE TRIGGER update_wrong_questions_updated_at
    BEFORE UPDATE ON wrong_questions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
