import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as schema from "../../db/schema";
import {
  assignOfficerToPosition,
  OrgChartError,
  removeOfficerFromPosition,
  wouldCreateCycle,
} from "../org-chart";
import { transferMemberChapter } from "../chapter-membership";

test("wouldCreateCycle detects self-parenting and ancestor cycles", () => {
  const positions = [
    { id: 1, parentPositionId: null },
    { id: 2, parentPositionId: 1 },
    { id: 3, parentPositionId: 2 },
  ];
  assert.equal(wouldCreateCycle(positions, 1, 1), true);
  assert.equal(wouldCreateCycle(positions, 1, 3), true);
  assert.equal(wouldCreateCycle(positions, 3, 1), false);
  assert.equal(wouldCreateCycle(positions, 2, null), false);
});

test(
  "Org chart assignment, replacement history, eligibility, and chapter transfer consistency",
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
        description: "Chapter",
        status: "active",
      },
      {
        slug: "calapan-batino",
        name: "4-H Club Batino",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Batino",
        description: "Chapter",
        status: "active",
      },
    ])
    .returning();

  const [memberBalite, memberBatino, memberPending] = await db
    .insert(schema.members)
    .values([
      {
        membershipNumber: "4H-20261129001",
        fullName: "Ana Reyes",
        email: "ana@example.com",
        contactNumber: "09530000011",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Balite",
        chapterId: balite.id,
        chapterAffiliationText: balite.name,
        birthDate: "2003-01-15",
        interestArea: "Sustainable Crop Production",
        approvalStatus: "approved",
        privacyConsent: true,
      },
      {
        membershipNumber: "4H-20261129002",
        fullName: "Marco Santos",
        email: "marco@example.com",
        contactNumber: "09530000012",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Batino",
        chapterId: batino.id,
        chapterAffiliationText: batino.name,
        birthDate: "2002-04-20",
        interestArea: "Sustainable Crop Production",
        approvalStatus: "approved",
        privacyConsent: true,
      },
      {
        fullName: "Pending User",
        email: "pending@example.com",
        contactNumber: "09530000013",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        barangay: "Balite",
        chapterId: balite.id,
        birthDate: "2005-06-01",
        interestArea: "Sustainable Crop Production",
        approvalStatus: "pending",
        privacyConsent: true,
      },
    ])
    .returning();

  const [fedChart, baliteChart] = await db
    .insert(schema.organizationCharts)
    .values([
      {
        scopeType: "federation",
        chapterId: null,
        status: "provisional",
        title: "Federation Chart",
      },
      {
        scopeType: "chapter",
        chapterId: balite.id,
        status: "provisional",
        title: "Balite Chart",
      },
    ])
    .returning();

  const [fedPresPos, balitePresPos] = await db
    .insert(schema.organizationPositions)
    .values([
      { chartId: fedChart.id, title: "Federation President", displayOrder: 1 },
      { chartId: baliteChart.id, title: "Chapter President", displayOrder: 1 },
    ])
    .returning();

  // 1. Unapproved member cannot be assigned
  await assert.rejects(
    () =>
      db.transaction((tx) =>
        assignOfficerToPosition(tx as never, {
          positionId: fedPresPos.id,
          memberId: memberPending.id,
          adminId: admin.id,
          adminName: admin.name,
        })
      ),
    (err: unknown) => err instanceof OrgChartError
  );

  // 2. Member from Batino cannot be assigned to Balite chapter position
  await assert.rejects(
    () =>
      db.transaction((tx) =>
        assignOfficerToPosition(tx as never, {
          positionId: balitePresPos.id,
          memberId: memberBatino.id,
          adminId: admin.id,
          adminName: admin.name,
        })
      ),
    (err: unknown) => err instanceof OrgChartError
  );

  // 3. Assign Ana to Balite Chapter President, then assign Ana to Federation President & replace with Marco
  const a1 = await db.transaction((tx) =>
    assignOfficerToPosition(tx as never, {
      positionId: balitePresPos.id,
      memberId: memberBalite.id,
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  assert.equal(a1.assignment.status, "active");

  const f1 = await db.transaction((tx) =>
    assignOfficerToPosition(tx as never, {
      positionId: fedPresPos.id,
      memberId: memberBalite.id,
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  const f2 = await db.transaction((tx) =>
    assignOfficerToPosition(tx as never, {
      positionId: fedPresPos.id,
      memberId: memberBatino.id,
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  assert.equal(f2.assignment.status, "active");

  const fedHistory = await db
    .select()
    .from(schema.organizationOfficerAssignments)
    .where(eq(schema.organizationOfficerAssignments.positionId, fedPresPos.id));
  assert.equal(fedHistory.length, 2);
  assert.equal(fedHistory.find((h) => h.id === f1.assignment.id)?.status, "ended");

  // 4. Removing Marco from Federation President preserves history
  const removed = await db.transaction((tx) =>
    removeOfficerFromPosition(tx as never, {
      assignmentId: f2.assignment.id,
      adminId: admin.id,
    })
  );
  assert.equal(removed.assignment.status, "ended");

  // 5. Transferring Ana from Balite to Batino automatically suspends her active Balite officer assignment
  await db.transaction((tx) =>
    transferMemberChapter(tx as never, {
      memberId: memberBalite.id,
      toChapterId: batino.id,
      reason: "Moved to Batino",
      adminId: admin.id,
      adminName: admin.name,
    })
  );
  const [baliteAssignmentAfterTransfer] = await db
    .select()
    .from(schema.organizationOfficerAssignments)
    .where(eq(schema.organizationOfficerAssignments.id, a1.assignment.id));
      assert.equal(baliteAssignmentAfterTransfer.status, "suspended");
    } finally {
      await pool.end();
    }
  }
);
