-- =================================================
-- 007: Invoice Language Preference on Profiles
-- =================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS invoice_language TEXT NOT NULL DEFAULT 'id';

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_invoice_language_check;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_invoice_language_check
  CHECK (invoice_language IN ('id', 'en'));
