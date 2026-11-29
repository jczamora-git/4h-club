import { NextResponse } from "next/server";
import { and, asc, eq, inArray, isNull, notLike } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { mediaUrlForKey } from "@/lib/media-storage";
import { calculateAgeFromBirthDate } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") === "chapter" ? "chapter" : "federation";
    const chapterIdParam = searchParams.get("chapterId");
    const chapterId = chapterIdParam ? Number(chapterIdParam) : null;

    const chapters = await db
      .select({
        id: schema.chapters.id,
        name: schema.chapters.name,
        slug: schema.chapters.slug,
        barangay: schema.chapters.barangay,
        municipality: schema.chapters.municipality,
      })
      .from(schema.chapters)
      .where(and(eq(schema.chapters.status, "active"), notLike(schema.chapters.slug, "demo-%")))
      .orderBy(asc(schema.chapters.name));

    const chart =
      scope === "federation"
        ? (
            await db
              .select()
              .from(schema.organizationCharts)
              .where(
                and(
                  eq(schema.organizationCharts.scopeType, "federation"),
                  isNull(schema.organizationCharts.chapterId),
                  eq(schema.organizationCharts.status, "published")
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
                    eq(schema.organizationCharts.chapterId, chapterId),
                    eq(schema.organizationCharts.status, "published")
                  )
                )
                .limit(1)
            )[0] ?? null
          : null;

    if (!chart) {
      return NextResponse.json({
        published: false,
        chart: null,
        positions: [],
        chapters,
      });
    }

    const positions = await db
      .select({
        id: schema.organizationPositions.id,
        chartId: schema.organizationPositions.chartId,
        title: schema.organizationPositions.title,
        parentPositionId: schema.organizationPositions.parentPositionId,
        displayOrder: schema.organizationPositions.displayOrder,
      })
      .from(schema.organizationPositions)
      .where(
        and(
          eq(schema.organizationPositions.chartId, chart.id),
          eq(schema.organizationPositions.isActive, true)
        )
      )
      .orderBy(
        asc(schema.organizationPositions.displayOrder),
        asc(schema.organizationPositions.id)
      );

    const posIds = positions.map((p) => p.id);
    const activeByPos = new Map<
      number,
      {
        officerName: string;
        officerPhotoUrl: string | null;
        termLabel: string | null;
        startDate: string;
      }
    >();

    if (posIds.length > 0) {
      const assignments = await db
        .select({
          positionId: schema.organizationOfficerAssignments.positionId,
          startDate: schema.organizationOfficerAssignments.startDate,
          termLabel: schema.organizationOfficerAssignments.termLabel,
          publicConsent: schema.organizationOfficerAssignments.publicConsent,
          fullName: schema.members.fullName,
          birthDate: schema.members.birthDate,
          approvalStatus: schema.members.approvalStatus,
          isRevoked: schema.members.isRevoked,
          isArchived: schema.members.isArchived,
          profileImageKey: schema.members.profileImageKey,
          photoPublicConsent: schema.members.photoPublicConsent,
        })
        .from(schema.organizationOfficerAssignments)
        .innerJoin(
          schema.members,
          eq(schema.organizationOfficerAssignments.memberId, schema.members.id)
        )
        .where(
          and(
            inArray(schema.organizationOfficerAssignments.positionId, posIds),
            eq(schema.organizationOfficerAssignments.status, "active")
          )
        );

      for (const a of assignments) {
        if (a.approvalStatus !== "approved" || a.isRevoked || a.isArchived) {
          continue;
        }
        const age = calculateAgeFromBirthDate(a.birthDate);
        const isMinor = age !== null && age < 18;
        // Privacy & minor protection: only show full name if publicConsent is true AND not a minor
        const officerName =
          a.publicConsent && !isMinor
            ? a.fullName
            : isMinor
              ? "Youth Officer (Protected)"
              : "Assigned Officer";

        activeByPos.set(a.positionId, {
          officerName,
          officerPhotoUrl:
            a.publicConsent && a.photoPublicConsent && !isMinor
              ? mediaUrlForKey(a.profileImageKey)
              : null,
          termLabel: a.termLabel,
          startDate: a.startDate,
        });
      }
    }

    const publicPositions = positions.map((p) => {
      const active = activeByPos.get(p.id) ?? null;
      return {
        ...p,
        officerName: active?.officerName ?? null,
        officerPhotoUrl: active?.officerPhotoUrl ?? null,
        termLabel: active?.termLabel ?? null,
        startDate: active?.startDate ?? null,
      };
    });

    return NextResponse.json({
      published: true,
      chart: {
        id: chart.id,
        title: chart.title,
        scopeType: chart.scopeType,
        chapterId: chart.chapterId,
        updatedAt: chart.updatedAt,
      },
      positions: publicPositions,
      chapters,
    });
  } catch (err) {
    console.error("Public org-chart GET error:", err);
    return NextResponse.json({ error: "Failed to load organizational chart." }, { status: 500 });
  }
}
