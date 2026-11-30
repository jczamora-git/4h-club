import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { eventSchema, slugify } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    await requireAdminSession();
    const db = await getDb();
    const items = await db
      .select()
      .from(schema.events)
      .orderBy(desc(schema.events.eventDate));
    return NextResponse.json({ items });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin", "staff"]);
    const body = await request.json();
    const parsed = eventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid event payload" },
        { status: 400 }
      );
    }

    if (admin.role === "staff" && parsed.data.isPublished) {
      return NextResponse.json(
        { error: "Staff cannot publish events. Save as draft instead." },
        { status: 403 }
      );
    }

    const db = await getDb();
    const slug = `${slugify(parsed.data.title)}-${Date.now().toString(36)}`;
    const inserted = await db
      .insert(schema.events)
      .values({
        slug,
        title: parsed.data.title,
        summary: parsed.data.summary,
        description: parsed.data.description,
        eventDate: new Date(parsed.data.eventDate),
        endDate: parsed.data.endDate ? new Date(parsed.data.endDate) : null,
        location: parsed.data.location,
        province: parsed.data.province,
        category: parsed.data.category,
        imageUrl: parsed.data.imageUrl || null,
        isPublished: parsed.data.isPublished,
      })
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "event.created",
      entityType: "event",
      entityId: inserted[0].id,
    });

    return NextResponse.json({ item: inserted[0] }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ error: "Failed to create event" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin", "staff"]);
    const body = (await request.json()) as {
      id: number;
      isPublished?: boolean;
      title?: string;
      summary?: string;
      description?: string;
      location?: string;
      province?: string;
      category?: string;
      eventDate?: string;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Event ID required" }, { status: 400 });
    }

    const db = await getDb();
    if (admin.role === "staff" && body.isPublished === true) {
      return NextResponse.json(
        { error: "Staff cannot publish events. Save as draft instead." },
        { status: 403 }
      );
    }
    const updates: Partial<typeof schema.events.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.isPublished === "boolean") updates.isPublished = body.isPublished;
    if (typeof body.title === "string") updates.title = body.title.trim();
    if (typeof body.summary === "string") updates.summary = body.summary.trim();
    if (typeof body.description === "string") updates.description = body.description.trim();
    if (typeof body.location === "string") updates.location = body.location.trim();
    if (typeof body.province === "string") updates.province = body.province.trim();
    if (typeof body.category === "string") updates.category = body.category;
    if (typeof body.eventDate === "string") updates.eventDate = new Date(body.eventDate);

    const updated = await db
      .update(schema.events)
      .set(updates)
      .where(eq(schema.events.id, body.id))
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "event.updated",
      entityType: "event",
      entityId: body.id,
    });

    revalidatePath("/");
    revalidatePath("/events");
    return NextResponse.json({ item: updated[0] });
  } catch {
    return NextResponse.json({ error: "Failed to update event" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin"]);
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "Event ID required" }, { status: 400 });

    const db = await getDb();
    await db.delete(schema.events).where(eq(schema.events.id, id));
    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "event.deleted",
      entityType: "event",
      entityId: id,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete event" }, { status: 500 });
  }
}
