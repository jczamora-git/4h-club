import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../db/schema";
import {
  allocateMembershipNumber,
  DailyMembershipLimitError,
  formatMembershipNumber,
  getManilaDateKey,
} from "../membership-number";
import { otpRequestSchema, otpVerifySchema } from "../validation";

test("getManilaDateKey formats YYYYMMDD in Asia/Manila timezone", () => {
  // 2026-11-28T15:59:59Z is 2026-11-28 23:59:59 in Asia/Manila
  assert.equal(getManilaDateKey(new Date("2026-11-28T15:59:59Z")), "20261128");
  // 2026-11-28T16:00:00Z is 2026-11-29 00:00:00 in Asia/Manila
  assert.equal(getManilaDateKey(new Date("2026-11-28T16:00:00Z")), "20261129");
});

test("formatMembershipNumber formats 3-digit sequence and enforces 999 limit", () => {
  assert.equal(formatMembershipNumber("20261128", 1), "4H-20261128001");
  assert.equal(formatMembershipNumber("20261128", 12), "4H-20261128012");
  assert.equal(formatMembershipNumber("20261128", 999), "4H-20261128999");
  assert.throws(
    () => formatMembershipNumber("20261128", 1000),
    DailyMembershipLimitError
  );
});

test("allocateMembershipNumber generates atomic daily sequences and resets on new day", async () => {
  const client = new PGlite();
  await client.waitReady;
  await client.exec(`
    CREATE TABLE daily_membership_counters (
      date_key TEXT PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0
    );
  `);
  const db = drizzle(client, { schema });

  const day1 = new Date("2026-11-28T04:00:00Z"); // 12:00 Manila
  const day2 = new Date("2026-11-29T04:00:00Z"); // 12:00 Manila
  const day3 = new Date("2026-11-30T04:00:00Z"); // 12:00 Manila

  const id1 = await db.transaction((tx) => allocateMembershipNumber(tx, day1));
  const id2 = await db.transaction((tx) => allocateMembershipNumber(tx, day1));
  const idDay2 = await db.transaction((tx) => allocateMembershipNumber(tx, day2));

  assert.equal(id1, "4H-20261128001");
  assert.equal(id2, "4H-20261128002");
  assert.equal(idDay2, "4H-20261129001");

  // Concurrent allocations on day 3 must produce strictly unique IDs
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () =>
      db.transaction((tx) => allocateMembershipNumber(tx, day3))
    )
  );
  assert.equal(new Set(concurrent).size, 5);
  assert.deepEqual(concurrent.sort(), [
    "4H-20261130001",
    "4H-20261130002",
    "4H-20261130003",
    "4H-20261130004",
    "4H-20261130005",
  ]);

  await client.close();
});

test("validation schemas accept both new and legacy membership numbers", () => {
  assert.equal(
    otpRequestSchema.safeParse({
      membershipNumber: "4H-20261128001",
      email: "member@example.com",
    }).success,
    true
  );
  assert.equal(
    otpRequestSchema.safeParse({
      membershipNumber: "4H-2026-000001",
      email: "member@example.com",
    }).success,
    true
  );
  assert.equal(
    otpVerifySchema.safeParse({
      membershipNumber: "4H-20261128001",
      otp: "123456",
    }).success,
    true
  );
  assert.equal(
    otpRequestSchema.safeParse({
      membershipNumber: "INVALID-123",
      email: "member@example.com",
    }).success,
    false
  );
});
