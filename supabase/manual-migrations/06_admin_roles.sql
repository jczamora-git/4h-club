-- ============================================================================
-- 06_admin_roles.sql
-- 4-H Club Calapan City Federation — Enforce Three Admin Roles Only
-- Supported roles: super_admin | admin | staff
-- Non-destructive migration for Supabase Dashboard -> SQL Editor.
-- Preserves all existing admin accounts and password hashes.
-- ============================================================================

BEGIN;

-- Normalize any legacy role values before adding CHECK constraint
UPDATE public.admin_users
SET role = 'admin', updated_at = NOW()
WHERE role = 'editor';

UPDATE public.admin_users
SET role = 'staff', updated_at = NOW()
WHERE role = 'chapter_lead';

-- Set least-privilege default role
ALTER TABLE public.admin_users
  ALTER COLUMN role SET DEFAULT 'staff';

-- Enforce the three supported roles
ALTER TABLE public.admin_users
  DROP CONSTRAINT IF EXISTS admin_users_role_chk;

ALTER TABLE public.admin_users
  ADD CONSTRAINT admin_users_role_chk
  CHECK (role IN ('super_admin', 'admin', 'staff'));

COMMIT;
