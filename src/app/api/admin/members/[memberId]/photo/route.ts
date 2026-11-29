import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  deleteMediaFileIfUnreferenced,
  mediaUrlForKey,
  saveUploadedImage,
} from "@/lib/media-storage";

export async function POST(
  request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { memberId: rawId } = await context.params;
    const memberId = Number(rawId);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    const db = await getDb();
    const [member] = await db
      .select({
        id: schema.members.id,
        profileImageKey: schema.members.profileImageKey,
      })
      .from(schema.members)
      .where(eq(schema.members.id, memberId))
      .limit(1);

    if (!member) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    let saved: { key: string; mime: string; size: number };
    try {
      saved = await saveUploadedImage(file, "m");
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

    const oldKey = member.profileImageKey;
    await db
      .update(schema.members)
      .set({
        profileImageKey: saved.key,
        photoUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.members.id, memberId));

    if (oldKey && oldKey !== saved.key) {
      await deleteMediaFileIfUnreferenced(oldKey);
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "member.photo_uploaded",
      entityType: "member",
      entityId: memberId,
      details: { mime: saved.mime, size: saved.size },
    });

    revalidatePath("/organization");
    revalidatePath("/api/org-chart");

    return NextResponse.json({
      profileImageKey: saved.key,
      profilePhotoUrl: mediaUrlForKey(saved.key),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Member photo upload error:", err);
    return NextResponse.json({ error: "Failed to upload member photo." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin", "editor", "chapter_lead"]);
    const { memberId: rawId } = await context.params;
    const memberId = Number(rawId);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
    }

    const db = await getDb();
    const [member] = await db
      .select({
        id: schema.members.id,
        profileImageKey: schema.members.profileImageKey,
      })
      .from(schema.members)
      .where(eq(schema.members.id, memberId))
      .limit(1);

    if (!member) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    const oldKey = member.profileImageKey;
    await db
      .update(schema.members)
      .set({
        profileImageKey: null,
        photoPublicConsent: false,
        photoUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.members.id, memberId));

    if (oldKey) {
      await deleteMediaFileIfUnreferenced(oldKey);
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "member.photo_removed",
      entityType: "member",
      entityId: memberId,
    });

    revalidatePath("/organization");
    revalidatePath("/api/org-chart");

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Member photo delete error:", err);
    return NextResponse.json({ error: "Failed to remove member photo." }, { status: 500 });
  }
}
