import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { externalResourceSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    await requireAdminSession();
    const db = await getDb();
    const [links, settings] = await Promise.all([
      db
        .select()
        .from(schema.externalLinks)
        .orderBy(asc(schema.externalLinks.sortOrder), asc(schema.externalLinks.title)),
      db.select().from(schema.websiteSettings),
    ]);
    return NextResponse.json({ links, settings });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as Record<string, unknown>;
    const db = await getDb();

    if (body.type === "link") {
      const parsed = externalResourceSchema.safeParse({
        title: body.title,
        url: body.url,
        description: body.description ?? "",
        category: body.category || "Other Resources",
        sortOrder: Number(body.sortOrder ?? 0),
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      });

      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid resource payload." },
          { status: 400 }
        );
      }

      const inserted = await db
        .insert(schema.externalLinks)
        .values({
          title: parsed.data.title,
          url: parsed.data.url,
          description: parsed.data.description || null,
          category: parsed.data.category || "Other Resources",
          sortOrder: parsed.data.sortOrder,
          isActive: parsed.data.isActive,
        })
        .returning();

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.adminId,
        action: "resource.created",
        entityType: "external_link",
        entityId: inserted[0].id,
      });

      revalidatePath("/");
      revalidatePath("/resources");
      return NextResponse.json({ item: inserted[0] }, { status: 201 });
    }

    if (body.type === "settings_batch") {
      const session = await requireAdminSession(["super_admin"]);
      const incoming = body.settings as Record<string, unknown> | undefined;
      if (!incoming || typeof incoming !== "object") {
        return NextResponse.json({ error: "Settings payload is required." }, { status: 400 });
      }

      const ALLOWED_KEYS = [
        "org_name",
        "org_tagline",
        "hero_headline",
        "hero_subheadline",
        "contact_email",
        "contact_phone",
        "office_address",
        "leadership_name",
        "leadership_role",
        "leadership_message",
      ] as const;

      const cleaned: Record<string, string> = {};
      for (const key of ALLOWED_KEYS) {
        if (key in incoming) {
          cleaned[key] = String(incoming[key] ?? "").trim();
        }
      }

      if ("org_name" in cleaned && !cleaned.org_name) {
        return NextResponse.json(
          { error: "Organization Name cannot be empty." },
          { status: 400 },
        );
      }

      if (
        "contact_email" in cleaned &&
        cleaned.contact_email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned.contact_email)
      ) {
        return NextResponse.json(
          { error: "Please provide a valid Contact Email address." },
          { status: 400 },
        );
      }

      const entries = Object.entries(cleaned);
      if (entries.length === 0) {
        return NextResponse.json({ error: "No valid settings provided." }, { status: 400 });
      }

      const now = new Date();
      await db.transaction(async (tx) => {
        for (const [key, value] of entries) {
          await tx
            .insert(schema.websiteSettings)
            .values({ key, value, updatedAt: now })
            .onConflictDoUpdate({
              target: schema.websiteSettings.key,
              set: { value, updatedAt: now },
            });
        }
      });

      await recordAuditLog({
        actorType: "admin",
        actorId: session.adminId,
        action: "settings.updated",
        entityType: "website_settings",
        entityId: entries.map(([k]) => k).join(","),
        details: cleaned,
      });

      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/about");
      revalidatePath("/contact");
      revalidatePath("/about");
      revalidatePath("/resources");
      return NextResponse.json({ ok: true, settings: cleaned });
    }

    if (body.type === "setting") {
      const session = await requireAdminSession(["super_admin"]);
      const key = typeof body.key === "string" ? body.key : "";
      const value = typeof body.value === "string" ? body.value : undefined;
      if (!key || value === undefined) {
        return NextResponse.json({ error: "Key and value are required." }, { status: 400 });
      }
      await db
        .insert(schema.websiteSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.websiteSettings.key,
          set: { value, updatedAt: new Date() },
        });
      await recordAuditLog({
        actorType: "admin",
        actorId: session.adminId,
        action: "settings.updated",
        entityType: "website_settings",
        entityId: key,
        details: { [key]: value },
      });
      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/about");
      revalidatePath("/contact");
      revalidatePath("/about");
      revalidatePath("/resources");
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported operation." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
    }
    return NextResponse.json({ error: "Failed to save." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as Record<string, unknown>;
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "Resource ID required." }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.query.externalLinks.findFirst({
      where: (l) => eq(l.id, id),
    });
    if (!existing) {
      return NextResponse.json({ error: "Resource not found." }, { status: 404 });
    }

    const parsed = externalResourceSchema.safeParse({
      title: body.title ?? existing.title,
      url: body.url ?? existing.url,
      description: body.description !== undefined ? body.description : existing.description ?? "",
      category: body.category ?? existing.category,
      sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sortOrder,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid resource update." },
        { status: 400 }
      );
    }

    const updated = await db
      .update(schema.externalLinks)
      .set({
        title: parsed.data.title,
        url: parsed.data.url,
        description: parsed.data.description || null,
        category: parsed.data.category || "Other Resources",
        sortOrder: parsed.data.sortOrder,
        isActive: parsed.data.isActive,
      })
      .where(eq(schema.externalLinks.id, id))
      .returning();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "resource.updated",
      entityType: "external_link",
      entityId: id,
    });

    revalidatePath("/");
    revalidatePath("/resources");
    return NextResponse.json({ item: updated[0] });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
    }
    return NextResponse.json({ error: "Failed to update resource." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "Link ID required" }, { status: 400 });

    const db = await getDb();
    await db.delete(schema.externalLinks).where(eq(schema.externalLinks.id, id));

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "resource.deleted",
      entityType: "external_link",
      entityId: id,
    });

    revalidatePath("/");
    revalidatePath("/resources");
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete link" }, { status: 500 });
  }
}
