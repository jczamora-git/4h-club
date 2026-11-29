import { NextResponse } from "next/server";
import { membershipRegistrationSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordAuditLog } from "@/lib/audit";
import { DailyMembershipLimitError } from "@/lib/membership-number";
import {
  ExactDuplicateError,
  registerMemberWithDuplicateCheck,
} from "@/lib/member-registration";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = await checkRateLimit(`register:${ip}`, 8, 1000 * 60 * 15);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please wait 15 minutes and try again." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = membershipRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please check your registration details." },
        { status: 400 }
      );
    }

    if (parsed.data.website) {
      return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
    }

    const { member, flagged } = await registerMemberWithDuplicateCheck({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      contactNumber: parsed.data.contactNumber,
      province: parsed.data.province,
      municipality: parsed.data.municipality,
      barangay: parsed.data.barangay,
      chapterId: parsed.data.chapterId ?? null,
      chapterAffiliationText: parsed.data.chapterAffiliationText,
      birthDate: parsed.data.birthDate,
      interestArea: parsed.data.interestArea,
      eligibilityConfirmed: parsed.data.eligibilityConfirmed,
      guardianName: parsed.data.guardianName ?? null,
      guardianContact: parsed.data.guardianContact ?? null,
      guardianConsent: parsed.data.guardianConsent ?? false,
    });

    const applicationRef = `APP-${String(member.id).padStart(6, "0")}`;

    await recordAuditLog({
      actorType: "member",
      actorId: applicationRef,
      action: flagged ? "membership.flagged_duplicate" : "membership.registered",
      entityType: "member",
      entityId: member.id,
      details: {
        province: member.province,
        municipality: member.municipality,
        flagged,
      },
      ipAddress: ip,
    });

    return NextResponse.json(
      {
        applicationRef,
        membershipNumber: null,
        fullName: member.fullName,
        registrationStatus: member.registrationStatus,
        verificationStatus: member.verificationStatus,
        approvalStatus: member.approvalStatus,
        flaggedForReview: flagged,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof ExactDuplicateError) {
      // Generic response: do not expose whether another person's record exists
      return NextResponse.json(
        {
          error:
            "We could not complete a new registration with these details. If you have already registered, please use Digital ID lookup to verify your membership.",
        },
        { status: 409 }
      );
    }
    if (err instanceof DailyMembershipLimitError) {
      return NextResponse.json(
        {
          error:
            "Daily membership registration capacity has been reached. Please try again tomorrow.",
        },
        { status: 429 }
      );
    }
    console.error("Membership registration error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred during registration." },
      { status: 500 }
    );
  }
}
