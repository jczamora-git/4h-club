import { getDb, schema } from "@/db";

export async function recordAuditLog(params: {
  actorType: "admin" | "member" | "system";
  actorId?: string | number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    const db = await getDb();
    await db.insert(schema.auditLogs).values({
      actorType: params.actorType,
      actorId: params.actorId != null ? String(params.actorId) : null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error("Failed to record audit log:", err);
  }
}
