import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";

type DbInstance = Awaited<ReturnType<typeof getDb>>;
type DbTransaction = Parameters<Parameters<DbInstance["transaction"]>[0]>[0];

export class OrgChartError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "OrgChartError";
    this.statusCode = statusCode;
  }
}

export interface PositionNodeRef {
  id: number;
  parentPositionId: number | null;
}

/**
 * Detect whether setting positionId's parent to candidateParentId would create
 * a circular reporting relationship (self-parent or ancestor cycle).
 */
export function wouldCreateCycle(
  positions: PositionNodeRef[],
  positionId: number,
  candidateParentId: number | null
): boolean {
  if (candidateParentId === null) return false;
  if (candidateParentId === positionId) return true;

  const parentMap = new Map<number, number | null>();
  for (const p of positions) {
    parentMap.set(p.id, p.parentPositionId);
  }

  let current: number | null = candidateParentId;
  const visited = new Set<number>();
  while (current !== null) {
    if (current === positionId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = parentMap.get(current) ?? null;
  }
  return false;
}

/**
 * Assign an approved, non-revoked, non-archived member to an organizational
 * position. Ends any previous active assignment on that position while
 * preserving historical records.
 */
export async function assignOfficerToPosition(
  tx: DbTransaction,
  params: {
    positionId: number;
    memberId: number;
    startDate?: string;
    termLabel?: string | null;
    publicConsent?: boolean;
    notes?: string | null;
    adminId: number;
    adminName: string;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const startDate =
    params.startDate?.trim() || now.toISOString().slice(0, 10);

  const [position] = await tx
    .select()
    .from(schema.organizationPositions)
    .where(eq(schema.organizationPositions.id, params.positionId))
    .limit(1);

  if (!position) {
    throw new OrgChartError("Organizational position not found.", 404);
  }
  if (!position.isActive) {
    throw new OrgChartError("Cannot assign an officer to an inactive position.");
  }

  const [chart] = await tx
    .select()
    .from(schema.organizationCharts)
    .where(eq(schema.organizationCharts.id, position.chartId))
    .limit(1);

  if (!chart) {
    throw new OrgChartError("Organizational chart not found.", 404);
  }

  const [member] = await tx
    .select()
    .from(schema.members)
    .where(eq(schema.members.id, params.memberId))
    .limit(1);

  if (!member) {
    throw new OrgChartError("Member record not found.", 404);
  }
  if (member.approvalStatus !== "approved" || member.isRevoked || member.isArchived) {
    throw new OrgChartError(
      "Only approved, active (non-revoked, non-archived) federation members can be assigned as officers."
    );
  }

  if (chart.scopeType === "chapter") {
    if (!chart.chapterId || member.chapterId !== chart.chapterId) {
      throw new OrgChartError(
        "Chapter officer positions can only be assigned to approved members currently affiliated with this chapter."
      );
    }
  }

  // End any existing active assignment on this single-occupancy position
  await tx
    .update(schema.organizationOfficerAssignments)
    .set({
      status: "ended",
      endDate: startDate,
      endedByAdminId: params.adminId,
      notes: `Replaced by ${member.fullName} (by ${params.adminName})`,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.organizationOfficerAssignments.positionId, position.id),
        eq(schema.organizationOfficerAssignments.status, "active")
      )
    );

  const [created] = await tx
    .insert(schema.organizationOfficerAssignments)
    .values({
      positionId: position.id,
      memberId: member.id,
      startDate,
      endDate: null,
      termLabel: params.termLabel?.trim() || null,
      publicConsent: Boolean(params.publicConsent),
      status: "active",
      notes: params.notes?.trim() || null,
      assignedByAdminId: params.adminId,
    })
    .returning();

  return { assignment: created, position, chart, member };
}

/**
 * End an active officer assignment (marking the position vacant while
 * preserving the historical assignment record).
 */
export async function removeOfficerFromPosition(
  tx: DbTransaction,
  params: {
    assignmentId: number;
    endDate?: string;
    notes?: string | null;
    adminId: number;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const endDate = params.endDate?.trim() || now.toISOString().slice(0, 10);

  const [existing] = await tx
    .select()
    .from(schema.organizationOfficerAssignments)
    .where(eq(schema.organizationOfficerAssignments.id, params.assignmentId))
    .limit(1);

  if (!existing) {
    throw new OrgChartError("Officer assignment not found.", 404);
  }
  if (existing.status !== "active") {
    return { assignment: existing };
  }

  const [updated] = await tx
    .update(schema.organizationOfficerAssignments)
    .set({
      status: "ended",
      endDate,
      endedByAdminId: params.adminId,
      notes: params.notes?.trim() || existing.notes,
      updatedAt: now,
    })
    .where(eq(schema.organizationOfficerAssignments.id, existing.id))
    .returning();

  return { assignment: updated };
}

/**
 * Keep organizational assignments consistent when a member transfers chapters,
 * is removed from a chapter, is revoked, or is archived.
 * Never deletes historical records — marks affected active assignments suspended/ended.
 */
export async function suspendInvalidOfficerAssignmentsForMember(
  tx: DbTransaction,
  params: {
    memberId: number;
    reason: string;
    leftChapterId?: number | null;
    adminId: number;
    now?: Date;
  }
) {
  const now = params.now ?? new Date();
  const today = now.toISOString().slice(0, 10);

  const activeAssignments = await tx
    .select({
      assignmentId: schema.organizationOfficerAssignments.id,
      scopeType: schema.organizationCharts.scopeType,
      chapterId: schema.organizationCharts.chapterId,
    })
    .from(schema.organizationOfficerAssignments)
    .innerJoin(
      schema.organizationPositions,
      eq(
        schema.organizationOfficerAssignments.positionId,
        schema.organizationPositions.id
      )
    )
    .innerJoin(
      schema.organizationCharts,
      eq(schema.organizationPositions.chartId, schema.organizationCharts.id)
    )
    .where(
      and(
        eq(schema.organizationOfficerAssignments.memberId, params.memberId),
        eq(schema.organizationOfficerAssignments.status, "active")
      )
    );

  const affectedIds = activeAssignments
    .filter((a) => {
      if (params.leftChapterId !== undefined && params.leftChapterId !== null) {
        return a.scopeType === "chapter" && a.chapterId === params.leftChapterId;
      }
      return true;
    })
    .map((a) => a.assignmentId);

  if (affectedIds.length === 0) {
    return 0;
  }

  await tx
    .update(schema.organizationOfficerAssignments)
    .set({
      status: "suspended",
      endDate: today,
      endedByAdminId: params.adminId,
      notes: params.reason,
      updatedAt: now,
    })
    .where(inArray(schema.organizationOfficerAssignments.id, affectedIds));

  return affectedIds.length;
}
