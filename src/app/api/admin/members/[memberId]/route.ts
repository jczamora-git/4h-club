import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { mediaUrlForKey } from "@/lib/media-storage";
import { calculateAgeFromBirthDate } from "@/lib/validation";

const VALID_RELATIONSHIPS = new Set(["owner", "steward", "member_affiliated"]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { memberId: rawId } = await context.params;
    const memberId = Number(rawId);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
    }

    const db = await getDb();
    const [member] = await db
      .select()
      .from(schema.members)
      .where(eq(schema.members.id, memberId))
      .limit(1);

    if (!member) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    const [
      chapterRows,
      chapterHistory,
      officerAssignments,
      linkedFarms,
      membershipRecords,
      allFarms,
    ] = await Promise.all([
      member.chapterId
        ? db
            .select({
              id: schema.chapters.id,
              name: schema.chapters.name,
              slug: schema.chapters.slug,
              municipality: schema.chapters.municipality,
              province: schema.chapters.province,
            })
            .from(schema.chapters)
            .where(eq(schema.chapters.id, member.chapterId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          id: schema.chapterMembershipHistory.id,
          chapterId: schema.chapterMembershipHistory.chapterId,
          chapterName: schema.chapters.name,
          joinedAt: schema.chapterMembershipHistory.joinedAt,
          leftAt: schema.chapterMembershipHistory.leftAt,
          assignmentReason: schema.chapterMembershipHistory.assignmentReason,
          leftReason: schema.chapterMembershipHistory.leftReason,
        })
        .from(schema.chapterMembershipHistory)
        .innerJoin(
          schema.chapters,
          eq(schema.chapterMembershipHistory.chapterId, schema.chapters.id)
        )
        .where(eq(schema.chapterMembershipHistory.memberId, memberId))
        .orderBy(desc(schema.chapterMembershipHistory.joinedAt)),
      db
        .select({
          id: schema.organizationOfficerAssignments.id,
          positionId: schema.organizationOfficerAssignments.positionId,
          positionTitle: schema.organizationPositions.title,
          chartId: schema.organizationCharts.id,
          chartTitle: schema.organizationCharts.title,
          scopeType: schema.organizationCharts.scopeType,
          chapterId: schema.organizationCharts.chapterId,
          startDate: schema.organizationOfficerAssignments.startDate,
          endDate: schema.organizationOfficerAssignments.endDate,
          termLabel: schema.organizationOfficerAssignments.termLabel,
          publicConsent: schema.organizationOfficerAssignments.publicConsent,
          status: schema.organizationOfficerAssignments.status,
          notes: schema.organizationOfficerAssignments.notes,
        })
        .from(schema.organizationOfficerAssignments)
        .innerJoin(
          schema.organizationPositions,
          eq(schema.organizationOfficerAssignments.positionId, schema.organizationPositions.id)
        )
        .innerJoin(
          schema.organizationCharts,
          eq(schema.organizationPositions.chartId, schema.organizationCharts.id)
        )
        .where(eq(schema.organizationOfficerAssignments.memberId, memberId))
        .orderBy(desc(schema.organizationOfficerAssignments.startDate)),
      db
        .select({
          linkId: schema.farmMemberLinks.id,
          relationshipType: schema.farmMemberLinks.relationshipType,
          isPrimary: schema.farmMemberLinks.isPrimary,
          notes: schema.farmMemberLinks.notes,
          farmId: schema.farms.id,
          slug: schema.farms.slug,
          name: schema.farms.name,
          publicLocationLabel: schema.farms.publicLocationLabel,
          municipality: schema.farms.municipality,
          province: schema.farms.province,
          offerings: schema.farms.offerings,
          imageUrl: schema.farms.imageUrl,
          isPublished: schema.farms.isPublished,
        })
        .from(schema.farmMemberLinks)
        .innerJoin(schema.farms, eq(schema.farmMemberLinks.farmId, schema.farms.id))
        .where(eq(schema.farmMemberLinks.memberId, memberId))
        .orderBy(asc(schema.farms.name)),
      db
        .select()
        .from(schema.membershipRecords)
        .where(eq(schema.membershipRecords.memberId, memberId))
        .orderBy(desc(schema.membershipRecords.createdAt)),
      db
        .select({
          id: schema.farms.id,
          name: schema.farms.name,
          municipality: schema.farms.municipality,
          province: schema.farms.province,
          isPublished: schema.farms.isPublished,
        })
        .from(schema.farms)
        .orderBy(asc(schema.farms.name)),
    ]);

    const age = calculateAgeFromBirthDate(member.birthDate);
    const isMinor = age !== null && age < 18;

    return NextResponse.json({
      member: {
        ...member,
        profilePhotoUrl: mediaUrlForKey(member.profileImageKey),
        age,
        isMinor,
        chapter: chapterRows[0] ?? null,
      },
      chapterHistory,
      officerAssignments,
      farms: linkedFarms,
      membershipRecords,
      allFarms,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Member profile GET error:", err);
    return NextResponse.json({ error: "Failed to load member profile." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { memberId: rawId } = await context.params;
    const memberId = Number(rawId);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
    }

    const body = (await request.json()) as {
      action?: "update_photo_consent" | "link_farm" | "unlink_farm";
      photoPublicConsent?: boolean;
      farmId?: number;
      relationshipType?: string;
      notes?: string;
    };

    const db = await getDb();
    const [member] = await db
      .select()
      .from(schema.members)
      .where(eq(schema.members.id, memberId))
      .limit(1);

    if (!member) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    if (body.action === "update_photo_consent") {
      const age = calculateAgeFromBirthDate(member.birthDate);
      const isMinor = age !== null && age < 18;
      if (body.photoPublicConsent && isMinor) {
        return NextResponse.json(
          { error: "Minor member photos cannot be authorized for public publication." },
          { status: 400 }
        );
      }
      const nextConsent = Boolean(body.photoPublicConsent);
      await db
        .update(schema.members)
        .set({ photoPublicConsent: nextConsent, updatedAt: new Date() })
        .where(eq(schema.members.id, memberId));

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "member.photo_consent_updated",
        entityType: "member",
        entityId: memberId,
        details: { photoPublicConsent: nextConsent },
      });

      revalidatePath("/organization");
      revalidatePath("/api/org-chart");
      return NextResponse.json({ photoPublicConsent: nextConsent });
    }

    if (body.action === "link_farm") {
      const farmId = Number(body.farmId);
      const rel = body.relationshipType || "steward";
      if (!Number.isInteger(farmId) || farmId <= 0 || !VALID_RELATIONSHIPS.has(rel)) {
        return NextResponse.json({ error: "Valid farm and relationship type required." }, { status: 400 });
      }
      const [farm] = await db
        .select({ id: schema.farms.id, primaryMemberId: schema.farms.primaryMemberId })
        .from(schema.farms)
        .where(eq(schema.farms.id, farmId))
        .limit(1);
      if (!farm) {
        return NextResponse.json({ error: "Farm not found." }, { status: 404 });
      }

      const existing = await db
        .select({ id: schema.farmMemberLinks.id })
        .from(schema.farmMemberLinks)
        .where(
          and(
            eq(schema.farmMemberLinks.farmId, farmId),
            eq(schema.farmMemberLinks.memberId, memberId)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        await db
          .update(schema.farmMemberLinks)
          .set({
            relationshipType: rel,
            notes: body.notes?.trim() || null,
          })
          .where(eq(schema.farmMemberLinks.id, existing[0].id));
      } else {
        await db.insert(schema.farmMemberLinks).values({
          farmId,
          memberId,
          relationshipType: rel,
          isPrimary: !farm.primaryMemberId,
          notes: body.notes?.trim() || null,
        });
      }

      if (!farm.primaryMemberId) {
        await db
          .update(schema.farms)
          .set({
            primaryMemberId: memberId,
            primaryRelationshipType: rel,
            updatedAt: new Date(),
          })
          .where(eq(schema.farms.id, farmId));
      }

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "farm.member_linked",
        entityType: "farm",
        entityId: farmId,
        details: { memberId, relationshipType: rel },
      });

      return NextResponse.json({ ok: true });
    }

    if (body.action === "unlink_farm") {
      const farmId = Number(body.farmId);
      if (!Number.isInteger(farmId) || farmId <= 0) {
        return NextResponse.json({ error: "Valid farm ID required." }, { status: 400 });
      }
      await db
        .delete(schema.farmMemberLinks)
        .where(
          and(
            eq(schema.farmMemberLinks.farmId, farmId),
            eq(schema.farmMemberLinks.memberId, memberId)
          )
        );
      await db
        .update(schema.farms)
        .set({
          primaryMemberId: null,
          primaryRelationshipType: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.farms.id, farmId),
            eq(schema.farms.primaryMemberId, memberId)
          )
        );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "farm.member_unlinked",
        entityType: "farm",
        entityId: farmId,
        details: { memberId },
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Member profile PATCH error:", err);
    return NextResponse.json({ error: "Failed to update member profile." }, { status: 500 });
  }
}
