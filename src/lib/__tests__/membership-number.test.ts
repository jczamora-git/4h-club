import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateMembershipNumber,
  DailyMembershipLimitError,
  formatMembershipNumber,
  getManilaDateKey,
} from "../membership-number";
import { otpRequestSchema, otpVerifySchema } from "../validation";

function createInMemoryCounterExecutor() {
  const counters = new Map<string, number>();
  return {
    insert: () => ({
      values: (val: { dateKey: string; lastSeq: number }) => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            const next = (counters.get(val.dateKey) ?? 0) + 1;
            counters.set(val.dateKey, next);
            return [{ lastSeq: next }];
          },
        }),
      }),
    }),
  };
}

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
  const executor = createInMemoryCounterExecutor();

  const day1 = new Date("2026-11-28T04:00:00Z"); // 12:00 Manila
  const day2 = new Date("2026-11-29T04:00:00Z"); // 12:00 Manila
  const day3 = new Date("2026-11-30T04:00:00Z"); // 12:00 Manila

  const id1 = await allocateMembershipNumber(executor, day1);
  const id2 = await allocateMembershipNumber(executor, day1);
  const idDay2 = await allocateMembershipNumber(executor, day2);

  assert.equal(id1, "4H-20261128001");
  assert.equal(id2, "4H-20261128002");
  assert.equal(idDay2, "4H-20261129001");

  // Concurrent allocations on day 3 must produce strictly unique IDs
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () => allocateMembershipNumber(executor, day3))
  );
  assert.equal(new Set(concurrent).size, 5);
  assert.deepEqual(concurrent.sort(), [
    "4H-20261130001",
    "4H-20261130002",
    "4H-20261130003",
    "4H-20261130004",
    "4H-20261130005",
  ]);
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
