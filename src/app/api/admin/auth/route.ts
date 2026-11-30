import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  clearAdminSessionCookie,
  requireAdminSession,
  setAdminSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { adminLoginSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    const session = await requireAdminSession();
    return NextResponse.json({ admin: session });
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  let stage:
    | "rate_limit"
    | "parse_body"
    | "db_connect"
    | "db_query"
    | "verify_password"
    | "session_cookie"
    | "audit_log" = "rate_limit";

  try {
    const ip = getClientIp(request);
    const rate = await checkRateLimit(`admin_login:${ip}`, 10, 1000 * 60 * 15);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait 15 minutes." },
        { status: 429 }
      );
    }

    stage = "parse_body";
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid credentials format." }, { status: 400 });
    }

    stage = "db_connect";
    const db = await getDb();

    stage = "db_query";
    const user = await db.query.adminUsers.findFirst({
      where: (u) => eq(u.email, parsed.data.email.toLowerCase()),
    });

    stage = "verify_password";
    if (
      !user ||
      !user.isActive ||
      !isAdminRole(user.role) ||
      !verifyPassword(parsed.data.password, user.passwordHash)
    ) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    stage = "session_cookie";
    await setAdminSessionCookie({
      adminId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    stage = "audit_log";
    await recordAuditLog({
      actorType: "admin",
      actorId: user.id,
      action: "admin.login",
      entityType: "admin_user",
      entityId: user.id,
      ipAddress: ip,
    });

    return NextResponse.json({
      admin: {
        adminId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isSessionConfig = message.includes("SESSION_SECRET");
    console.error(
      `[AUTH:${isSessionConfig ? "CONFIG" : stage.toUpperCase()}] Admin login failed: ${message.replace(
        /postgres(?:ql)?:\/\/[^\s'"]+/gi,
        "[REDACTED_DB_URI]"
      )}`
    );
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}

export async function DELETE() {
  await clearAdminSessionCookie();
  return NextResponse.json({ ok: true });
}
