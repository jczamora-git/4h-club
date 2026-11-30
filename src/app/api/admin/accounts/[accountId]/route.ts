import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireAdminSession } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/roles";
import { recordAuditLog } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

const updateAdminAccountSchema = z
  .object({
    role: z.enum(ADMIN_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => d.role !== undefined || d.isActive !== undefined, {
    message: "Provide role or isActive to update.",
  });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ accountId: string }> }
) {
  try {
    const admin = await requireAdminSession(["super_admin"]);
    const { accountId: rawId } = await context.params;
    const accountId = Number(rawId);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: "Invalid account ID." }, { status: 400 });
    }

    if (accountId === admin.adminId) {
      return NextResponse.json(
        { error: "You cannot change your own role or deactivate your own account." },
        { status: 400 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const parsed = updateAdminAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update payload." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [target] = await db
      .select({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        tokenVersion: schema.adminUsers.tokenVersion,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, accountId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Administrator account not found." }, { status: 404 });
    }

    const nextRole = parsed.data.role ?? target.role;
    const nextIsActive = parsed.data.isActive ?? target.isActive;

    const losesActiveSuperAdmin =
      target.role === "super_admin" &&
      target.isActive &&
      (nextRole !== "super_admin" || !nextIsActive);

    if (losesActiveSuperAdmin) {
      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.adminUsers)
        .where(
          and(
            eq(schema.adminUsers.role, "super_admin"),
            eq(schema.adminUsers.isActive, true)
          )
        );
      if ((countRow?.count ?? 0) <= 1) {
        return NextResponse.json(
          { error: "Cannot demote or deactivate the last active Super Admin." },
          { status: 400 }
        );
      }
    }

    const [updated] = await db
      .update(schema.adminUsers)
      .set({
        role: nextRole,
        isActive: nextIsActive,
        tokenVersion: target.tokenVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.adminUsers.id, target.id))
      .returning({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        createdAt: schema.adminUsers.createdAt,
        updatedAt: schema.adminUsers.updatedAt,
      });

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.adminId,
      action: "admin.account_updated",
      entityType: "admin_user",
      entityId: updated.id,
      details: {
        previousRole: target.role,
        newRole: updated.role,
        previousActive: target.isActive,
        newActive: updated.isActive,
      },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ account: updated });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Admin account PATCH error:", err);
    return NextResponse.json({ error: "Failed to update admin account." }, { status: 500 });
  }
}
