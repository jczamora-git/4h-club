import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { farmSchema, slugify } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { mediaUrlForKey } from "@/lib/media-storage";

async function syncPrimaryMemberLink(
  db: Awaited<ReturnType<typeof getDb>>,
  farmId: number,
  memberId: number | null | undefined,
  relationshipType: string | null | undefined
) {
  if (!memberId) {
    await db
      .update(schema.farmMemberLinks)
      .set({ isPrimary: false })
      .where(eq(schema.farmMemberLinks.farmId, farmId));
    return;
  }

  const rel = relationshipType || "steward";
  await db
    .update(schema.farmMemberLinks)
    .set({ isPrimary: false })
    .where(eq(schema.farmMemberLinks.farmId, farmId));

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
      .set({ relationshipType: rel, isPrimary: true })
      .where(eq(schema.farmMemberLinks.id, existing[0].id));
  } else {
    await db.insert(schema.farmMemberLinks).values({
      farmId,
      memberId,
      relationshipType: rel,
      isPrimary: true,
    });
  }
}

export async function GET(request: Request) {
  try {
    await requireAdminSession();
    const db = await getDb();
    const { searchParams } = new URL(request.url);

    // Search eligible members for Linked 4-H Member selector (no unrelated private info)
    const searchMembers = searchParams.get("searchMembers");
    if (searchMembers !== null) {
      const q = searchMembers.trim();
      const conditions = [
        eq(schema.members.approvalStatus, "approved"),
        eq(schema.members.isRevoked, false),
        eq(schema.members.isArchived, false),
      ];
      if (q) {
        conditions.push(
          or(
            ilike(schema.members.fullName, `%${q}%`),
            ilike(schema.members.membershipNumber, `%${q}%`)
          )!
        );
      }

      const candidates = await db
        .select({
          id: schema.members.id,
          fullName: schema.members.fullName,
          membershipNumber: schema.members.membershipNumber,
          chapterId: schema.members.chapterId,
          chapterName: schema.chapters.name,
        })
        .from(schema.members)
        .leftJoin(schema.chapters, eq(schema.members.chapterId, schema.chapters.id))
        .where(and(...conditions))
        .orderBy(asc(schema.members.fullName))
        .limit(40);

      return NextResponse.json({ items: candidates });
    }

    const [farmRows, imageRows, linkRows] = await Promise.all([
      db
        .select()
        .from(schema.farms)
        .orderBy(asc(schema.farms.province), asc(schema.farms.name)),
      db
        .select()
        .from(schema.farmImages)
        .orderBy(
          desc(schema.farmImages.isCover),
          asc(schema.farmImages.displayOrder),
          asc(schema.farmImages.id)
        ),
      db
        .select({
          farmId: schema.farmMemberLinks.farmId,
          memberId: schema.farmMemberLinks.memberId,
          relationshipType: schema.farmMemberLinks.relationshipType,
          isPrimary: schema.farmMemberLinks.isPrimary,
          fullName: schema.members.fullName,
          membershipNumber: schema.members.membershipNumber,
        })
        .from(schema.farmMemberLinks)
        .innerJoin(schema.members, eq(schema.farmMemberLinks.memberId, schema.members.id)),
    ]);

    const imagesByFarm = new Map<number, Array<Record<string, unknown>>>();
    for (const img of imageRows) {
      const list = imagesByFarm.get(img.farmId) ?? [];
      list.push({
        ...img,
        url: mediaUrlForKey(img.imageKey),
      });
      imagesByFarm.set(img.farmId, list);
    }

    const linksByFarm = new Map<number, Array<Record<string, unknown>>>();
    for (const l of linkRows) {
      const list = linksByFarm.get(l.farmId) ?? [];
      list.push(l);
      linksByFarm.set(l.farmId, list);
    }

    const items = farmRows.map((f) => ({
      ...f,
      images: imagesByFarm.get(f.id) ?? [],
      linkedMembers: linksByFarm.get(f.id) ?? [],
    }));

    return NextResponse.json({ items });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load farms" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = await request.json();
    const parsed = farmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid farm payload" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const slug = `${slugify(parsed.data.name)}-${Date.now().toString(36)}`;
    const primaryMemberId = parsed.data.primaryMemberId ?? null;
    const primaryRelationshipType = primaryMemberId
      ? parsed.data.primaryRelationshipType || "steward"
      : null;

    const inserted = await db
      .insert(schema.farms)
      .values({
        slug,
        name: parsed.data.name,
        chapterId: parsed.data.chapterId ?? null,
        primaryMemberId,
        primaryRelationshipType,
        ownerDisplayName: parsed.data.ownerDisplayName,
        description: parsed.data.description,
        province: parsed.data.province,
        municipality: parsed.data.municipality,
        publicLocationLabel: parsed.data.publicLocationLabel,
        approximateLat: parsed.data.approximateLat ?? null,
        approximateLng: parsed.data.approximateLng ?? null,
        productCategories: parsed.data.productCategories,
        offerings: parsed.data.offerings,
        imageUrl: parsed.data.imageUrl || null,
        publicContact: parsed.data.publicContact || null,
        locationConsent: parsed.data.locationConsent,
        isPublished: parsed.data.isPublished,
      })
      .returning();

    if (primaryMemberId) {
      await syncPrimaryMemberLink(
        db,
        inserted[0].id,
        primaryMemberId,
        primaryRelationshipType
      );
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "farm.created",
      entityType: "farm",
      entityId: inserted[0].id,
    });

    revalidatePath("/");
    revalidatePath("/farms");
    return NextResponse.json({ item: inserted[0] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create farm" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const body = (await request.json()) as {
      id: number;
      isPublished?: boolean;
      locationConsent?: boolean;
      name?: string;
      chapterId?: number | null;
      primaryMemberId?: number | null;
      primaryRelationshipType?: string | null;
      ownerDisplayName?: string;
      description?: string;
      province?: string;
      municipality?: string;
      publicLocationLabel?: string;
      approximateLat?: number | null;
      approximateLng?: number | null;
      productCategories?: string[];
      publicContact?: string | null;
    };
    if (!body.id) return NextResponse.json({ error: "Farm ID required" }, { status: 400 });

    const db = await getDb();
    const updates: Partial<typeof schema.farms.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.isPublished === "boolean") updates.isPublished = body.isPublished;
    if (typeof body.locationConsent === "boolean")
      updates.locationConsent = body.locationConsent;
    if (typeof body.name === "string") updates.name = body.name.trim();
    if (body.chapterId !== undefined) updates.chapterId = body.chapterId;
    if (body.primaryMemberId !== undefined) {
      updates.primaryMemberId = body.primaryMemberId;
      updates.primaryRelationshipType = body.primaryMemberId
        ? body.primaryRelationshipType || "steward"
        : null;
    } else if (body.primaryRelationshipType !== undefined) {
      updates.primaryRelationshipType = body.primaryRelationshipType;
    }
    if (typeof body.ownerDisplayName === "string")
      updates.ownerDisplayName = body.ownerDisplayName.trim();
    if (typeof body.description === "string") updates.description = body.description.trim();
    if (typeof body.province === "string") updates.province = body.province.trim();
    if (typeof body.municipality === "string") updates.municipality = body.municipality.trim();
    if (typeof body.publicLocationLabel === "string")
      updates.publicLocationLabel = body.publicLocationLabel.trim();
    if (body.approximateLat !== undefined) updates.approximateLat = body.approximateLat;
    if (body.approximateLng !== undefined) updates.approximateLng = body.approximateLng;
    if (Array.isArray(body.productCategories))
      updates.productCategories = body.productCategories;
    if (body.publicContact !== undefined)
      updates.publicContact = body.publicContact?.trim() || null;

    const updated = await db
      .update(schema.farms)
      .set(updates)
      .where(eq(schema.farms.id, body.id))
      .returning();

    if (body.primaryMemberId !== undefined) {
      await syncPrimaryMemberLink(
        db,
        body.id,
        body.primaryMemberId,
        body.primaryRelationshipType
      );
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "farm.updated",
      entityType: "farm",
      entityId: body.id,
    });

    revalidatePath("/");
    revalidatePath("/farms");
    return NextResponse.json({ item: updated[0] });
  } catch {
    return NextResponse.json({ error: "Failed to update farm" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "Farm ID required" }, { status: 400 });

    const db = await getDb();
    await db.delete(schema.farms).where(eq(schema.farms.id, id));
    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "farm.deleted",
      entityType: "farm",
      entityId: id,
    });

    revalidatePath("/");
    revalidatePath("/farms");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete farm" }, { status: 500 });
  }
}
