-- ============================================================================
-- 05_admin_profile_settings.sql
-- 4-H Club Calapan City Federation — Admin Profile Settings Schema Extension
-- Non-destructive migration for Supabase Dashboard -> SQL Editor.
-- Preserves all existing admin_users accounts and password hashes.
-- ============================================================================

BEGIN;

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS avatar_image_key TEXT,
  ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

COMMIT;
