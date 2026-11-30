import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as schema from "../../db/schema";
import { approveMemberInTransaction } from "../member-registration";
import {
  assignExistingMemberToChapter,
  MemberAlreadyAssignedError,
  removeMemberChapterAffiliation,
  transferMemberChapter,
} from "../chapter-membership";

test(
  "Chapter membership assignment, transfer, removal, and approval history workflows",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const db = drizzle(pool, { schema });
    try {
      await pool.query(`
    CREATE TABLE admin_users (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'editor',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE chapters (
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
    CREATE TABLE members (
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
    CREATE TABLE duplicate_flags (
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
    CREATE TABLE membership_records (
      id SERIAL PRIMARY KEY,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      notes TEXT NOT NULL,
      issued_by_admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE chapter_membership_history (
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
    CREATE TABLE daily_membership_counters (
      date_key TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE organization_charts (
      id SERIAL PRIMARY KEY,
      scope_type TEXT NOT NULL,
      chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'provisional',
      title TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE organization_positions (
      id SERIAL PRIMARY KEY,
      chart_id INTEGER NOT NULL REFERENCES organization_charts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      parent_position_id INTEGER,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE organization_officer_assignments (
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
  `);

  const [admin] = await db
    .insert(schema.adminUsers)
    .values({
      email: "admin@calapan.local",
      name: "Calapan Admin",
      passwordHash: "hash",
      role: "super_admin",
    })
    .returning();

  const [balite, batino] = await db
    .insert(schema.chapters)
    .values([
      {
        slug: "calapan-balite",
        name: "4-H Club Balite",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Balite",
        description: "Official chapter",
        status: "active",
      },
      {
        slug: "calapan-batino",
        name: "4-H Club Batino",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Batino",
        description: "Official chapter",
        status: "active",
      },
    ])
    .returning();

  // 1. Pending applicant requesting Balite -> approved -> gets ID + Balite history
  const [applicant] = await db
    .insert(schema.members)
    .values({
      fullName: "Juan Dela Cruz",
      email: "juan@example.com",
      contactNumber: "09530000001",
      province: "Oriental Mindoro",
      municipality: "Calapan City",
      barangay: "Balite",
      chapterId: balite.id,
      chapterAffiliationText: balite.name,
      birthDate: "2004-05-10",
      interestArea: "Sustainable Crop Production",
      eligibilityConfirmed: true,
      privacyConsent: true,
      approvalStatus: "pending",
    })
    .returning();

  const approval = await db.transaction((tx) =>
    approveMemberInTransaction(tx as never, applicant.id, admin.id, admin.name)
  );
  assert.ok(approval.member.membershipNumber?.startsWith("4H-"));
  const originalId = approval.member.membershipNumber!;

  const historyAfterApproval = await db
    .select()
    .from(schema.chapterMembershipHistory)
    .where(eq(schema.chapterMembershipHistory.memberId, applicant.id));
  assert.equal(historyAfterApproval.length, 1);
  assert.equal(historyAfterApproval[0].chapterId, balite.id);
  assert.equal(historyAfterApproval[0].leftAt, null);

  // 2. Assigning an already-assigned member to Batino must throw MemberAlreadyAssignedError
  await assert.rejects(
    () =>
      db.transaction((tx) =>
        assignExistingMemberToChapter(tx as never, {
          memberId: applicant.id,
          chapterId: batino.id,
          adminId: admin.id,
          adminName: admin.name,
        })
      ),
    (err: unknown) => err instanceof MemberAlreadyAssignedError
  );

  // 3. Transferring Balite -> Batino preserves Membership ID and records history
  const transfer = await db.transaction((tx) =>
    transferMemberChapter(tx as never, {
      memberId: applicant.id,
      toChapterId: batino.id,
      reason: "Relocated to Barangay Batino",
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  assert.equal(transfer.member.chapterId, batino.id);
  assert.equal(transfer.member.membershipNumber, originalId);

  const historyAfterTransfer = await db
    .select()
    .from(schema.chapterMembershipHistory)
    .where(eq(schema.chapterMembershipHistory.memberId, applicant.id));
  assert.equal(historyAfterTransfer.length, 2);
  const closedBalite = historyAfterTransfer.find((h) => h.chapterId === balite.id);
  const activeBatino = historyAfterTransfer.find((h) => h.chapterId === batino.id);
  assert.ok(closedBalite?.leftAt !== null);
  assert.equal(activeBatino?.leftAt, null);

  // 4. Removing chapter affiliation unassigns chapter WITHOUT revoking federation membership
  const removal = await db.transaction((tx) =>
    removeMemberChapterAffiliation(tx as never, {
      memberId: applicant.id,
      chapterId: batino.id,
      reason: "Stepping back from barangay chapter",
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  assert.equal(removal.member.chapterId, null);
  assert.equal(removal.member.membershipNumber, originalId);
  assert.equal(removal.member.approvalStatus, "approved");
  assert.equal(removal.member.isRevoked, false);

  // 5. Re-assigning unassigned approved member works cleanly and preserves Membership ID
  const reassign = await db.transaction((tx) =>
    assignExistingMemberToChapter(tx as never, {
      memberId: applicant.id,
      chapterId: balite.id,
      reason: "Rejoining Balite chapter",
      adminId: admin.id,
      adminName: admin.name,
    })
  );
      assert.equal(reassign.member.chapterId, balite.id);
      assert.equal(reassign.member.membershipNumber, originalId);
    } finally {
      await pool.end();
    }
  }
);
