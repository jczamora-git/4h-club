import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { runGlobalSearch, type SearchResultType } from "@/lib/global-search";

const VALID_TYPES = new Set<string>([
  "all",
  "chapter",
  "event",
  "news",
  "farm",
  "org_chart",
  "resource",
  "page",
]);

export async function GET(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = await checkRateLimit(`search:${ip}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many search requests. Please wait a moment and try again." },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 120);
    const rawType = searchParams.get("type") || "all";
    const type = (VALID_TYPES.has(rawType) ? rawType : "all") as SearchResultType | "all";
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || "20")));
    const offset = Math.max(0, Number(searchParams.get("offset") || "0"));

    const result = await runGlobalSearch({
      query: q,
      type,
      limit,
      offset,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Global search API error:", err);
    return NextResponse.json(
      { error: "Unable to complete search right now." },
      { status: 500 }
    );
  }
}
