import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { articleSchema, slugify } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    await requireAdminSession();
    const db = await getDb();
    const items = await db
      .select()
      .from(schema.articles)
      .orderBy(desc(schema.articles.createdAt));
    return NextResponse.json({ items });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load articles" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin", "staff"]);
    const body = await request.json();
    const parsed = articleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid article payload" },
        { status: 400 }
      );
    }

    if (admin.role === "staff" && parsed.data.isPublished) {
      return NextResponse.json(
        { error: "Staff cannot publish articles. Save as draft instead." },
        { status: 403 }
      );
    }

    const db = await getDb();
    const slug = `${slugify(parsed.data.title)}-${Date.now().toString(36)}`;
    const inserted = await db
      .insert(schema.articles)
      .values({
        slug,
        title: parsed.data.title,
        excerpt: parsed.data.excerpt,
        content: parsed.data.content,
        category: parsed.data.category,
        authorName: parsed.data.authorName,
        imageUrl: parsed.data.imageUrl || null,
        isFeatured: parsed.data.isFeatured,
        isPublished: parsed.data.isPublished,
        publishedAt: parsed.data.isPublished ? new Date() : null,
      })
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "article.created",
      entityType: "article",
      entityId: inserted[0].id,
    });

    return NextResponse.json({ item: inserted[0] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create article" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin", "staff"]);
    const body = (await request.json()) as {
      id: number;
      isPublished?: boolean;
      isFeatured?: boolean;
      title?: string;
      excerpt?: string;
      content?: string;
      category?: string;
      authorName?: string;
    };
    if (!body.id) return NextResponse.json({ error: "Article ID required" }, { status: 400 });

    const db = await getDb();
    if (admin.role === "staff" && body.isPublished === true) {
      return NextResponse.json(
        { error: "Staff cannot publish articles. Save as draft instead." },
        { status: 403 }
      );
    }
    const updates: Partial<typeof schema.articles.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.isPublished === "boolean") {
      updates.isPublished = body.isPublished;
      if (body.isPublished) updates.publishedAt = new Date();
    }
    if (typeof body.isFeatured === "boolean") updates.isFeatured = body.isFeatured;
    if (typeof body.title === "string") updates.title = body.title.trim();
    if (typeof body.excerpt === "string") updates.excerpt = body.excerpt.trim();
    if (typeof body.content === "string") updates.content = body.content.trim();
    if (typeof body.category === "string") updates.category = body.category;
    if (typeof body.authorName === "string") updates.authorName = body.authorName.trim();

    const updated = await db
      .update(schema.articles)
      .set(updates)
      .where(eq(schema.articles.id, body.id))
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "article.updated",
      entityType: "article",
      entityId: body.id,
    });

    revalidatePath("/");
    revalidatePath("/news");
    return NextResponse.json({ item: updated[0] });
  } catch {
    return NextResponse.json({ error: "Failed to update article" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "admin"]);
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "Article ID required" }, { status: 400 });

    const db = await getDb();
    await db.delete(schema.articles).where(eq(schema.articles.id, id));
    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "article.deleted",
      entityType: "article",
      entityId: id,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete article" }, { status: 500 });
  }
}
