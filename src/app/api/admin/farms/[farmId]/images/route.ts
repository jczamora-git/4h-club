import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  deleteMediaFileIfUnreferenced,
  mediaUrlForKey,
  saveUploadedImage,
} from "@/lib/media-storage";

async function syncFarmCoverUrl(
  db: Awaited<ReturnType<typeof getDb>>,
  farmId: number
) {
  const images = await db
    .select()
    .from(schema.farmImages)
    .where(eq(schema.farmImages.farmId, farmId))
    .orderBy(
      desc(schema.farmImages.isCover),
      asc(schema.farmImages.displayOrder),
      asc(schema.farmImages.id)
    );

  const cover = images[0] ?? null;
  if (cover && !cover.isCover) {
    await db
      .update(schema.farmImages)
      .set({ isCover: true })
      .where(eq(schema.farmImages.id, cover.id));
  }

  await db
    .update(schema.farms)
    .set({
      imageUrl: cover ? mediaUrlForKey(cover.imageKey) : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.farms.id, farmId));

  return images.map((img) => ({
    ...img,
    isCover: cover ? img.id === cover.id : false,
    url: mediaUrlForKey(img.imageKey),
  }));
}

export async function POST(
  request: Request,
  context: { params: Promise<{ farmId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const { farmId: rawId } = await context.params;
    const farmId = Number(rawId);
    if (!Number.isInteger(farmId) || farmId <= 0) {
      return NextResponse.json({ error: "Invalid farm ID." }, { status: 400 });
    }

    const db = await getDb();
    const [farm] = await db
      .select({ id: schema.farms.id })
      .from(schema.farms)
      .where(eq(schema.farms.id, farmId))
      .limit(1);
    if (!farm) {
      return NextResponse.json({ error: "Farm not found." }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }
    const caption = String(formData.get("caption") || "").trim().slice(0, 200) || null;
    const isCoverRequested = formData.get("isCover") === "true";

    let saved: { key: string; mime: string; size: number };
    try {
      saved = await saveUploadedImage(file, "f");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "FILE_TOO_LARGE") {
        return NextResponse.json({ error: "Image exceeds 5 MB limit." }, { status: 400 });
      }
      if (msg === "UNSUPPORTED_TYPE") {
        return NextResponse.json(
          { error: "Only valid JPEG, PNG, and WebP images are allowed." },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: "Invalid image upload." }, { status: 400 });
    }

    const existingImages = await db
      .select({ id: schema.farmImages.id, displayOrder: schema.farmImages.displayOrder })
      .from(schema.farmImages)
      .where(eq(schema.farmImages.farmId, farmId))
      .orderBy(desc(schema.farmImages.displayOrder));

    const makeCover = isCoverRequested || existingImages.length === 0;
    if (makeCover) {
      await db
        .update(schema.farmImages)
        .set({ isCover: false })
        .where(eq(schema.farmImages.farmId, farmId));
    }

    const nextOrder = (existingImages[0]?.displayOrder ?? -1) + 1;
    await db.insert(schema.farmImages).values({
      farmId,
      imageKey: saved.key,
      caption,
      displayOrder: nextOrder,
      isCover: makeCover,
    });

    const images = await syncFarmCoverUrl(db, farmId);

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "farm.image_uploaded",
      entityType: "farm",
      entityId: farmId,
      details: { imageKey: saved.key, isCover: makeCover },
    });

    revalidatePath("/farms");
    return NextResponse.json({ images }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Farm image upload error:", err);
    return NextResponse.json({ error: "Failed to upload farm image." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ farmId: string }> }
) {
  try {
    await requireAdminSession(["super_admin", "editor"]);
    const { farmId: rawId } = await context.params;
    const farmId = Number(rawId);
    if (!Number.isInteger(farmId) || farmId <= 0) {
      return NextResponse.json({ error: "Invalid farm ID." }, { status: 400 });
    }

    const body = (await request.json()) as {
      imageId: number;
      setCover?: boolean;
      caption?: string | null;
      displayOrder?: number;
    };
    if (!body.imageId) {
      return NextResponse.json({ error: "Image ID required." }, { status: 400 });
    }

    const db = await getDb();
    if (body.setCover) {
      await db
        .update(schema.farmImages)
        .set({ isCover: false })
        .where(eq(schema.farmImages.farmId, farmId));
      await db
        .update(schema.farmImages)
        .set({ isCover: true })
        .where(
          and(
            eq(schema.farmImages.id, body.imageId),
            eq(schema.farmImages.farmId, farmId)
          )
        );
    }

    const updates: Partial<typeof schema.farmImages.$inferInsert> = {};
    if (body.caption !== undefined) {
      updates.caption = body.caption?.trim().slice(0, 200) || null;
    }
    if (typeof body.displayOrder === "number") {
      updates.displayOrder = body.displayOrder;
    }
    if (Object.keys(updates).length > 0) {
      await db
        .update(schema.farmImages)
        .set(updates)
        .where(
          and(
            eq(schema.farmImages.id, body.imageId),
            eq(schema.farmImages.farmId, farmId)
          )
        );
    }

    const images = await syncFarmCoverUrl(db, farmId);
    revalidatePath("/farms");
    return NextResponse.json({ images });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update farm image." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ farmId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor"]);
    const { farmId: rawId } = await context.params;
    const farmId = Number(rawId);
    const { searchParams } = new URL(request.url);
    const imageId = Number(searchParams.get("imageId"));
    if (!Number.isInteger(farmId) || farmId <= 0 || !Number.isInteger(imageId) || imageId <= 0) {
      return NextResponse.json({ error: "Valid farm ID and image ID required." }, { status: 400 });
    }

    const db = await getDb();
    const [img] = await db
      .select()
      .from(schema.farmImages)
      .where(
        and(
          eq(schema.farmImages.id, imageId),
          eq(schema.farmImages.farmId, farmId)
        )
      )
      .limit(1);

    if (!img) {
      return NextResponse.json({ error: "Image not found." }, { status: 404 });
    }

    await db.delete(schema.farmImages).where(eq(schema.farmImages.id, imageId));
    await deleteMediaFileIfUnreferenced(img.imageKey);

    const images = await syncFarmCoverUrl(db, farmId);

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "farm.image_deleted",
      entityType: "farm",
      entityId: farmId,
      details: { imageKey: img.imageKey },
    });

    revalidatePath("/farms");
    return NextResponse.json({ images });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete farm image." }, { status: 500 });
  }
}
