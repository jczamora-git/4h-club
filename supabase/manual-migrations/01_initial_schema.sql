-- ============================================================================
-- 01_initial_schema.sql
-- 4-H Club Calapan City Federation — Complete PostgreSQL Schema
-- Source of truth: src/db/schema.ts & src/db/index.ts
-- Safe to run on an empty Supabase PostgreSQL database (uses IF NOT EXISTS).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- Helper trigger function for updated_at columns
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. admin_users
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS admin_users_email_idx
  ON public.admin_users (email);

DROP TRIGGER IF EXISTS trg_admin_users_updated_at ON public.admin_users;
CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. chapters
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chapters (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  province TEXT NOT NULL,
  municipality TEXT NOT NULL,
  barangay TEXT,
  description TEXT NOT NULL,
  coordinator_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS chapters_province_idx
  ON public.chapters (province);
CREATE INDEX IF NOT EXISTS chapters_status_idx
  ON public.chapters (status);

DROP TRIGGER IF EXISTS trg_chapters_updated_at ON public.chapters;
CREATE TRIGGER trg_chapters_updated_at
  BEFORE UPDATE ON public.chapters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.members (
  id SERIAL PRIMARY KEY,
  membership_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  province TEXT NOT NULL,
  municipality TEXT NOT NULL,
  barangay TEXT NOT NULL,
  chapter_id INTEGER REFERENCES public.chapters(id) ON DELETE SET NULL,
  chapter_affiliation_text TEXT,
  birth_date TEXT NOT NULL,
  interest_area TEXT NOT NULL,
  eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_name TEXT,
  guardian_contact TEXT,
  guardian_consent BOOLEAN NOT NULL DEFAULT FALSE,
  orientation_status TEXT NOT NULL DEFAULT 'pending',
  privacy_consent BOOLEAN NOT NULL DEFAULT FALSE,
  privacy_consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  registration_status TEXT NOT NULL DEFAULT 'submitted',
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  approved_at TIMESTAMPTZ,
  approved_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  revoked_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  archive_reason TEXT,
  archived_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  duplicate_of_member_id INTEGER,
  profile_image_key TEXT,
  photo_public_consent BOOLEAN NOT NULL DEFAULT FALSE,
  photo_updated_at TIMESTAMPTZ,
  otp_code_hash TEXT,
  otp_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT members_membership_number_format_chk
    CHECK (membership_number IS NULL OR membership_number ~ '^4H-[0-9]{8}[0-9]{3}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS members_membership_number_idx
  ON public.members (membership_number);
CREATE INDEX IF NOT EXISTS members_email_idx
  ON public.members (email);
CREATE INDEX IF NOT EXISTS members_province_idx
  ON public.members (province);
CREATE INDEX IF NOT EXISTS members_approval_status_idx
  ON public.members (approval_status);

DROP TRIGGER IF EXISTS trg_members_updated_at ON public.members;
CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. duplicate_flags
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.duplicate_flags (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  matched_member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  severity TEXT NOT NULL DEFAULT 'possible',
  confidence_score INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT NOT NULL,
  matching_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'pending',
  resolution_notes TEXT,
  reviewed_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS duplicate_flags_member_idx
  ON public.duplicate_flags (member_id);
CREATE INDEX IF NOT EXISTS duplicate_flags_status_idx
  ON public.duplicate_flags (review_status);

-- ----------------------------------------------------------------------------
-- 5. membership_records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membership_records (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL,
  notes TEXT NOT NULL,
  issued_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS membership_records_member_idx
  ON public.membership_records (member_id);

-- ----------------------------------------------------------------------------
-- 6. chapter_membership_history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chapter_membership_history (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  assignment_reason TEXT NOT NULL,
  left_reason TEXT,
  assigned_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  removed_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS chapter_history_member_idx
  ON public.chapter_membership_history (member_id);
CREATE INDEX IF NOT EXISTS chapter_history_chapter_idx
  ON public.chapter_membership_history (chapter_id, left_at);

-- ----------------------------------------------------------------------------
-- 7. events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  event_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ,
  location TEXT NOT NULL,
  province TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'training',
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS events_published_date_idx
  ON public.events (is_published, event_date);

DROP TRIGGER IF EXISTS trg_events_updated_at ON public.events;
CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. articles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.articles (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'story',
  author_name TEXT NOT NULL,
  image_url TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS articles_published_idx
  ON public.articles (is_published, published_at);
CREATE INDEX IF NOT EXISTS articles_category_idx
  ON public.articles (category);

DROP TRIGGER IF EXISTS trg_articles_updated_at ON public.articles;
CREATE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. farms
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.farms (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  chapter_id INTEGER REFERENCES public.chapters(id) ON DELETE SET NULL,
  primary_member_id INTEGER REFERENCES public.members(id) ON DELETE SET NULL,
  primary_relationship_type TEXT,
  owner_display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  province TEXT NOT NULL,
  municipality TEXT NOT NULL,
  public_location_label TEXT NOT NULL,
  approximate_lat DOUBLE PRECISION,
  approximate_lng DOUBLE PRECISION,
  product_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  offerings JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT,
  public_contact TEXT,
  location_consent BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS farms_published_province_idx
  ON public.farms (is_published, province);

DROP TRIGGER IF EXISTS trg_farms_updated_at ON public.farms;
CREATE TRIGGER trg_farms_updated_at
  BEFORE UPDATE ON public.farms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. farm_member_links
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.farm_member_links (
  id SERIAL PRIMARY KEY,
  farm_id INTEGER NOT NULL REFERENCES public.farms(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL DEFAULT 'steward',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS farm_member_links_unique_idx
  ON public.farm_member_links (farm_id, member_id);
CREATE INDEX IF NOT EXISTS farm_member_links_member_idx
  ON public.farm_member_links (member_id);

-- ----------------------------------------------------------------------------
-- 11. farm_images
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.farm_images (
  id SERIAL PRIMARY KEY,
  farm_id INTEGER NOT NULL REFERENCES public.farms(id) ON DELETE CASCADE,
  image_key TEXT NOT NULL,
  caption TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_cover BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS farm_images_farm_idx
  ON public.farm_images (farm_id, display_order);

-- ----------------------------------------------------------------------------
-- 12. external_links
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.external_links (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'partner',
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 13. website_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.website_settings (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_website_settings_updated_at ON public.website_settings;
CREATE TRIGGER trg_website_settings_updated_at
  BEFORE UPDATE ON public.website_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 14. contact_submissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_submissions (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 15. audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id SERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_idx
  ON public.audit_logs (created_at);

-- ----------------------------------------------------------------------------
-- 16. rate_limits
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL
);

-- ----------------------------------------------------------------------------
-- 17. daily_membership_counters
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_membership_counters (
  date_key TEXT PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT daily_membership_counters_seq_chk
    CHECK (last_seq >= 0 AND last_seq <= 999)
);

-- Atomic SQL helper matching src/lib/membership-number.ts (Asia/Manila, 4H-YYYYMMDDNNN)
CREATE OR REPLACE FUNCTION public.allocate_membership_number(
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_date_key TEXT;
  v_seq INTEGER;
BEGIN
  v_date_key := to_char(p_now AT TIME ZONE 'Asia/Manila', 'YYYYMMDD');

  INSERT INTO public.daily_membership_counters (date_key, last_seq)
  VALUES (v_date_key, 1)
  ON CONFLICT (date_key) DO UPDATE
    SET last_seq = public.daily_membership_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  IF v_seq IS NULL OR v_seq < 1 OR v_seq > 999 THEN
    RAISE EXCEPTION 'Daily membership registration limit (999) reached for %', v_date_key;
  END IF;

  RETURN '4H-' || v_date_key || lpad(v_seq::TEXT, 3, '0');
END;
$$;

-- ----------------------------------------------------------------------------
-- 18. organization_charts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_charts (
  id SERIAL PRIMARY KEY,
  scope_type TEXT NOT NULL,
  chapter_id INTEGER REFERENCES public.chapters(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'provisional',
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT org_charts_scope_type_chk
    CHECK (scope_type IN ('federation', 'chapter'))
);

CREATE INDEX IF NOT EXISTS org_charts_scope_idx
  ON public.organization_charts (scope_type, chapter_id);

DROP TRIGGER IF EXISTS trg_organization_charts_updated_at ON public.organization_charts;
CREATE TRIGGER trg_organization_charts_updated_at
  BEFORE UPDATE ON public.organization_charts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 19. organization_positions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_positions (
  id SERIAL PRIMARY KEY,
  chart_id INTEGER NOT NULL REFERENCES public.organization_charts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  parent_position_id INTEGER,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS org_positions_chart_idx
  ON public.organization_positions (chart_id, display_order);

DROP TRIGGER IF EXISTS trg_organization_positions_updated_at ON public.organization_positions;
CREATE TRIGGER trg_organization_positions_updated_at
  BEFORE UPDATE ON public.organization_positions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 20. organization_officer_assignments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_officer_assignments (
  id SERIAL PRIMARY KEY,
  position_id INTEGER NOT NULL REFERENCES public.organization_positions(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT,
  term_label TEXT,
  public_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  assigned_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  ended_by_admin_id INTEGER REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS org_assignments_position_idx
  ON public.organization_officer_assignments (position_id, status);
CREATE INDEX IF NOT EXISTS org_assignments_member_idx
  ON public.organization_officer_assignments (member_id, status);

DROP TRIGGER IF EXISTS trg_organization_officer_assignments_updated_at ON public.organization_officer_assignments;
CREATE TRIGGER trg_organization_officer_assignments_updated_at
  BEFORE UPDATE ON public.organization_officer_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Optional private Supabase Storage bucket for member & farm media
-- (Used when migrating away from local .data/media filesystem storage)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'media',
      'media',
      FALSE,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END
$$;

COMMIT;
