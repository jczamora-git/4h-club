import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import {
  clearAdminSessionCookie,
  hashPassword,
  requireAdminSession,
  verifyPassword,
} from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z
      .string()
      .min(10, "New password must be at least 10 characters.")
      .max(128, "New password must be at most 128 characters.")
      .regex(/[A-Z]/, "New password must contain at least one uppercase letter.")
      .regex(/[a-z]/, "New password must contain at least one lowercase letter.")
      .regex(/[0-9]/, "New password must contain at least one number."),
    confirmNewPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "New passwords do not match.",
    path: ["confirmNewPassword"],
  });

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession();
    const ip = getClientIp(request);

    const rate = await checkRateLimit(
      `admin_password_change:${admin.adminId}:${ip}`,
      5,
      1000 * 60 * 15
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many password change attempts. Please wait 15 minutes." },
        { status: 429 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Invalid password input.";
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const db = await getDb();
    const [user] = await db
      .select({
        id: schema.adminUsers.id,
        passwordHash: schema.adminUsers.passwordHash,
        tokenVersion: schema.adminUsers.tokenVersion,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, admin.adminId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 401 }
      );
    }

    if (verifyPassword(parsed.data.newPassword, user.passwordHash)) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }

    const newHash = hashPassword(parsed.data.newPassword);
    await db
      .update(schema.adminUsers)
      .set({
        passwordHash: newHash,
        tokenVersion: user.tokenVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.adminUsers.id, user.id));

    await recordAuditLog({
      actorType: "admin",
      actorId: user.id,
      action: "admin.password_changed",
      entityType: "admin_user",
      entityId: user.id,
      ipAddress: ip,
    });

    // Invalidate current session cookie and require fresh sign-in
    await clearAdminSessionCookie();

    return NextResponse.json({
      ok: true,
      reauthRequired: true,
      message: "Password updated. Please sign in again with your new password.",
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Admin password change error:", err);
    return NextResponse.json({ error: "Failed to change password." }, { status: 500 });
  }
}
