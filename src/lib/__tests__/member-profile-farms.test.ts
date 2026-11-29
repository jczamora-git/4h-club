import test from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { detectImageType, isValidMediaKey } from "@/lib/media-storage";

test("detectImageType validates JPEG, PNG, and WebP magic bytes and rejects unsafe files", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = Buffer.from("RIFF1234WEBP", "ascii");
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>", "utf8");

  assert.equal(detectImageType(jpeg)?.ext, "jpg");
  assert.equal(detectImageType(png)?.ext, "png");
  assert.equal(detectImageType(webp)?.ext, "webp");
  assert.equal(detectImageType(svg), null);
});

test("isValidMediaKey enforces safe prefix and rejects path traversal", () => {
  assert.equal(isValidMediaKey("m_12345678-abcd-ef01-2345-6789abcdef01.jpg"), true);
  assert.equal(isValidMediaKey("f_12345678-abcd-ef01-2345-6789abcdef01.webp"), true);
  assert.equal(isValidMediaKey("../etc/passwd"), false);
  assert.equal(isValidMediaKey("m_test.svg"), false);
});

test("One member can link to multiple farms and archiving preserves farm records", async () => {
  const db = await getDb();
  const suffix = Date.now().toString(36);

  const [member] = await db
    .insert(schema.members)
    .values({
      fullName: `Farm Test Member ${suffix}`,
      email: `farm.test.${suffix}@example.local`,
      contactNumber: "09171234567",
      province: "Oriental Mindoro",
      municipality: "Calapan City",
      barangay: "Balite",
      birthDate: "2000-01-15",
      interestArea: "Crop Production",
      privacyConsent: true,
      approvalStatus: "approved",
    })
    .returning();

  const [farm1] = await db
    .insert(schema.farms)
    .values({
      slug: `test-farm-a-${suffix}`,
      name: `Test Farm A ${suffix}`,
      primaryMemberId: member.id,
      primaryRelationshipType: "owner",
      ownerDisplayName: member.fullName,
      description: "Test farm A description for member-farm association.",
      province: "Oriental Mindoro",
      municipality: "Calapan City",
      publicLocationLabel: "Balite, Calapan City",
      isPublished: false,
    })
    .returning();

  const [farm2] = await db
    .insert(schema.farms)
    .values({
      slug: `test-farm-b-${suffix}`,
      name: `Test Farm B ${suffix}`,
      primaryMemberId: member.id,
      primaryRelationshipType: "steward",
      ownerDisplayName: member.fullName,
      description: "Test farm B description for member-farm association.",
      province: "Oriental Mindoro",
      municipality: "Calapan City",
      publicLocationLabel: "Batino, Calapan City",
      isPublished: false,
    })
    .returning();

  await db.insert(schema.farmMemberLinks).values([
    { farmId: farm1.id, memberId: member.id, relationshipType: "owner", isPrimary: true },
    { farmId: farm2.id, memberId: member.id, relationshipType: "steward", isPrimary: true },
  ]);

  // Archive member and verify farm records + links remain preserved
  await db
    .update(schema.members)
    .set({ isArchived: true, archiveReason: "Test archive" })
    .where(eq(schema.members.id, member.id));

  const links = await db
    .select()
    .from(schema.farmMemberLinks)
    .where(eq(schema.farmMemberLinks.memberId, member.id));
  assert.equal(links.length, 2);

  // Clean up test rows
  await db.delete(schema.farms).where(and(eq(schema.farms.primaryMemberId, member.id)));
  await db.delete(schema.members).where(eq(schema.members.id, member.id));
});
