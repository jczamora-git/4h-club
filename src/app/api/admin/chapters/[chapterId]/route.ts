import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  approveMemberInTransaction,
  InvalidApprovalStateError,
  UnresolvedDuplicateFlagError,
} from "@/lib/member-registration";
import {
  assignExistingMemberToChapter,
  ChapterMembershipError,
  removeMemberChapterAffiliation,
  transferMemberChapter,
} from "@/lib/chapter-membership";
import { DailyMembershipLimitError } from "@/lib/membership-number";
import { mediaUrlForKey } from "@/lib/media-storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ chapterId: string }> }
) {
  try {
    await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { chapterId: rawId } = await context.params;
    const chapterId = Number(rawId);
    if (!Number.isInteger(chapterId) || chapterId <= 0) {
      return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
    }

    const db = await getDb();
    const { searchParams } = new URL(request.url);

    // Optional member search for "Assign Existing Member" modal
    const searchMembersQuery = searchParams.get("searchMembers");
    if (searchMembersQuery !== null) {
      const q = searchMembersQuery.trim();
      const baseCond = and(
        eq(schema.members.approvalStatus, "approved"),
        eq(schema.members.isRevoked, false),
        eq(schema.members.isArchived, false)
      );
      const whereClause = q
        ? and(
            baseCond,
            or(
              ilike(schema.members.fullName, `%${q}%`),
              ilike(schema.members.email, `%${q}%`),
              ilike(schema.members.membershipNumber, `%${q}%`)
            )
          )
        : baseCond;

      const matches = await db
        .select({
          id: schema.members.id,
          membershipNumber: schema.members.membershipNumber,
          fullName: schema.members.fullName,
          email: schema.members.email,
          province: schema.members.province,
          municipality: schema.members.municipality,
          chapterId: schema.members.chapterId,
          chapterAffiliationText: schema.members.chapterAffiliationText,
          approvedAt: schema.members.approvedAt,
        })
        .from(schema.members)
        .where(whereClause)
        .orderBy(asc(schema.members.fullName))
        .limit(20);

      return NextResponse.json({ items: matches });
    }

    const [chapter] = await db
      .select()
      .from(schema.chapters)
      .where(eq(schema.chapters.id, chapterId))
      .limit(1);

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found." }, { status: 404 });
    }

    const rosterQuery = (searchParams.get("q") || "").trim();
    const rosterStatus = searchParams.get("status") || "active"; // active | all | inactive
    const page = Math.max(1, Number(searchParams.get("page") || "1"));
    const pageSize = Math.min(50, Math.max(5, Number(searchParams.get("pageSize") || "15")));

    // Real DB counts
    const [activeCountRows, pendingAppsRows, allChapterPendingIdsRows, allChapters] =
      await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.members)
          .where(
            and(
              eq(schema.members.chapterId, chapterId),
              eq(schema.members.approvalStatus, "approved"),
              eq(schema.members.isRevoked, false),
              eq(schema.members.isArchived, false)
            )
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.members)
          .where(
            and(
              eq(schema.members.chapterId, chapterId),
              eq(schema.members.approvalStatus, "pending"),
              eq(schema.members.isArchived, false)
            )
          ),
        db
          .select({ id: schema.members.id })
          .from(schema.members)
          .where(
            and(
              eq(schema.members.chapterId, chapterId),
              eq(schema.members.approvalStatus, "pending"),
              eq(schema.members.isArchived, false)
            )
          ),
        db
          .select({
            id: schema.chapters.id,
            name: schema.chapters.name,
            municipality: schema.chapters.municipality,
            province: schema.chapters.province,
            status: schema.chapters.status,
            slug: schema.chapters.slug,
          })
          .from(schema.chapters)
          .orderBy(asc(schema.chapters.name)),
      ]);

    const pendingIds = allChapterPendingIdsRows.map((r) => r.id);
    let flaggedApplicationsCount = 0;
    if (pendingIds.length > 0) {
      const flaggedRows = await db
        .select({ count: sql<number>`count(distinct ${schema.duplicateFlags.memberId})::int` })
        .from(schema.duplicateFlags)
        .where(
          and(
            inArray(schema.duplicateFlags.memberId, pendingIds),
            eq(schema.duplicateFlags.reviewStatus, "pending")
          )
        );
      flaggedApplicationsCount = flaggedRows[0]?.count ?? 0;
    }

    const approvedActiveCount = activeCountRows[0]?.count ?? 0;
    const pendingApplicationsCount = pendingAppsRows[0]?.count ?? 0;

    // Roster query
    const rosterConditions = [
      eq(schema.members.chapterId, chapterId),
      eq(schema.members.approvalStatus, "approved"),
    ];
    if (rosterStatus === "active") {
      rosterConditions.push(eq(schema.members.isRevoked, false));
      rosterConditions.push(eq(schema.members.isArchived, false));
    } else if (rosterStatus === "inactive") {
      rosterConditions.push(
        or(eq(schema.members.isRevoked, true), eq(schema.members.isArchived, true))!
      );
    }
    if (rosterQuery) {
      rosterConditions.push(
        or(
          ilike(schema.members.fullName, `%${rosterQuery}%`),
          ilike(schema.members.email, `%${rosterQuery}%`),
          ilike(schema.members.membershipNumber, `%${rosterQuery}%`)
        )!
      );
    }
    const rosterWhere = and(...rosterConditions);

    const [rosterRows, rosterCountRows] = await Promise.all([
      db
        .select({
          id: schema.members.id,
          membershipNumber: schema.members.membershipNumber,
          fullName: schema.members.fullName,
          email: schema.members.email,
          contactNumber: schema.members.contactNumber,
          birthDate: schema.members.birthDate,
          province: schema.members.province,
          municipality: schema.members.municipality,
          barangay: schema.members.barangay,
          chapterId: schema.members.chapterId,
          chapterAffiliationText: schema.members.chapterAffiliationText,
          interestArea: schema.members.interestArea,
          orientationStatus: schema.members.orientationStatus,
          verificationStatus: schema.members.verificationStatus,
          approvalStatus: schema.members.approvalStatus,
          approvedAt: schema.members.approvedAt,
          isRevoked: schema.members.isRevoked,
          revocationReason: schema.members.revocationReason,
          isArchived: schema.members.isArchived,
          archiveReason: schema.members.archiveReason,
          profileImageKey: schema.members.profileImageKey,
          createdAt: schema.members.createdAt,
        })
        .from(schema.members)
        .where(rosterWhere)
        .orderBy(desc(schema.members.approvedAt), desc(schema.members.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.members)
        .where(rosterWhere),
    ]);

    // Fetch active chapter join date for roster members
    const rosterMemberIds = rosterRows.map((m) => m.id);
    const joinedAtMap = new Map<number, Date>();
    if (rosterMemberIds.length > 0) {
      const historyRows = await db
        .select({
          memberId: schema.chapterMembershipHistory.memberId,
          joinedAt: schema.chapterMembershipHistory.joinedAt,
        })
        .from(schema.chapterMembershipHistory)
        .where(
          and(
            eq(schema.chapterMembershipHistory.chapterId, chapterId),
            inArray(schema.chapterMembershipHistory.memberId, rosterMemberIds),
            isNull(schema.chapterMembershipHistory.leftAt)
          )
        );
      for (const h of historyRows) {
        joinedAtMap.set(h.memberId, h.joinedAt);
      }
    }

    const rosterItems = rosterRows.map((m) => ({
      ...m,
      profilePhotoUrl: mediaUrlForKey(m.profileImageKey),
      joinedChapterAt: joinedAtMap.get(m.id) ?? m.approvedAt ?? m.createdAt,
    }));

    // Applications tab: pending / declined applicants requesting this chapter
    const applicationRows = await db
      .select({
        id: schema.members.id,
        membershipNumber: schema.members.membershipNumber,
        fullName: schema.members.fullName,
        email: schema.members.email,
        contactNumber: schema.members.contactNumber,
        birthDate: schema.members.birthDate,
        province: schema.members.province,
        municipality: schema.members.municipality,
        barangay: schema.members.barangay,
        chapterId: schema.members.chapterId,
        chapterAffiliationText: schema.members.chapterAffiliationText,
        interestArea: schema.members.interestArea,
        orientationStatus: schema.members.orientationStatus,
        registrationStatus: schema.members.registrationStatus,
        verificationStatus: schema.members.verificationStatus,
        approvalStatus: schema.members.approvalStatus,
        isArchived: schema.members.isArchived,
        createdAt: schema.members.createdAt,
      })
      .from(schema.members)
      .where(
        and(
          eq(schema.members.chapterId, chapterId),
          or(
            eq(schema.members.approvalStatus, "pending"),
            eq(schema.members.approvalStatus, "declined")
          ),
          eq(schema.members.isArchived, false)
        )
      )
      .orderBy(desc(schema.members.createdAt));

    const appIds = applicationRows.map((a) => a.id);
    const flagsByApp = new Map<number, Array<Record<string, unknown>>>();
    if (appIds.length > 0) {
      const flags = await db
        .select()
        .from(schema.duplicateFlags)
        .where(inArray(schema.duplicateFlags.memberId, appIds))
        .orderBy(desc(schema.duplicateFlags.createdAt));

      const matchedIds = Array.from(new Set(flags.map((f) => f.matchedMemberId)));
      const matchedMap = new Map<number, Record<string, unknown>>();
      if (matchedIds.length > 0) {
        const matchedRows = await db
          .select({
            id: schema.members.id,
            membershipNumber: schema.members.membershipNumber,
            fullName: schema.members.fullName,
            birthDate: schema.members.birthDate,
            email: schema.members.email,
            contactNumber: schema.members.contactNumber,
            province: schema.members.province,
            municipality: schema.members.municipality,
            barangay: schema.members.barangay,
            chapterId: schema.members.chapterId,
            chapterAffiliationText: schema.members.chapterAffiliationText,
            approvalStatus: schema.members.approvalStatus,
            isRevoked: schema.members.isRevoked,
            isArchived: schema.members.isArchived,
          })
          .from(schema.members)
          .where(inArray(schema.members.id, matchedIds));
        for (const mr of matchedRows) {
          matchedMap.set(mr.id, mr);
        }
      }

      for (const f of flags) {
        const list = flagsByApp.get(f.memberId) ?? [];
        list.push({
          ...f,
          matchedMember: matchedMap.get(f.matchedMemberId) ?? null,
        });
        flagsByApp.set(f.memberId, list);
      }
    }

    const applications = applicationRows.map((app) => {
      const appFlags = flagsByApp.get(app.id) ?? [];
      const pendingFlag =
        appFlags.find((f) => (f as { reviewStatus?: string }).reviewStatus === "pending") ?? null;
      return {
        ...app,
        flags: appFlags,
        pendingFlag,
      };
    });

    // Recent chapter membership activity
    const recentHistory = await db
      .select({
        id: schema.chapterMembershipHistory.id,
        memberId: schema.chapterMembershipHistory.memberId,
        joinedAt: schema.chapterMembershipHistory.joinedAt,
        leftAt: schema.chapterMembershipHistory.leftAt,
        assignmentReason: schema.chapterMembershipHistory.assignmentReason,
        leftReason: schema.chapterMembershipHistory.leftReason,
        memberName: schema.members.fullName,
        membershipNumber: schema.members.membershipNumber,
      })
      .from(schema.chapterMembershipHistory)
      .innerJoin(schema.members, eq(schema.chapterMembershipHistory.memberId, schema.members.id))
      .where(eq(schema.chapterMembershipHistory.chapterId, chapterId))
      .orderBy(desc(schema.chapterMembershipHistory.createdAt))
      .limit(10);

    return NextResponse.json({
      chapter: {
        ...chapter,
        isDemo: chapter.slug.startsWith("demo-"),
      },
      stats: {
        approvedActiveCount,
        pendingApplicationsCount,
        flaggedApplicationsCount,
        formationProgress: {
          current: approvedActiveCount,
          required: 15,
        },
      },
      recentActivity: recentHistory,
      roster: {
        items: rosterItems,
        total: rosterCountRows[0]?.count ?? 0,
        page,
        pageSize,
      },
      applications,
      allChapters,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Chapter workspace GET error:", err);
    return NextResponse.json({ error: "Failed to load chapter workspace." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ chapterId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { chapterId: rawId } = await context.params;
    const chapterId = Number(rawId);
    if (!Number.isInteger(chapterId) || chapterId <= 0) {
      return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
    }

    const body = (await request.json()) as {
      action:
        | "assign_member"
        | "transfer_member"
        | "remove_affiliation"
        | "approve_application"
        | "decline_application";
      memberId: number;
      toChapterId?: number;
      reason?: string;
    };

    if (!body.memberId || !body.action) {
      return NextResponse.json(
        { error: "Action and memberId are required." },
        { status: 400 }
      );
    }

    const db = await getDb();

    if (body.action === "assign_member") {
      const result = await db.transaction((tx) =>
        assignExistingMemberToChapter(tx, {
          memberId: body.memberId,
          chapterId,
          reason: body.reason,
          adminId: admin.adminId,
          adminName: admin.name,
        })
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "chapter.member_assigned",
        entityType: "chapter",
        entityId: chapterId,
        details: {
          memberId: body.memberId,
          membershipNumber: result.member.membershipNumber,
          changed: result.changed,
        },
      });

      revalidatePath("/admin");
      return NextResponse.json({ item: result.member });
    }

    if (body.action === "transfer_member") {
      if (!body.toChapterId) {
        return NextResponse.json(
          { error: "Destination chapter is required." },
          { status: 400 }
        );
      }

      const result = await db.transaction((tx) =>
        transferMemberChapter(tx, {
          memberId: body.memberId,
          toChapterId: body.toChapterId!,
          reason: body.reason || "",
          adminId: admin.adminId,
          adminName: admin.name,
        })
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "chapter.member_transferred",
        entityType: "member",
        entityId: body.memberId,
        details: {
          fromChapterId: result.fromChapterId,
          toChapterId: result.toChapter.id,
          membershipNumber: result.member.membershipNumber,
          reason: body.reason,
        },
      });

      revalidatePath("/admin");
      return NextResponse.json({ item: result.member });
    }

    if (body.action === "remove_affiliation") {
      const result = await db.transaction((tx) =>
        removeMemberChapterAffiliation(tx, {
          memberId: body.memberId,
          chapterId,
          reason: body.reason || "",
          adminId: admin.adminId,
          adminName: admin.name,
        })
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "chapter.member_removed",
        entityType: "chapter",
        entityId: chapterId,
        details: {
          memberId: body.memberId,
          membershipNumber: result.member.membershipNumber,
          reason: body.reason,
        },
      });

      revalidatePath("/admin");
      return NextResponse.json({ item: result.member });
    }

    if (body.action === "approve_application") {
      const target = await db.query.members.findFirst({
        where: (m) => eq(m.id, body.memberId),
      });
      if (!target || target.chapterId !== chapterId) {
        return NextResponse.json(
          { error: "Applicant is not associated with this chapter." },
          { status: 404 }
        );
      }

      const result = await db.transaction((tx) =>
        approveMemberInTransaction(tx, body.memberId, admin.adminId, admin.name)
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "member.approved",
        entityType: "member",
        entityId: body.memberId,
        details: {
          chapterId,
          membershipNumber: result.member.membershipNumber,
          newlyIssued: result.newlyIssued,
        },
      });

      revalidatePath("/admin");
      return NextResponse.json({ item: result.member });
    }

    if (body.action === "decline_application") {
      const target = await db.query.members.findFirst({
        where: (m) => eq(m.id, body.memberId),
      });
      if (!target || target.chapterId !== chapterId) {
        return NextResponse.json(
          { error: "Applicant is not associated with this chapter." },
          { status: 404 }
        );
      }

      const [updated] = await db
        .update(schema.members)
        .set({
          approvalStatus: "declined",
          updatedAt: new Date(),
        })
        .where(eq(schema.members.id, body.memberId))
        .returning();

      await db.insert(schema.membershipRecords).values({
        memberId: body.memberId,
        recordType: "status_update",
        notes: `Application declined from chapter workspace by ${admin.name}.`,
        issuedByAdminId: admin.adminId,
      });

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "member.declined",
        entityType: "member",
        entityId: body.memberId,
        details: { chapterId },
      });

      return NextResponse.json({ item: updated });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (err instanceof ChapterMembershipError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    if (
      err instanceof UnresolvedDuplicateFlagError ||
      err instanceof InvalidApprovalStateError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof DailyMembershipLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    console.error("Chapter workspace POST error:", err);
    return NextResponse.json({ error: "Chapter membership action failed." }, { status: 500 });
  }
}
