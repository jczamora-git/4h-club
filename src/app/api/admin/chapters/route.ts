import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { chapterSchema, slugify } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    await requireAdminSession();
    const db = await getDb();
    const items = await db
      .select()
      .from(schema.chapters)
      .orderBy(asc(schema.chapters.province), asc(schema.chapters.name));
    return NextResponse.json({ items });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load chapters" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = await request.json();
    const parsed = chapterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid chapter payload" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const slug = `${slugify(parsed.data.name)}-${Date.now().toString(36)}`;
    const inserted = await db
      .insert(schema.chapters)
      .values({
        slug,
        name: parsed.data.name,
        province: parsed.data.province,
        municipality: parsed.data.municipality,
        barangay: parsed.data.barangay || null,
        description: parsed.data.description,
        coordinatorName: parsed.data.coordinatorName || null,
        contactEmail: parsed.data.contactEmail || null,
        contactPhone: parsed.data.contactPhone || null,
        latitude: parsed.data.latitude ?? null,
        longitude: parsed.data.longitude ?? null,
        status: parsed.data.status,
      })
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "chapter.created",
      entityType: "chapter",
      entityId: inserted[0].id,
    });

    return NextResponse.json({ item: inserted[0] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create chapter" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as {
      id: number;
      status?: "active" | "inactive";
      name?: string;
      province?: string;
      municipality?: string;
      barangay?: string | null;
      description?: string;
      coordinatorName?: string | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
    };
    if (!body.id) return NextResponse.json({ error: "Chapter ID required" }, { status: 400 });

    const db = await getDb();
    const updates: Partial<typeof schema.chapters.$inferInsert> = { updatedAt: new Date() };
    if (body.status) updates.status = body.status;
    if (typeof body.name === "string") updates.name = body.name.trim();
    if (typeof body.province === "string") updates.province = body.province.trim();
    if (typeof body.municipality === "string") updates.municipality = body.municipality.trim();
    if (body.barangay !== undefined) updates.barangay = body.barangay?.trim() || null;
    if (typeof body.description === "string") updates.description = body.description.trim();
    if (body.coordinatorName !== undefined)
      updates.coordinatorName = body.coordinatorName?.trim() || null;
    if (body.contactEmail !== undefined)
      updates.contactEmail = body.contactEmail?.trim() || null;
    if (body.contactPhone !== undefined)
      updates.contactPhone = body.contactPhone?.trim() || null;

    const updated = await db
      .update(schema.chapters)
      .set(updates)
      .where(eq(schema.chapters.id, body.id))
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "chapter.updated",
      entityType: "chapter",
      entityId: body.id,
    });

    revalidatePath("/");
    revalidatePath("/chapters");
    return NextResponse.json({ item: updated[0] });
  } catch {
    return NextResponse.json({ error: "Failed to update chapter" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "Chapter ID required" }, { status: 400 });

    const db = await getDb();
    const [memberRefs, historyRefs, farmRefs] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.members)
        .where(eq(schema.members.chapterId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.chapterMembershipHistory)
        .where(eq(schema.chapterMembershipHistory.chapterId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.farms)
        .where(eq(schema.farms.chapterId, id)),
    ]);

    const totalDeps =
      (memberRefs[0]?.count ?? 0) +
      (historyRefs[0]?.count ?? 0) +
      (farmRefs[0]?.count ?? 0);

    if (totalDeps > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete a chapter that has linked members, membership history, or farms. Deactivate the chapter instead.",
        },
        { status: 409 }
      );
    }

    await db.delete(schema.chapters).where(eq(schema.chapters.id, id));
    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "chapter.deleted",
      entityType: "chapter",
      entityId: id,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete chapter" }, { status: 500 });
  }
}
