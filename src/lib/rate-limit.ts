import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const db = await getDb();
  const now = new Date();
  const existing = await db.query.rateLimits.findFirst({
    where: (rl, { eq: eqOp }) => eqOp(rl.key, key),
  });

  if (!existing || existing.resetAt <= now) {
    const resetAt = new Date(now.getTime() + windowMs);
    await db
      .insert(schema.rateLimits)
      .values({ key, count: 1, resetAt })
      .onConflictDoUpdate({
        target: schema.rateLimits.key,
        set: { count: 1, resetAt },
      });
    return { allowed: true, remaining: maxRequests - 1, resetAt };
  }

  if (existing.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  const nextCount = existing.count + 1;
  await db
    .update(schema.rateLimits)
    .set({ count: nextCount })
    .where(eq(schema.rateLimits.key, key));

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - nextCount),
    resetAt: existing.resetAt,
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "unknown";
}
