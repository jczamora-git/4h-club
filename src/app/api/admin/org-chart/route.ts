import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  assignOfficerToPosition,
  OrgChartError,
  removeOfficerFromPosition,
  wouldCreateCycle,
} from "@/lib/org-chart";
import { mediaUrlForKey } from "@/lib/media-storage";
import { calculateAgeFromBirthDate } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") === "chapter" ? "chapter" : "federation";
    const chapterIdParam = searchParams.get("chapterId");
    const chapterId = chapterIdParam ? Number(chapterIdParam) : null;

    // Search eligible members for officer assignment
    const searchMembers = searchParams.get("searchMembers");
    if (searchMembers !== null) {
      const q = searchMembers.trim();
      const conditions = [
        eq(schema.members.approvalStatus, "approved"),
        eq(schema.members.isRevoked, false),
        eq(schema.members.isArchived, false),
      ];
      if (scope === "chapter" && chapterId) {
        conditions.push(eq(schema.members.chapterId, chapterId));
      }
      if (q) {
        conditions.push(
          or(
            ilike(schema.members.fullName, `%${q}%`),
            ilike(schema.members.email, `%${q}%`),
            ilike(schema.members.membershipNumber, `%${q}%`)
          )!
        );
      }

      const candidates = await db
        .select({
          id: schema.members.id,
          membershipNumber: schema.members.membershipNumber,
          fullName: schema.members.fullName,
          birthDate: schema.members.birthDate,
          chapterId: schema.members.chapterId,
          chapterAffiliationText: schema.members.chapterAffiliationText,
          municipality: schema.members.municipality,
          profileImageKey: schema.members.profileImageKey,
          photoPublicConsent: schema.members.photoPublicConsent,
        })
        .from(schema.members)
        .where(and(...conditions))
        .orderBy(asc(schema.members.fullName))
        .limit(20);

      const enrichedCandidates = candidates.map((c) => {
        const age = calculateAgeFromBirthDate(c.birthDate);
        return {
          id: c.id,
          membershipNumber: c.membershipNumber,
          fullName: c.fullName,
          chapterId: c.chapterId,
          chapterAffiliationText: c.chapterAffiliationText,
          municipality: c.municipality,
          profilePhotoUrl: mediaUrlForKey(c.profileImageKey),
          photoPublicConsent: c.photoPublicConsent,
          isMinor: age !== null && age < 18,
        };
      });

      return NextResponse.json({ items: enrichedCandidates });
    }

    const allChapters = await db
      .select({
        id: schema.chapters.id,
        name: schema.chapters.name,
        slug: schema.chapters.slug,
        municipality: schema.chapters.municipality,
        status: schema.chapters.status,
      })
      .from(schema.chapters)
      .orderBy(asc(schema.chapters.name));

    let chart =
      scope === "federation"
        ? (
            await db
              .select()
              .from(schema.organizationCharts)
              .where(
                and(
                  eq(schema.organizationCharts.scopeType, "federation"),
                  isNull(schema.organizationCharts.chapterId)
                )
              )
              .limit(1)
          )[0] ?? null
        : chapterId
          ? (
              await db
                .select()
                .from(schema.organizationCharts)
                .where(
                  and(
                    eq(schema.organizationCharts.scopeType, "chapter"),
                    eq(schema.organizationCharts.chapterId, chapterId)
                  )
                )
                .limit(1)
            )[0] ?? null
          : null;

    // Auto-create provisional chart for a newly created chapter when opened in Admin
    if (!chart && scope === "chapter" && chapterId) {
      const targetChapter = allChapters.find((c) => c.id === chapterId);
      if (targetChapter) {
        const [createdChart] = await db
          .insert(schema.organizationCharts)
          .values({
            scopeType: "chapter",
            chapterId,
            status: "provisional",
            title: `${targetChapter.name} — Organizational Chart`,
          })
          .returning();
        chart = createdChart;
      }
    }

    if (!chart) {
      return NextResponse.json({
        chart: null,
        positions: [],
        history: [],
        chapters: allChapters,
      });
    }

    const positions = await db
      .select()
      .from(schema.organizationPositions)
      .where(eq(schema.organizationPositions.chartId, chart.id))
      .orderBy(
        asc(schema.organizationPositions.displayOrder),
        asc(schema.organizationPositions.id)
      );

    const posIds = positions.map((p) => p.id);
    const activeByPos = new Map<number, Record<string, unknown>>();
    const history: Array<Record<string, unknown>> = [];

    if (posIds.length > 0) {
      const assignments = await db
        .select({
          id: schema.organizationOfficerAssignments.id,
          positionId: schema.organizationOfficerAssignments.positionId,
          memberId: schema.organizationOfficerAssignments.memberId,
          startDate: schema.organizationOfficerAssignments.startDate,
          endDate: schema.organizationOfficerAssignments.endDate,
          termLabel: schema.organizationOfficerAssignments.termLabel,
          publicConsent: schema.organizationOfficerAssignments.publicConsent,
          status: schema.organizationOfficerAssignments.status,
          notes: schema.organizationOfficerAssignments.notes,
          createdAt: schema.organizationOfficerAssignments.createdAt,
          memberName: schema.members.fullName,
          membershipNumber: schema.members.membershipNumber,
          memberIsRevoked: schema.members.isRevoked,
          memberIsArchived: schema.members.isArchived,
          memberChapterId: schema.members.chapterId,
          profileImageKey: schema.members.profileImageKey,
        })
        .from(schema.organizationOfficerAssignments)
        .innerJoin(
          schema.members,
          eq(schema.organizationOfficerAssignments.memberId, schema.members.id)
        )
        .where(inArray(schema.organizationOfficerAssignments.positionId, posIds))
        .orderBy(desc(schema.organizationOfficerAssignments.createdAt));

      const posTitleMap = new Map(positions.map((p) => [p.id, p.title]));
      for (const a of assignments) {
        if (a.status === "active" && !activeByPos.has(a.positionId)) {
          activeByPos.set(a.positionId, {
            ...a,
            officerPhotoUrl: mediaUrlForKey(a.profileImageKey),
          });
        }
        history.push({
          ...a,
          positionTitle: posTitleMap.get(a.positionId) ?? "Position",
        });
      }
    }

    const enrichedPositions = positions.map((p) => ({
      ...p,
      activeAssignment: activeByPos.get(p.id) ?? null,
    }));

    return NextResponse.json({
      chart,
      positions: enrichedPositions,
      history,
      chapters: allChapters,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Admin org-chart GET error:", err);
    return NextResponse.json({ error: "Failed to load organizational chart." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as {
      action: "create_position" | "assign_officer" | "remove_officer";
      chartId?: number;
      title?: string;
      parentPositionId?: number | null;
      displayOrder?: number;
      positionId?: number;
      memberId?: number;
      startDate?: string;
      termLabel?: string | null;
      publicConsent?: boolean;
      notes?: string | null;
      assignmentId?: number;
      endDate?: string;
    };

    const db = await getDb();

    if (body.action === "create_position") {
      if (!body.chartId || !body.title?.trim()) {
        return NextResponse.json(
          { error: "chartId and position title are required." },
          { status: 400 }
        );
      }

      const [chart] = await db
        .select()
        .from(schema.organizationCharts)
        .where(eq(schema.organizationCharts.id, body.chartId))
        .limit(1);
      if (!chart) {
        return NextResponse.json({ error: "Chart not found." }, { status: 404 });
      }

      const existingPositions = await db
        .select({
          id: schema.organizationPositions.id,
          parentPositionId: schema.organizationPositions.parentPositionId,
        })
        .from(schema.organizationPositions)
        .where(eq(schema.organizationPositions.chartId, chart.id));

      const parentId = body.parentPositionId ?? null;
      if (parentId !== null && !existingPositions.some((p) => p.id === parentId)) {
        return NextResponse.json(
          { error: "Selected parent position does not belong to this chart." },
          { status: 400 }
        );
      }

      const [created] = await db
        .insert(schema.organizationPositions)
        .values({
          chartId: chart.id,
          title: body.title.trim(),
          parentPositionId: parentId,
          displayOrder: Number(body.displayOrder ?? existingPositions.length + 1),
          isActive: true,
        })
        .returning();

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "org_chart.position_created",
        entityType: "organization_position",
        entityId: created.id,
        details: { chartId: chart.id, title: created.title },
      });

      revalidatePath("/organization");
      return NextResponse.json({ item: created }, { status: 201 });
    }

    if (body.action === "assign_officer") {
      if (!body.positionId || !body.memberId) {
        return NextResponse.json(
          { error: "positionId and memberId are required." },
          { status: 400 }
        );
      }

      const result = await db.transaction((tx) =>
        assignOfficerToPosition(tx, {
          positionId: body.positionId!,
          memberId: body.memberId!,
          startDate: body.startDate,
          termLabel: body.termLabel,
          publicConsent: body.publicConsent,
          notes: body.notes,
          adminId: admin.adminId,
          adminName: admin.name,
        })
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "org_chart.officer_assigned",
        entityType: "organization_officer_assignment",
        entityId: result.assignment.id,
        details: {
          chartId: result.chart.id,
          positionId: result.position.id,
          positionTitle: result.position.title,
          memberId: result.member.id,
          membershipNumber: result.member.membershipNumber,
        },
      });

      revalidatePath("/organization");
      return NextResponse.json({ item: result.assignment }, { status: 201 });
    }

    if (body.action === "remove_officer") {
      if (!body.assignmentId) {
        return NextResponse.json({ error: "assignmentId is required." }, { status: 400 });
      }

      const result = await db.transaction((tx) =>
        removeOfficerFromPosition(tx, {
          assignmentId: body.assignmentId!,
          endDate: body.endDate,
          notes: body.notes,
          adminId: admin.adminId,
        })
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "org_chart.officer_removed",
        entityType: "organization_officer_assignment",
        entityId: result.assignment.id,
      });

      revalidatePath("/organization");
      return NextResponse.json({ item: result.assignment });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (err instanceof OrgChartError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("Admin org-chart POST error:", err);
    return NextResponse.json({ error: "Organizational chart action failed." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as {
      action: "update_chart" | "update_position";
      chartId?: number;
      title?: string;
      status?: "draft" | "provisional" | "published";
      positionId?: number;
      parentPositionId?: number | null;
      displayOrder?: number;
      isActive?: boolean;
    };

    const db = await getDb();

    if (body.action === "update_chart") {
      if (!body.chartId) {
        return NextResponse.json({ error: "chartId is required." }, { status: 400 });
      }
      const updates: Partial<typeof schema.organizationCharts.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (typeof body.title === "string" && body.title.trim()) {
        updates.title = body.title.trim();
      }
      if (
        body.status === "draft" ||
        body.status === "provisional" ||
        body.status === "published"
      ) {
        updates.status = body.status;
      }

      const [updated] = await db
        .update(schema.organizationCharts)
        .set(updates)
        .where(eq(schema.organizationCharts.id, body.chartId))
        .returning();

      if (!updated) {
        return NextResponse.json({ error: "Chart not found." }, { status: 404 });
      }

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action:
          body.status === "published"
            ? "org_chart.published"
            : body.status
              ? "org_chart.status_updated"
              : "org_chart.updated",
        entityType: "organization_chart",
        entityId: updated.id,
        details: { status: updated.status, title: updated.title },
      });

      revalidatePath("/organization");
      return NextResponse.json({ item: updated });
    }

    if (body.action === "update_position") {
      if (!body.positionId) {
        return NextResponse.json({ error: "positionId is required." }, { status: 400 });
      }

      const [target] = await db
        .select()
        .from(schema.organizationPositions)
        .where(eq(schema.organizationPositions.id, body.positionId))
        .limit(1);

      if (!target) {
        return NextResponse.json({ error: "Position not found." }, { status: 404 });
      }

      const updates: Partial<typeof schema.organizationPositions.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (typeof body.title === "string" && body.title.trim()) {
        updates.title = body.title.trim();
      }
      if (typeof body.displayOrder === "number") {
        updates.displayOrder = body.displayOrder;
      }
      if (typeof body.isActive === "boolean") {
        updates.isActive = body.isActive;
      }

      if (body.parentPositionId !== undefined) {
        const chartPositions = await db
          .select({
            id: schema.organizationPositions.id,
            parentPositionId: schema.organizationPositions.parentPositionId,
          })
          .from(schema.organizationPositions)
          .where(eq(schema.organizationPositions.chartId, target.chartId));

        if (
          body.parentPositionId !== null &&
          !chartPositions.some((p) => p.id === body.parentPositionId)
        ) {
          return NextResponse.json(
            { error: "Parent position must belong to the same chart." },
            { status: 400 }
          );
        }

        if (wouldCreateCycle(chartPositions, target.id, body.parentPositionId)) {
          return NextResponse.json(
            { error: "Cannot set parent position: circular reporting hierarchy detected." },
            { status: 400 }
          );
        }
        updates.parentPositionId = body.parentPositionId;
      }

      const [updated] = await db
        .update(schema.organizationPositions)
        .set(updates)
        .where(eq(schema.organizationPositions.id, target.id))
        .returning();

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "org_chart.position_updated",
        entityType: "organization_position",
        entityId: target.id,
        details: updates,
      });

      revalidatePath("/organization");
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
    console.error("Admin org-chart PATCH error:", err);
    return NextResponse.json({ error: "Failed to update organizational chart." }, { status: 500 });
  }
}
