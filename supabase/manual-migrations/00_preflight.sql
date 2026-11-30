-- ============================================================================
-- 00_preflight.sql (READ-ONLY)
-- 4-H Club Calapan City Federation — Supabase PostgreSQL Preflight Inspection
-- Run this first in Supabase Dashboard -> SQL Editor.
-- This script does NOT modify any tables, data, roles, or policies.
-- ============================================================================

-- 1. Database environment summary
SELECT
  current_database() AS database_name,
  current_user AS executed_as_role,
  version() AS postgres_version,
  current_setting('TimeZone') AS server_timezone,
  NOW() AT TIME ZONE 'Asia/Manila' AS current_manila_time;

-- 2. Existing tables in public schema
SELECT
  tablename AS table_name,
  tableowner AS owner,
  rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 3. Existing columns for any application tables already present in public
SELECT
  table_name,
  ordinal_position,
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'admin_users',
    'chapters',
    'members',
    'duplicate_flags',
    'membership_records',
    'chapter_membership_history',
    'events',
    'articles',
    'farms',
    'farm_member_links',
    'farm_images',
    'external_links',
    'website_settings',
    'contact_submissions',
    'audit_logs',
    'rate_limits',
    'daily_membership_counters',
    'organization_charts',
    'organization_positions',
    'organization_officer_assignments'
  )
ORDER BY table_name, ordinal_position;

-- 4. Existing indexes in public schema
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- 5. Existing foreign key constraints in public schema
SELECT
  tc.table_name,
  tc.constraint_name,
  kcu.column_name,
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
ORDER BY tc.table_name, tc.constraint_name;

-- 6. Existing RLS policies in public schema
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 7. Existing functions in public schema
SELECT
  routine_name,
  routine_type,
  security_type
FROM information_schema.routines
WHERE specific_schema = 'public'
ORDER BY routine_name;

-- 8. Existing Supabase Storage buckets (if storage schema is enabled)
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
ORDER BY id;
