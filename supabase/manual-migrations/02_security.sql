-- ============================================================================
-- 02_security.sql
-- 4-H Club Calapan City Federation — Row Level Security & Least-Privilege Grants
--
-- Architecture notes:
-- - The Next.js backend connects directly via PostgreSQL (DATABASE_URL) using
--   Drizzle ORM and custom HMAC-signed HTTP-only admin cookies (admin_users).
-- - The application does NOT use Supabase Auth (auth.uid()) or client-side
--   Supabase Data API (PostgREST) queries for application tables.
-- - Therefore, we enable RLS on all public tables with NO permissive anon or
--   authenticated policies, and revoke anon/authenticated privileges on public
--   tables and sequences. Server-side PostgreSQL connections (postgres / owner)
--   retain full access.
-- ============================================================================

BEGIN;

-- 1. Enable Row Level Security on every application table in public
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duplicate_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapter_membership_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_member_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_membership_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_charts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_officer_assignments ENABLE ROW LEVEL SECURITY;

-- 2. Revoke direct Data API privileges from PUBLIC, anon, and authenticated roles
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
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
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', v_table);
  END LOOP;
END
$$;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- 3. Restrict execute on helper functions to server/owner roles
REVOKE ALL ON FUNCTION public.allocate_membership_number(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- 4. Keep default privileges tight for future tables/sequences in public
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;

COMMIT;
