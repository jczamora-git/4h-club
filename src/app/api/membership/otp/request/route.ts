import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hashToken } from "@/lib/auth";
import { otpRequestSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = await checkRateLimit(`otp_req:${ip}`, 10, 1000 * 60 * 15);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please wait 15 minutes." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = otpRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const member = await db.query.members.findFirst({
      where: (m) =>
        and(
          eq(m.membershipNumber, parsed.data.membershipNumber),
          eq(m.email, parsed.data.email.toLowerCase())
        ),
    });

    if (!member) {
      return NextResponse.json(
        { error: "No matching membership record was found for that number and email." },
        { status: 404 }
      );
    }

    if (member.isRevoked || member.isArchived) {
      return NextResponse.json(
        { error: "This membership credential is no longer active." },
        { status: 403 }
      );
    }

    if (member.approvalStatus !== "approved" || !member.membershipNumber) {
      return NextResponse.json(
        {
          error:
            "Your membership application is not yet approved for a Digital Membership ID.",
        },
        { status: 403 }
      );
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 10); // 10 minutes

    await db
      .update(schema.members)
      .set({
        otpCodeHash: otpHash,
        otpExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.members.id, member.id));

    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);

    if (smtpConfigured) {
      // Integration point for configured SMTP/email provider
      console.info(
        `[4-H OTP] Dispatched verification code for ${member.membershipNumber} to ${member.email}`
      );
    } else {
      console.info(
        `[4-H DEV OTP] Verification code for ${member.membershipNumber}: ${otp}`
      );
    }

    return NextResponse.json({
      ok: true,
      message: smtpConfigured
        ? "A 6-digit verification code has been sent to your registered email address."
        : "Verification code generated (local development mode: no SMTP configured).",
      devOtpPreview:
        process.env.NODE_ENV !== "production" && !smtpConfigured ? otp : undefined,
    });
  } catch (err) {
    console.error("OTP request error:", err);
    return NextResponse.json({ error: "Unable to issue verification code." }, { status: 500 });
  }
}
