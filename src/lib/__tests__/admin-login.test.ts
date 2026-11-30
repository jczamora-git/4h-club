import test from "node:test";
import assert from "node:assert/strict";
import { adminLoginSchema, normalizeAdminLoginIdentifier } from "../validation";

test("normalizeAdminLoginIdentifier appends @gmail.com only when @ is absent", () => {
  assert.equal(normalizeAdminLoginIdentifier("adminjc"), "adminjc@gmail.com");
  assert.equal(normalizeAdminLoginIdentifier("juan123"), "juan123@gmail.com");
  assert.equal(normalizeAdminLoginIdentifier("adminjc@gmail.com"), "adminjc@gmail.com");
  assert.equal(normalizeAdminLoginIdentifier("admin@yahoo.com"), "admin@yahoo.com");
  assert.equal(normalizeAdminLoginIdentifier("admin@outlook.com"), "admin@outlook.com");
  assert.equal(normalizeAdminLoginIdentifier("  AdminJC  "), "adminjc@gmail.com");
  assert.equal(normalizeAdminLoginIdentifier("  ADMIN@YAHOO.COM  "), "admin@yahoo.com");
});

test("adminLoginSchema validates normalized emails and rejects invalid inputs", () => {
  const gmailUser = adminLoginSchema.safeParse({
    email: "  adminjc  ",
    password: "SecretPassword123",
  });
  assert.equal(gmailUser.success, true);
  if (gmailUser.success) {
    assert.equal(gmailUser.data.email, "adminjc@gmail.com");
  }

  const yahooUser = adminLoginSchema.safeParse({
    email: "ADMIN@YAHOO.COM",
    password: "SecretPassword123",
  });
  assert.equal(yahooUser.success, true);
  if (yahooUser.success) {
    assert.equal(yahooUser.data.email, "admin@yahoo.com");
  }

  const invalidSpace = adminLoginSchema.safeParse({
    email: "invalid user",
    password: "SecretPassword123",
  });
  assert.equal(invalidSpace.success, false);

  const invalidDoubleAt = adminLoginSchema.safeParse({
    email: "bad@@gmail.com",
    password: "SecretPassword123",
  });
  assert.equal(invalidDoubleAt.success, false);

  const emptyEmail = adminLoginSchema.safeParse({
    email: "   ",
    password: "SecretPassword123",
  });
  assert.equal(emptyEmail.success, false);
});
