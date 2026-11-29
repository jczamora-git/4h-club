import { sql } from "drizzle-orm";
import { schema } from "@/db";

export class DailyMembershipLimitError extends Error {
  constructor(dateKey: string) {
    super(`Daily membership registration limit (999) reached for ${dateKey}.`);
    this.name = "DailyMembershipLimitError";
  }
}

export function getManilaDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Failed to format Asia/Manila date key.");
  }
  return `${year}${month}${day}`;
}

export function formatMembershipNumber(dateKey: string, seq: number): string {
  if (!/^\d{8}$/.test(dateKey)) {
    throw new Error(`Invalid dateKey: ${dateKey}`);
  }
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`Invalid sequence number: ${seq}`);
  }
  if (seq > 999) {
    throw new DailyMembershipLimitError(dateKey);
  }
  return `4H-${dateKey}${String(seq).padStart(3, "0")}`;
}

type CounterExecutor = {
  insert: (table: typeof schema.dailyMembershipCounters) => {
    values: (val: { dateKey: string; lastSeq: number }) => {
      onConflictDoUpdate: (cfg: {
        target: typeof schema.dailyMembershipCounters.dateKey;
        set: { lastSeq: ReturnType<typeof sql<number>> };
      }) => {
        returning: (fields: {
          lastSeq: typeof schema.dailyMembershipCounters.lastSeq;
        }) => Promise<Array<{ lastSeq: number }>>;
      };
    };
  };
};

export async function allocateMembershipNumber(
  tx: CounterExecutor,
  now: Date = new Date()
): Promise<string> {
  const dateKey = getManilaDateKey(now);
  const rows = await tx
    .insert(schema.dailyMembershipCounters)
    .values({ dateKey, lastSeq: 1 })
    .onConflictDoUpdate({
      target: schema.dailyMembershipCounters.dateKey,
      set: { lastSeq: sql`${schema.dailyMembershipCounters.lastSeq} + 1` },
    })
    .returning({ lastSeq: schema.dailyMembershipCounters.lastSeq });

  const seq = rows[0]?.lastSeq;
  if (!seq) {
    throw new Error("Failed to allocate daily membership sequence.");
  }
  return formatMembershipNumber(dateKey, seq);
}
