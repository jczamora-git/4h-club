import crypto from "crypto";
import path from "path";
import fs from "fs";
import { Pool } from "pg";
import { drizzle as drizzlePg, NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "./schema";

type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __fourHDb?: AppDatabase;
  __fourHDbInitPromise?: Promise<AppDatabase>;
  __fourHBootstrapPromise?: Promise<void>;
  __fourHExecRaw?: (sql: string) => Promise<void>;
  __fourHSchemaHash?: string;
};

function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

const DDL_SQL = `
CREATE TABLE IF NOT EXISTS admin_users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chapters (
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
CREATE INDEX IF NOT EXISTS chapters_province_idx ON chapters (province);
CREATE INDEX IF NOT EXISTS chapters_status_idx ON chapters (status);

CREATE TABLE IF NOT EXISTS members (
  id SERIAL PRIMARY KEY,
  membership_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  province TEXT NOT NULL,
  municipality TEXT NOT NULL,
  barangay TEXT NOT NULL,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
  chapter_affiliation_text TEXT,
  birth_date TEXT NOT NULL,
  interest_area TEXT NOT NULL,
  privacy_consent BOOLEAN NOT NULL DEFAULT FALSE,
  privacy_consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  registration_status TEXT NOT NULL DEFAULT 'submitted',
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  approved_at TIMESTAMPTZ,
  approved_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  revoked_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  archive_reason TEXT,
  archived_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  duplicate_of_member_id INTEGER,
  otp_code_hash TEXT,
  otp_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE members ALTER COLUMN membership_number DROP NOT NULL;
ALTER TABLE members ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN IF NOT EXISTS approved_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE members ADD COLUMN IF NOT EXISTS is_revoked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN IF NOT EXISTS revocation_reason TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS revoked_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE members ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN IF NOT EXISTS archive_reason TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS archived_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE members ADD COLUMN IF NOT EXISTS duplicate_of_member_id INTEGER;
ALTER TABLE members ADD COLUMN IF NOT EXISTS eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS guardian_name TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS guardian_contact TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS guardian_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS orientation_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE members ADD COLUMN IF NOT EXISTS profile_image_key TEXT;
ALTER TABLE members ADD COLUMN IF NOT EXISTS photo_public_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD COLUMN IF NOT EXISTS photo_updated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS members_email_idx ON members (email);
CREATE INDEX IF NOT EXISTS members_province_idx ON members (province);
CREATE INDEX IF NOT EXISTS members_approval_status_idx ON members (approval_status);

CREATE TABLE IF NOT EXISTS duplicate_flags (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  matched_member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  severity TEXT NOT NULL DEFAULT 'possible',
  confidence_score INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT NOT NULL,
  matching_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'pending',
  resolution_notes TEXT,
  reviewed_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS duplicate_flags_member_idx ON duplicate_flags (member_id);
CREATE INDEX IF NOT EXISTS duplicate_flags_status_idx ON duplicate_flags (review_status);

CREATE TABLE IF NOT EXISTS membership_records (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL,
  notes TEXT NOT NULL,
  issued_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS membership_records_member_idx ON membership_records (member_id);

CREATE TABLE IF NOT EXISTS chapter_membership_history (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  assignment_reason TEXT NOT NULL,
  left_reason TEXT,
  assigned_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  removed_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chapter_history_member_idx ON chapter_membership_history (member_id);
CREATE INDEX IF NOT EXISTS chapter_history_chapter_idx ON chapter_membership_history (chapter_id, left_at);

CREATE TABLE IF NOT EXISTS events (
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
CREATE INDEX IF NOT EXISTS events_published_date_idx ON events (is_published, event_date);

CREATE TABLE IF NOT EXISTS articles (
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
CREATE INDEX IF NOT EXISTS articles_published_idx ON articles (is_published, published_at);
CREATE INDEX IF NOT EXISTS articles_category_idx ON articles (category);

CREATE TABLE IF NOT EXISTS farms (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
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
ALTER TABLE farms ADD COLUMN IF NOT EXISTS primary_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL;
ALTER TABLE farms ADD COLUMN IF NOT EXISTS primary_relationship_type TEXT;
CREATE INDEX IF NOT EXISTS farms_published_province_idx ON farms (is_published, province);

CREATE TABLE IF NOT EXISTS farm_member_links (
  id SERIAL PRIMARY KEY,
  farm_id INTEGER NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL DEFAULT 'steward',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS farm_member_links_unique_idx ON farm_member_links (farm_id, member_id);
CREATE INDEX IF NOT EXISTS farm_member_links_member_idx ON farm_member_links (member_id);

CREATE TABLE IF NOT EXISTS farm_images (
  id SERIAL PRIMARY KEY,
  farm_id INTEGER NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  image_key TEXT NOT NULL,
  caption TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_cover BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS farm_images_farm_idx ON farm_images (farm_id, display_order);

CREATE TABLE IF NOT EXISTS external_links (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'partner',
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS website_settings (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contact_submissions (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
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
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_membership_counters (
  date_key TEXT PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS organization_charts (
  id SERIAL PRIMARY KEY,
  scope_type TEXT NOT NULL,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'provisional',
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS org_charts_scope_idx ON organization_charts (scope_type, chapter_id);

CREATE TABLE IF NOT EXISTS organization_positions (
  id SERIAL PRIMARY KEY,
  chart_id INTEGER NOT NULL REFERENCES organization_charts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  parent_position_id INTEGER,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS org_positions_chart_idx ON organization_positions (chart_id, display_order);

CREATE TABLE IF NOT EXISTS organization_officer_assignments (
  id SERIAL PRIMARY KEY,
  position_id INTEGER NOT NULL REFERENCES organization_positions(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT,
  term_label TEXT,
  public_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  assigned_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  ended_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS org_assignments_position_idx ON organization_officer_assignments (position_id, status);
CREATE INDEX IF NOT EXISTS org_assignments_member_idx ON organization_officer_assignments (member_id, status);
`;

const OLD_PLACEHOLDER_SETTINGS: Record<string, string> = {
  org_name: "4-H Organization",
  org_tagline: "Head, Heart, Hands, and Health for Sustainable Agriculture",
  hero_headline: "Rooted in community. Growing what comes next.",
  hero_subheadline:
    "A national youth agricultural leadership network equipping rural chapters, community farms, and emerging stewards with practical skills and civic purpose.",
  contact_email: "secretariat@4h-org.local",
  contact_phone: "+63 (02) 8000-0400",
  office_address: "Agricultural Youth Training Center, Quezon City",
};

const DEFAULT_SETTINGS: Array<{ key: string; value: string }> = [
  { key: "org_name", value: "4-H Club Calapan City Federation" },
  { key: "org_tagline", value: "Head, Heart, Hands, and Health · Make the Best Better" },
  { key: "hero_headline", value: "Growing Calapan's Next Generation." },
  {
    key: "hero_subheadline",
    value:
      "Empowering out-of-school and in-school youth across Calapan City through community-based agricultural programs, livelihood projects, and learning by doing.",
  },
  { key: "contact_email", value: "4hcityofcalapan@gmail.com" },
  { key: "contact_phone", value: "0953-205-2319 / 0953-577-6201" },
  { key: "office_address", value: "CASD Office, New City Hall, Guinobatan, Calapan City" },
  { key: "leadership_name", value: "Gio Earl C. Laguerta" },
  {
    key: "leadership_role",
    value: "4-H Calapan City Federation President (per official brochure)",
  },
  {
    key: "leadership_message",
    value:
      "Be rooted in purpose & driven by passion. The seeds you plant today will become the stories that feed tomorrow. Be the generations that Grows with impact!",
  },
];

const OFFICIAL_CALAPAN_CHAPTERS: Array<{
  slug: string;
  name: string;
  barangay: string;
}> = [
  { slug: "calapan-balite", name: "4-H Club Balite", barangay: "Balite" },
  { slug: "calapan-batino", name: "4-H Club Batino", barangay: "Batino" },
  { slug: "calapan-baruyan", name: "4-H Club Baruyan", barangay: "Baruyan" },
  { slug: "calapan-buhuan", name: "4-H Club Buhuan", barangay: "Buhuan" },
  { slug: "calapan-camansihan", name: "4-H Club Camansihan", barangay: "Camansihan" },
  { slug: "calapan-nag-iba-1", name: "4-H Club Nag-iba I", barangay: "Nag-iba I" },
  { slug: "calapan-personas", name: "4-H Club Personas", barangay: "Personas" },
  { slug: "calapan-puting-tubig", name: "4-H Club Puting Tubig", barangay: "Puting Tubig" },
  { slug: "calapan-canubing-2", name: "4-H Club Canubing 2", barangay: "Canubing 2" },
];

async function bootstrapDatabase(
  execRaw: (sql: string) => Promise<void>,
  db: AppDatabase
): Promise<void> {
  await execRaw(DDL_SQL);

  const existingSettings = await db.select().from(schema.websiteSettings);
  const existingByKey = new Map(existingSettings.map((row) => [row.key, row.value]));

  for (const setting of DEFAULT_SETTINGS) {
    const currentValue = existingByKey.get(setting.key);
    if (currentValue === undefined) {
      await db
        .insert(schema.websiteSettings)
        .values({ key: setting.key, value: setting.value })
        .onConflictDoNothing({ target: schema.websiteSettings.key });
    } else if (
      OLD_PLACEHOLDER_SETTINGS[setting.key] !== undefined &&
      currentValue === OLD_PLACEHOLDER_SETTINGS[setting.key]
    ) {
      // Safely replace known legacy demonstration placeholders without overwriting admin customizations
      await db
        .update(schema.websiteSettings)
        .set({ value: setting.value, updatedAt: new Date() })
        .where(eq(schema.websiteSettings.key, setting.key));
    }
  }

  // Idempotently ensure the 9 official Calapan City Federation chapters from the brochure exist
  const existingChapters = await db
    .select({ id: schema.chapters.id, slug: schema.chapters.slug, name: schema.chapters.name })
    .from(schema.chapters);
  const existingSlugs = new Set(existingChapters.map((c) => c.slug.toLowerCase()));
  const existingNames = new Set(existingChapters.map((c) => c.name.trim().toLowerCase()));

  for (const ch of OFFICIAL_CALAPAN_CHAPTERS) {
    if (existingSlugs.has(ch.slug) || existingNames.has(ch.name.toLowerCase())) {
      continue;
    }
    await db
      .insert(schema.chapters)
      .values({
        slug: ch.slug,
        name: ch.name,
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: ch.barangay,
        description: `Official barangay chapter of the 4-H Club Calapan City Federation in Barangay ${ch.barangay}, Calapan City, Oriental Mindoro.`,
        coordinatorName: null,
        contactEmail: null,
        contactPhone: null,
        latitude: null,
        longitude: null,
        status: "active",
      })
      .onConflictDoNothing({ target: schema.chapters.slug });
  }

  // Idempotently initialize provisional organizational chart templates (no fictional officers)
  const existingFedChart = await db
    .select({ id: schema.organizationCharts.id })
    .from(schema.organizationCharts)
    .where(
      and(
        eq(schema.organizationCharts.scopeType, "federation"),
        isNull(schema.organizationCharts.chapterId)
      )
    )
    .limit(1);

  if (existingFedChart.length === 0) {
    const [fedChart] = await db
      .insert(schema.organizationCharts)
      .values({
        scopeType: "federation",
        chapterId: null,
        status: "provisional",
        title: "4-H Club Calapan City Federation — Organizational Chart",
      })
      .returning();

    const [fedPresident] = await db
      .insert(schema.organizationPositions)
      .values({
        chartId: fedChart.id,
        title: "Federation President",
        parentPositionId: null,
        displayOrder: 1,
        isActive: true,
      })
      .returning();

    const [, fedSecretary] = await db
      .insert(schema.organizationPositions)
      .values([
        {
          chartId: fedChart.id,
          title: "Vice President",
          parentPositionId: fedPresident.id,
          displayOrder: 2,
          isActive: true,
        },
        {
          chartId: fedChart.id,
          title: "Secretary",
          parentPositionId: fedPresident.id,
          displayOrder: 3,
          isActive: true,
        },
        {
          chartId: fedChart.id,
          title: "Treasurer",
          parentPositionId: fedPresident.id,
          displayOrder: 4,
          isActive: true,
        },
        {
          chartId: fedChart.id,
          title: "Auditor",
          parentPositionId: fedPresident.id,
          displayOrder: 5,
          isActive: true,
        },
        {
          chartId: fedChart.id,
          title: "Public Information Officer",
          parentPositionId: fedPresident.id,
          displayOrder: 6,
          isActive: true,
        },
      ])
      .returning();

    if (fedSecretary) {
      await db.insert(schema.organizationPositions).values({
        chartId: fedChart.id,
        title: "Assistant Secretary",
        parentPositionId: fedSecretary.id,
        displayOrder: 7,
        isActive: true,
      });
    }
  }

  const officialChapters = await db
    .select({ id: schema.chapters.id, name: schema.chapters.name, slug: schema.chapters.slug })
    .from(schema.chapters);

  for (const ch of officialChapters) {
    if (ch.slug.startsWith("demo-")) continue;
    const existingChChart = await db
      .select({ id: schema.organizationCharts.id })
      .from(schema.organizationCharts)
      .where(
        and(
          eq(schema.organizationCharts.scopeType, "chapter"),
          eq(schema.organizationCharts.chapterId, ch.id)
        )
      )
      .limit(1);

    if (existingChChart.length === 0) {
      const [chChart] = await db
        .insert(schema.organizationCharts)
        .values({
          scopeType: "chapter",
          chapterId: ch.id,
          status: "provisional",
          title: `${ch.name} — Organizational Chart`,
        })
        .returning();

      const [chPresident] = await db
        .insert(schema.organizationPositions)
        .values({
          chartId: chChart.id,
          title: "Chapter President",
          parentPositionId: null,
          displayOrder: 1,
          isActive: true,
        })
        .returning();

      await db.insert(schema.organizationPositions).values([
        {
          chartId: chChart.id,
          title: "Vice President",
          parentPositionId: chPresident.id,
          displayOrder: 2,
          isActive: true,
        },
        {
          chartId: chChart.id,
          title: "Secretary",
          parentPositionId: chPresident.id,
          displayOrder: 3,
          isActive: true,
        },
        {
          chartId: chChart.id,
          title: "Treasurer",
          parentPositionId: chPresident.id,
          displayOrder: 4,
          isActive: true,
        },
        {
          chartId: chChart.id,
          title: "Auditor",
          parentPositionId: chPresident.id,
          displayOrder: 5,
          isActive: true,
        },
      ]);
    }
  }

  const adminEmail = process.env.ADMIN_EMAIL || "admin@4h-org.local";
  const adminPassword =
    process.env.ADMIN_PASSWORD ||
    (process.env.NODE_ENV !== "production" ? "ChangeMe4HAdmin!2026" : "");
  const adminName = process.env.ADMIN_NAME || "Platform Administrator";

  if (adminPassword) {
    const existing = await db.query.adminUsers.findFirst({
      where: (u, { eq }) => eq(u.email, adminEmail.toLowerCase()),
    });
    if (!existing) {
      await db.insert(schema.adminUsers).values({
        email: adminEmail.toLowerCase(),
        name: adminName,
        passwordHash: hashPasswordSync(adminPassword),
        role: "super_admin",
        isActive: true,
      });
    }
  }
}

const CURRENT_SCHEMA_HASH = crypto.createHash("sha256").update(DDL_SQL).digest("hex");

async function ensureSchemaSynced(
  execRaw: (sql: string) => Promise<void>,
  db: AppDatabase
): Promise<void> {
  if (globalForDb.__fourHSchemaHash === CURRENT_SCHEMA_HASH) {
    return;
  }
  if (!globalForDb.__fourHBootstrapPromise) {
    globalForDb.__fourHBootstrapPromise = bootstrapDatabase(execRaw, db)
      .then(() => {
        globalForDb.__fourHSchemaHash = CURRENT_SCHEMA_HASH;
      })
      .finally(() => {
        globalForDb.__fourHBootstrapPromise = undefined;
      });
  }
  await globalForDb.__fourHBootstrapPromise;
}

function sanitizeErrorMessage(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "[REDACTED_DB_URI]");
}

function classifyDatabaseError(err: unknown): {
  category: "DB:CONFIG" | "DB:CONNECT" | "DB:SCHEMA" | "DB:SQL";
  code?: string;
  message: string;
} {
  const e = err as { code?: string; message?: string; errno?: string; syscall?: string };
  const code = e?.code || e?.errno;
  const rawMessage = e?.message || String(err);
  const message = sanitizeErrorMessage(rawMessage);

  if (
    message.includes("DATABASE_URL must be configured") ||
    message.includes("Invalid URL")
  ) {
    return { category: "DB:CONFIG", code, message };
  }
  if (
    code === "42P01" ||
    code === "42703" ||
    code === "42883" ||
    code === "42P07"
  ) {
    return { category: "DB:SCHEMA", code, message };
  }
  if (
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ENETUNREACH" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "28P01" ||
    code === "28000" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    /ssl|certificate|timeout|connect/i.test(message)
  ) {
    return { category: "DB:CONNECT", code, message };
  }
  return { category: "DB:SQL", code, message };
}

export function logDatabaseError(context: string, err: unknown): void {
  const { category, code, message } = classifyDatabaseError(err);
  console.error(
    `[${category}] (${context})${code ? ` code=${code}` : ""}: ${message}`
  );
}

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL === "false") return false;
  if (process.env.DATABASE_SSL === "true") return true;
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

function normalizePgConnectionString(connectionString: string, useSsl: boolean): string {
  if (!useSsl) return connectionString;
  try {
    const parsed = new URL(connectionString);
    // Strip sslmode so pg's connection-string parser does not override explicit ssl options.
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

async function initDb(): Promise<AppDatabase> {
  if (process.env.DATABASE_URL) {
    const useSsl = shouldUseSsl(process.env.DATABASE_URL);
    const connectionString = normalizePgConnectionString(process.env.DATABASE_URL, useSsl);
    const pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX) || 10,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
    pool.on("error", (err) => {
      logDatabaseError("pg.Pool idle client", err);
    });

    try {
      await pool.query("SELECT 1");
    } catch (err) {
      logDatabaseError("initDb SELECT 1", err);
      await pool.end().catch(() => {});
      throw err;
    }

    const db = drizzlePg(pool, { schema });
    const execRaw = async (sql: string) => {
      await pool.query(sql);
    };
    const shouldBootstrap =
      process.env.NODE_ENV === "production"
        ? process.env.RUN_DB_BOOTSTRAP === "true"
        : process.env.SKIP_DB_BOOTSTRAP !== "true";

    if (shouldBootstrap) {
      try {
        await bootstrapDatabase(execRaw, db);
      } catch (err) {
        logDatabaseError("bootstrapDatabase", err);
        throw err;
      }
    }
    globalForDb.__fourHDb = db;
    globalForDb.__fourHExecRaw = execRaw;
    globalForDb.__fourHSchemaHash = CURRENT_SCHEMA_HASH;
    return db;
  }

  if (process.env.NODE_ENV === "production") {
    const err = new Error(
      "DATABASE_URL must be configured in production. Refusing to fall back to local PGlite."
    );
    logDatabaseError("initDb production guard", err);
    throw err;
  }

  const [{ PGlite }, { drizzle: drizzlePglite }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
  ]);
  const dataDir = path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  const execRaw = async (sql: string) => {
    await client.exec(sql);
  };
  await bootstrapDatabase(execRaw, db);
  globalForDb.__fourHDb = db;
  globalForDb.__fourHExecRaw = execRaw;
  globalForDb.__fourHSchemaHash = CURRENT_SCHEMA_HASH;
  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (globalForDb.__fourHDb) {
    if (globalForDb.__fourHExecRaw) {
      await ensureSchemaSynced(globalForDb.__fourHExecRaw, globalForDb.__fourHDb);
    }
    return globalForDb.__fourHDb;
  }
  if (!globalForDb.__fourHDbInitPromise) {
    globalForDb.__fourHDbInitPromise = initDb().catch((err) => {
      globalForDb.__fourHDbInitPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__fourHDbInitPromise;
}

export { schema };
