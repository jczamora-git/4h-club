import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import {
  deletePrivateStorageObject,
  downloadPrivateStorageObject,
  uploadPrivateAdminAvatar,
} from "@/lib/supabase-storage";

export async function GET() {
  try {
    const admin = await requireAdminSession();
    const db = await getDb();
    const [user] = await db
      .select({ avatarImageKey: schema.adminUsers.avatarImageKey })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user?.avatarImageKey) {
      return NextResponse.json({ error: "No profile photo found." }, { status: 404 });
    }

    const file = await downloadPrivateStorageObject(user.avatarImageKey);
    if (!file) {
      return NextResponse.json({ error: "Profile photo unavailable." }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "STORAGE_NOT_CONFIGURED") {
      return NextResponse.json(
        { error: "Supabase Storage is not configured on this server." },
        { status: 503 }
      );
    }
    console.error("Admin avatar GET error:", err);
    return NextResponse.json({ error: "Failed to load profile photo." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession();
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    const db = await getDb();
    const [user] = await db
      .select({
        id: schema.adminUsers.id,
        avatarImageKey: schema.adminUsers.avatarImageKey,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    let saved: { key: string; mime: string; size: number };
    try {
      saved = await uploadPrivateAdminAvatar(user.id, file);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "STORAGE_NOT_CONFIGURED") {
        return NextResponse.json(
          { error: "Supabase Storage service key is not configured on the server." },
          { status: 503 }
        );
      }
      if (msg === "FILE_TOO_LARGE") {
        return NextResponse.json({ error: "Image exceeds 5 MB limit." }, { status: 400 });
      }
      if (msg === "UNSUPPORTED_TYPE") {
        return NextResponse.json(
          { error: "Only valid JPEG, PNG, and WebP images are allowed." },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: "Failed to upload image." }, { status: 400 });
    }

    const now = new Date();
    const oldKey = user.avatarImageKey;
    await db
      .update(schema.adminUsers)
      .set({
        avatarImageKey: saved.key,
        avatarUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.adminUsers.id, user.id));

    if (oldKey && oldKey !== saved.key) {
      await deletePrivateStorageObject(oldKey);
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: user.id,
      action: "admin.avatar_updated",
      entityType: "admin_user",
      entityId: user.id,
      details: { mime: saved.mime, size: saved.size },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      hasAvatar: true,
      avatarUrl: `/api/admin/profile/avatar?v=${now.getTime()}`,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Admin avatar POST error:", err);
    return NextResponse.json({ error: "Failed to upload profile photo." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdminSession();
    const db = await getDb();
    const [user] = await db
      .select({
        id: schema.adminUsers.id,
        avatarImageKey: schema.adminUsers.avatarImageKey,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const oldKey = user.avatarImageKey;
    await db
      .update(schema.adminUsers)
      .set({
        avatarImageKey: null,
        avatarUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.adminUsers.id, user.id));

    if (oldKey) {
      await deletePrivateStorageObject(oldKey);
    }

    await recordAuditLog({
      actorType: "admin",
      actorId: user.id,
      action: "admin.avatar_removed",
      entityType: "admin_user",
      entityId: user.id,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ hasAvatar: false, avatarUrl: null });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Admin avatar DELETE error:", err);
    return NextResponse.json({ error: "Failed to remove profile photo." }, { status: 500 });
  }
}
