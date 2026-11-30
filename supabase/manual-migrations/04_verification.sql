-- ============================================================================
-- 04_verification.sql (READ-ONLY)
-- 4-H Club Calapan City Federation — Post-Migration Verification
-- Run this in Supabase Dashboard -> SQL Editor after 01, 02, and 03.
-- ============================================================================

-- 1. Check all 20 required tables exist and have RLS enabled
WITH expected_tables(table_name) AS (
  VALUES
    ('admin_users'),
    ('chapters'),
    ('members'),
    ('duplicate_flags'),
    ('membership_records'),
    ('chapter_membership_history'),
    ('events'),
    ('articles'),
    ('farms'),
    ('farm_member_links'),
    ('farm_images'),
    ('external_links'),
    ('website_settings'),
    ('contact_submissions'),
    ('audit_logs'),
    ('rate_limits'),
    ('daily_membership_counters'),
    ('organization_charts'),
    ('organization_positions'),
    ('organization_officer_assignments')
)
SELECT
  e.table_name,
  CASE WHEN t.tablename IS NOT NULL THEN 'PASS' ELSE 'FAIL (MISSING TABLE)' END AS table_exists,
  CASE WHEN COALESCE(t.rowsecurity, FALSE) THEN 'PASS' ELSE 'FAIL (RLS OFF)' END AS rls_enabled
FROM expected_tables e
LEFT JOIN pg_tables t
  ON t.schemaname = 'public' AND t.tablename = e.table_name
ORDER BY e.table_name;

-- 2. Check anon and authenticated have ZERO table privileges on public app tables
SELECT
  'anon_authenticated_privileges' AS check_name,
  CASE
    WHEN COUNT(*) = 0 THEN 'PASS (0 grants to anon/authenticated)'
    ELSE 'FAIL (' || COUNT(*) || ' grants found)'
  END AS status
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
  AND table_name IN (
    'admin_users', 'chapters', 'members', 'duplicate_flags',
    'membership_records', 'chapter_membership_history', 'events',
    'articles', 'farms', 'farm_member_links', 'farm_images',
    'external_links', 'website_settings', 'contact_submissions',
    'audit_logs', 'rate_limits', 'daily_membership_counters',
    'organization_charts', 'organization_positions', 'organization_officer_assignments'
  );

-- 3. Check required key columns exist
WITH expected_columns(table_name, column_name) AS (
  VALUES
    ('members', 'membership_number'),
    ('members', 'approval_status'),
    ('members', 'is_revoked'),
    ('members', 'is_archived'),
    ('members', 'profile_image_key'),
    ('members', 'photo_public_consent'),
    ('farms', 'primary_member_id'),
    ('farms', 'primary_relationship_type'),
    ('daily_membership_counters', 'date_key'),
    ('daily_membership_counters', 'last_seq'),
    ('organization_officer_assignments', 'public_consent')
)
SELECT
  ec.table_name,
  ec.column_name,
  CASE WHEN c.column_name IS NOT NULL THEN 'PASS' ELSE 'FAIL (MISSING COLUMN)' END AS status
FROM expected_columns ec
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
  AND c.table_name = ec.table_name
  AND c.column_name = ec.column_name
ORDER BY ec.table_name, ec.column_name;

-- 4. Check Membership ID uniqueness, format, and pending NULL support
SELECT
  COUNT(*) AS total_members,
  COUNT(membership_number) AS issued_membership_ids,
  COUNT(*) FILTER (WHERE membership_number IS NULL AND approval_status = 'pending') AS pending_null_ids,
  CASE
    WHEN COUNT(membership_number) = COUNT(DISTINCT membership_number) THEN 'PASS'
    ELSE 'FAIL (DUPLICATE MEMBERSHIP ID)'
  END AS uniqueness_check,
  CASE
    WHEN COUNT(*) FILTER (
      WHERE membership_number IS NOT NULL
        AND membership_number !~ '^4H-[0-9]{8}[0-9]{3}$'
    ) = 0 THEN 'PASS'
    ELSE 'FAIL (INVALID FORMAT)'
  END AS format_check
FROM public.members;

-- 5. Check record counts across all 20 tables
SELECT 'admin_users' AS table_name, COUNT(*)::int AS row_count FROM public.admin_users
UNION ALL SELECT 'chapters', COUNT(*)::int FROM public.chapters
UNION ALL SELECT 'members', COUNT(*)::int FROM public.members
UNION ALL SELECT 'duplicate_flags', COUNT(*)::int FROM public.duplicate_flags
UNION ALL SELECT 'membership_records', COUNT(*)::int FROM public.membership_records
UNION ALL SELECT 'chapter_membership_history', COUNT(*)::int FROM public.chapter_membership_history
UNION ALL SELECT 'events', COUNT(*)::int FROM public.events
UNION ALL SELECT 'articles', COUNT(*)::int FROM public.articles
UNION ALL SELECT 'farms', COUNT(*)::int FROM public.farms
UNION ALL SELECT 'farm_member_links', COUNT(*)::int FROM public.farm_member_links
UNION ALL SELECT 'farm_images', COUNT(*)::int FROM public.farm_images
UNION ALL SELECT 'external_links', COUNT(*)::int FROM public.external_links
UNION ALL SELECT 'website_settings', COUNT(*)::int FROM public.website_settings
UNION ALL SELECT 'contact_submissions', COUNT(*)::int FROM public.contact_submissions
UNION ALL SELECT 'audit_logs', COUNT(*)::int FROM public.audit_logs
UNION ALL SELECT 'rate_limits', COUNT(*)::int FROM public.rate_limits
UNION ALL SELECT 'daily_membership_counters', COUNT(*)::int FROM public.daily_membership_counters
UNION ALL SELECT 'organization_charts', COUNT(*)::int FROM public.organization_charts
UNION ALL SELECT 'organization_positions', COUNT(*)::int FROM public.organization_positions
UNION ALL SELECT 'organization_officer_assignments', COUNT(*)::int FROM public.organization_officer_assignments
ORDER BY table_name;

-- 6. Check allocate_membership_number function exists
SELECT
  'allocate_membership_number' AS check_name,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM information_schema.routines
      WHERE specific_schema = 'public' AND routine_name = 'allocate_membership_number'
    ) THEN 'PASS'
    ELSE 'FAIL (MISSING FUNCTION)'
  END AS status;
