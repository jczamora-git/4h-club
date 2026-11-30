import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../db/schema";
import {
  approveMemberInTransaction,
  UnresolvedDuplicateFlagError,
} from "../member-registration";

test(
  "Membership ID is issued ONLY upon admin approval, idempotently, and respects duplicate flags",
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
    CREATE TABLE daily_membership_counters (
      date_key TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0
    );
  `);

  const [admin] = await db
    .insert(schema.adminUsers)
    .values({
      email: "admin@4h-org.local",
      name: "Test Admin",
      passwordHash: "x:y",
      role: "super_admin",
    })
    .returning();

  const [m1, m2, m3] = await db
    .insert(schema.members)
    .values([
      {
        membershipNumber: null,
        fullName: "Applicant One",
        email: "one@example.com",
        contactNumber: "09170000001",
        province: "Laguna",
        municipality: "Los Banos",
        barangay: "Batong Malake",
        birthDate: "2004-01-01",
        interestArea: "Sustainable Crop Production",
        privacyConsent: true,
        approvalStatus: "pending",
      },
      {
        membershipNumber: null,
        fullName: "Applicant Two",
        email: "two@example.com",
        contactNumber: "09170000002",
        province: "Laguna",
        municipality: "Bay",
        barangay: "San Isidro",
        birthDate: "2004-02-02",
        interestArea: "Sustainable Crop Production",
        privacyConsent: true,
        approvalStatus: "pending",
      },
      {
        membershipNumber: null,
        fullName: "Applicant Flagged",
        email: "flagged@example.com",
        contactNumber: "09170000003",
        province: "Cavite",
        municipality: "Silang",
        barangay: "Poblacion",
        birthDate: "2004-03-03",
        interestArea: "Sustainable Crop Production",
        privacyConsent: true,
        approvalStatus: "pending",
      },
    ])
    .returning();

  assert.equal(m1.membershipNumber, null);

  await db.insert(schema.duplicateFlags).values({
    memberId: m3.id,
    matchedMemberId: m1.id,
    severity: "possible",
    confidenceScore: 80,
    flagReason: "Possible duplicate",
    matchingFields: ["birthDate"],
    reviewStatus: "pending",
  });

  const day1 = new Date("2026-11-28T04:00:00Z"); // Manila 2026-11-28
  const day2 = new Date("2026-11-29T04:00:00Z"); // Manila 2026-11-29

  const res1 = await db.transaction((tx) =>
    approveMemberInTransaction(tx as never, m1.id, admin.id, admin.name, day1)
  );
  assert.equal(res1.newlyIssued, true);
  assert.equal(res1.member.membershipNumber, "4H-20261128001");
  assert.equal(res1.member.approvalStatus, "approved");

  // Repeated approval is idempotent and does not allocate a new ID
  const res1Again = await db.transaction((tx) =>
    approveMemberInTransaction(tx as never, m1.id, admin.id, admin.name, day1)
  );
  assert.equal(res1Again.newlyIssued, false);
  assert.equal(res1Again.member.membershipNumber, "4H-20261128001");

  // Next day resets sequence to 001
  const res2 = await db.transaction((tx) =>
    approveMemberInTransaction(tx as never, m2.id, admin.id, admin.name, day2)
  );
  assert.equal(res2.member.membershipNumber, "4H-20261129001");

  // Unresolved duplicate flag blocks approval
  await assert.rejects(
    () =>
      db.transaction((tx) =>
        approveMemberInTransaction(tx as never, m3.id, admin.id, admin.name, day2)
      ),
    UnresolvedDuplicateFlagError
  );

    } finally {
      await pool.end();
    }
  }
);
