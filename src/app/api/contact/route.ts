import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { contactSubmissionSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = await checkRateLimit(`contact:${ip}`, 5, 1000 * 60 * 15);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many messages sent. Please try again later." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = contactSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid submission" },
        { status: 400 }
      );
    }

    if (parsed.data.website) {
      return NextResponse.json({ ok: true });
    }

    const db = await getDb();
    await db.insert(schema.contactSubmissions).values({
      name: parsed.data.name,
      email: parsed.data.email,
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: "new",
    });

    return NextResponse.json({ ok: true, message: "Your inquiry has been received." });
  } catch (err) {
    console.error("Contact submission error:", err);
    return NextResponse.json({ error: "Unable to submit inquiry." }, { status: 500 });
  }
}
