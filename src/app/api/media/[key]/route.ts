import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAdminSession } from "@/lib/auth";
import {
  getMimeTypeForKey,
  isValidMediaKey,
  readMediaFile,
} from "@/lib/media-storage";
import { calculateAgeFromBirthDate } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string }> }
) {
  try {
    const { key } = await context.params;
    if (!isValidMediaKey(key)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const admin = await getAdminSession();
    const db = await getDb();

    if (!admin) {
      if (key.startsWith("m_")) {
        const [member] = await db
          .select({
            id: schema.members.id,
            birthDate: schema.members.birthDate,
            approvalStatus: schema.members.approvalStatus,
            isRevoked: schema.members.isRevoked,
            isArchived: schema.members.isArchived,
            photoPublicConsent: schema.members.photoPublicConsent,
          })
          .from(schema.members)
          .where(eq(schema.members.profileImageKey, key))
          .limit(1);

        if (
          !member ||
          member.approvalStatus !== "approved" ||
          member.isRevoked ||
          member.isArchived ||
          !member.photoPublicConsent
        ) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const age = calculateAgeFromBirthDate(member.birthDate);
        if (age !== null && age < 18) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        // Public member photo requires an active published org-chart assignment with public consent
        const publishedAssignment = await db
          .select({ id: schema.organizationOfficerAssignments.id })
          .from(schema.organizationOfficerAssignments)
          .innerJoin(
            schema.organizationPositions,
            eq(schema.organizationOfficerAssignments.positionId, schema.organizationPositions.id)
          )
          .innerJoin(
            schema.organizationCharts,
            eq(schema.organizationPositions.chartId, schema.organizationCharts.id)
          )
          .where(
            and(
              eq(schema.organizationOfficerAssignments.memberId, member.id),
              eq(schema.organizationOfficerAssignments.status, "active"),
              eq(schema.organizationOfficerAssignments.publicConsent, true),
              eq(schema.organizationPositions.isActive, true),
              eq(schema.organizationCharts.status, "published")
            )
          )
          .limit(1);

        if (publishedAssignment.length === 0) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      } else if (key.startsWith("f_")) {
        const publishedFarmImg = await db
          .select({ id: schema.farmImages.id })
          .from(schema.farmImages)
          .innerJoin(schema.farms, eq(schema.farmImages.farmId, schema.farms.id))
          .where(
            and(
              eq(schema.farmImages.imageKey, key),
              eq(schema.farms.isPublished, true)
            )
          )
          .limit(1);

        if (publishedFarmImg.length === 0) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    const buffer = readMediaFile(key);
    if (!buffer) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": getMimeTypeForKey(key),
        "Content-Length": String(buffer.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": key.startsWith("m_")
          ? "private, max-age=300"
          : "public, max-age=3600",
      },
    });
  } catch (err) {
    console.error("Media serve error:", err);
    return NextResponse.json({ error: "Failed to load media" }, { status: 500 });
  }
}
