import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import {
  requireAdminSession,
  setAdminSessionCookie,
  verifyPassword,
  type AdminRole,
} from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Display name must be at least 2 characters.").max(120),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
  currentPassword: z.string().optional(),
});

function buildAvatarUrl(
  avatarImageKey: string | null,
  avatarUpdatedAt: Date | null
): string | null {
  if (!avatarImageKey) return null;
  const version = avatarUpdatedAt ? avatarUpdatedAt.getTime() : 1;
  return `/api/admin/profile/avatar?v=${version}`;
}

export async function GET() {
  try {
    const admin = await requireAdminSession();
    const db = await getDb();
    const [user] = await db
      .select({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        avatarImageKey: schema.adminUsers.avatarImageKey,
        avatarUpdatedAt: schema.adminUsers.avatarUpdatedAt,
        createdAt: schema.adminUsers.createdAt,
        updatedAt: schema.adminUsers.updatedAt,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    return NextResponse.json({
      profile: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
        hasAvatar: Boolean(user.avatarImageKey),
        avatarUrl: buildAvatarUrl(user.avatarImageKey, user.avatarUpdatedAt),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Admin profile GET error:", err);
    return NextResponse.json({ error: "Failed to load profile." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminSession();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Invalid profile details.";
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const db = await getDb();
    const [user] = await db
      .select({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        passwordHash: schema.adminUsers.passwordHash,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        avatarImageKey: schema.adminUsers.avatarImageKey,
        avatarUpdatedAt: schema.adminUsers.avatarUpdatedAt,
        tokenVersion: schema.adminUsers.tokenVersion,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const emailChanged = parsed.data.email !== user.email.toLowerCase();
    if (emailChanged) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: "Current password is required to change your email address." },
          { status: 400 }
        );
      }
      if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 401 }
        );
      }

      const [existingEmail] = await db
        .select({ id: schema.adminUsers.id })
        .from(schema.adminUsers)
        .where(
          and(
            eq(schema.adminUsers.email, parsed.data.email),
            ne(schema.adminUsers.id, user.id)
          )
        )
        .limit(1);

      if (existingEmail) {
        return NextResponse.json(
          { error: "That email address is already assigned to another administrator." },
          { status: 409 }
        );
      }
    }

    const now = new Date();
    const [updated] = await db
      .update(schema.adminUsers)
      .set({
        name: parsed.data.name,
        email: parsed.data.email,
        updatedAt: now,
      })
      .where(eq(schema.adminUsers.id, user.id))
      .returning({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        avatarImageKey: schema.adminUsers.avatarImageKey,
        avatarUpdatedAt: schema.adminUsers.avatarUpdatedAt,
        tokenVersion: schema.adminUsers.tokenVersion,
        createdAt: schema.adminUsers.createdAt,
        updatedAt: schema.adminUsers.updatedAt,
      });

    // Keep signed session cookie identity consistent with updated name/email
    await setAdminSessionCookie({
      adminId: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role as AdminRole,
      tokenVersion: updated.tokenVersion,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: updated.id,
      action: "admin.profile_updated",
      entityType: "admin_user",
      entityId: updated.id,
      details: { emailChanged },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      profile: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        isActive: updated.isActive,
        hasAvatar: Boolean(updated.avatarImageKey),
        avatarUrl: buildAvatarUrl(updated.avatarImageKey, updated.avatarUpdatedAt),
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Admin profile PATCH error:", err);
    return NextResponse.json({ error: "Failed to update profile." }, { status: 500 });
  }
}
