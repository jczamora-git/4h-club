import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { hashPassword, requireAdminSession } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/roles";
import { recordAuditLog } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

const createAdminSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120),
  email: z.string().trim().toLowerCase().email("Valid email is required."),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter.")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter.")
    .regex(/[0-9]/, "Password must contain at least one number."),
  role: z.enum(ADMIN_ROLES).default("staff"),
});

export async function GET() {
  try {
    await requireAdminSession(["super_admin"]);
    const db = await getDb();
    const accounts = await db
      .select({
        id: schema.adminUsers.id,
        email: schema.adminUsers.email,
        name: schema.adminUsers.name,
        role: schema.adminUsers.role,
        isActive: schema.adminUsers.isActive,
        createdAt: schema.adminUsers.createdAt,
        updatedAt: schema.adminUsers.updatedAt,
      })
      .from(schema.adminUsers)
      .orderBy(asc(schema.adminUsers.id));

    return NextResponse.json({ accounts });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Admin accounts GET error:", err);
    return NextResponse.json({ error: "Failed to load admin accounts." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdminSession(["super_admin"]);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const parsed = createAdminSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid account details." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [existing] = await db
      .select({ id: schema.adminUsers.id })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.email, parsed.data.email))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "An administrator account with this email already exists." },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(schema.adminUsers)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: hashPassword(parsed.data.password),
        role: parsed.data.role,
        isActive: true,
        tokenVersion: 1,
      })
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
      action: "admin.account_created",
      entityType: "admin_user",
      entityId: created.id,
      details: { role: created.role },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ account: created }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Admin accounts POST error:", err);
    return NextResponse.json({ error: "Failed to create admin account." }, { status: 500 });
  }
}
