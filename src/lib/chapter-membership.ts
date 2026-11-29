import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { suspendInvalidOfficerAssignmentsForMember } from "@/lib/org-chart";

type DbInstance = Awaited<ReturnType<typeof getDb>>;
type DbTransaction = Parameters<Parameters<DbInstance["transaction"]>[0]>[0];

export class ChapterMembershipError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ChapterMembershipError";
    this.statusCode = statusCode;
  }
}

export class MemberAlreadyAssignedError extends ChapterMembershipError {
  currentChapterId: number;

  constructor(currentChapterId: number) {
    super(
      "Member is already assigned to another chapter. Use the Transfer Chapter workflow instead.",
      409
    );
    this.name = "MemberAlreadyAssignedError";
    this.currentChapterId = currentChapterId;
  }
}

/**
 * Assign an existing approved, non-revoked, non-archived federation member
 * who currently has no chapter affiliation to a target chapter.
 * Never regenerates Membership ID or duplicates member records.
 */
export async function assignExistingMemberToChapter(
  tx: DbTransaction,
  params: {
    memberId: number;
    chapterId: number;
    reason?: string;
    adminId: number;
    adminName: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const reason = params.reason?.trim() || "Assigned to chapter by administrator";

  const [member] = await tx
    .select()
    .from(schema.members)
    .where(eq(schema.members.id, params.memberId))
    .limit(1);

  if (!member) {
    throw new ChapterMembershipError("Member record not found.", 404);
  }
  if (member.approvalStatus !== "approved" || member.isRevoked || member.isArchived) {
    throw new ChapterMembershipError(
      "Only approved, active (non-revoked, non-archived) federation members can be assigned to a chapter."
    );
  }

  const [chapter] = await tx
    .select()
    .from(schema.chapters)
    .where(eq(schema.chapters.id, params.chapterId))
    .limit(1);

  if (!chapter) {
    throw new ChapterMembershipError("Target chapter not found.", 404);
  }

  if (member.chapterId !== null && member.chapterId !== params.chapterId) {
    throw new MemberAlreadyAssignedError(member.chapterId);
  }

  if (member.chapterId === params.chapterId) {
    return { member, chapter, changed: false };
  }

  const [updated] = await tx
    .update(schema.members)
    .set({
      chapterId: chapter.id,
      chapterAffiliationText: chapter.name,
      updatedAt: now,
    })
    .where(eq(schema.members.id, member.id))
    .returning();

  await tx.insert(schema.chapterMembershipHistory).values({
    memberId: member.id,
    chapterId: chapter.id,
    joinedAt: now,
    leftAt: null,
    assignmentReason: reason,
    assignedByAdminId: params.adminId,
  });

  await tx.insert(schema.membershipRecords).values({
    memberId: member.id,
    recordType: "status_update",
    notes: `Assigned to ${chapter.name} by ${params.adminName}. Reason: ${reason}`,
    issuedByAdminId: params.adminId,
  });

  return { member: updated, chapter, changed: true };
}

/**
 * Atomically transfer an approved member from their current chapter to a
 * destination chapter, closing previous active history and preserving their
 * original official Membership ID.
 */
export async function transferMemberChapter(
  tx: DbTransaction,
  params: {
    memberId: number;
    toChapterId: number;
    reason: string;
    adminId: number;
    adminName: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const reason = params.reason.trim();
  if (reason.length < 3) {
    throw new ChapterMembershipError("A transfer reason (at least 3 characters) is required.");
  }

  const [member] = await tx
    .select()
    .from(schema.members)
    .where(eq(schema.members.id, params.memberId))
    .limit(1);

  if (!member) {
    throw new ChapterMembershipError("Member record not found.", 404);
  }
  if (member.approvalStatus !== "approved" || member.isRevoked || member.isArchived) {
    throw new ChapterMembershipError(
      "Only approved, active (non-revoked, non-archived) members can be transferred."
    );
  }

  const [toChapter] = await tx
    .select()
    .from(schema.chapters)
    .where(eq(schema.chapters.id, params.toChapterId))
    .limit(1);

  if (!toChapter) {
    throw new ChapterMembershipError("Destination chapter not found.", 404);
  }
  if (member.chapterId === toChapter.id) {
    throw new ChapterMembershipError("Member is already assigned to the selected destination chapter.");
  }

  const fromChapterId = member.chapterId;

  // Atomically close any open chapter history rows for this member
  await tx
    .update(schema.chapterMembershipHistory)
    .set({
      leftAt: now,
      leftReason: `Transferred to ${toChapter.name}: ${reason}`,
      removedByAdminId: params.adminId,
    })
    .where(
      and(
        eq(schema.chapterMembershipHistory.memberId, member.id),
        isNull(schema.chapterMembershipHistory.leftAt)
      )
    );

  // Update member's current chapter (membershipNumber is NEVER modified)
  const [updated] = await tx
    .update(schema.members)
    .set({
      chapterId: toChapter.id,
      chapterAffiliationText: toChapter.name,
      updatedAt: now,
    })
    .where(eq(schema.members.id, member.id))
    .returning();

  await tx.insert(schema.chapterMembershipHistory).values({
    memberId: member.id,
    chapterId: toChapter.id,
    joinedAt: now,
    leftAt: null,
    assignmentReason: reason,
    assignedByAdminId: params.adminId,
  });

  await tx.insert(schema.membershipRecords).values({
    memberId: member.id,
    recordType: "status_update",
    notes: `Transferred to ${toChapter.name} by ${params.adminName}. Reason: ${reason}`,
    issuedByAdminId: params.adminId,
  });

  if (fromChapterId !== null) {
    await suspendInvalidOfficerAssignmentsForMember(tx, {
      memberId: member.id,
      leftChapterId: fromChapterId,
      reason: `Member transferred to ${toChapter.name}: ${reason}`,
      adminId: params.adminId,
      now,
    });
  }

  return { member: updated, fromChapterId, toChapter };
}

/**
 * Remove a member's affiliation from a chapter without revoking their
 * federation membership or altering their official Membership ID.
 */
export async function removeMemberChapterAffiliation(
  tx: DbTransaction,
  params: {
    memberId: number;
    chapterId: number;
    reason: string;
    adminId: number;
    adminName: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const reason = params.reason.trim();
  if (reason.length < 3) {
    throw new ChapterMembershipError("A removal reason (at least 3 characters) is required.");
  }

  const [member] = await tx
    .select()
    .from(schema.members)
    .where(eq(schema.members.id, params.memberId))
    .limit(1);

  if (!member) {
    throw new ChapterMembershipError("Member record not found.", 404);
  }
  if (member.chapterId !== params.chapterId) {
    throw new ChapterMembershipError("Member is not currently assigned to this chapter.");
  }

  const [chapter] = await tx
    .select({ id: schema.chapters.id, name: schema.chapters.name })
    .from(schema.chapters)
    .where(eq(schema.chapters.id, params.chapterId))
    .limit(1);

  await tx
    .update(schema.chapterMembershipHistory)
    .set({
      leftAt: now,
      leftReason: reason,
      removedByAdminId: params.adminId,
    })
    .where(
      and(
        eq(schema.chapterMembershipHistory.memberId, member.id),
        eq(schema.chapterMembershipHistory.chapterId, params.chapterId),
        isNull(schema.chapterMembershipHistory.leftAt)
      )
    );

  // Unassign chapter while preserving approvalStatus, membershipNumber, and isRevoked
  const [updated] = await tx
    .update(schema.members)
    .set({
      chapterId: null,
      chapterAffiliationText: null,
      updatedAt: now,
    })
    .where(eq(schema.members.id, member.id))
    .returning();

  await tx.insert(schema.membershipRecords).values({
    memberId: member.id,
    recordType: "status_update",
    notes: `Removed from ${chapter?.name ?? `chapter #${params.chapterId}`} by ${params.adminName}. Federation membership preserved. Reason: ${reason}`,
    issuedByAdminId: params.adminId,
  });

  await suspendInvalidOfficerAssignmentsForMember(tx, {
    memberId: member.id,
    leftChapterId: params.chapterId,
    reason: `Chapter affiliation removed: ${reason}`,
    adminId: params.adminId,
    now,
  });

  return { member: updated };
}
