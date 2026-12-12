import type { AppDatabase } from "../db/connection.js";

export interface AuditEntry {
  userId?: number | undefined;
  action: string;
  entityType: string;
  entityId?: string | undefined;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | undefined;
}

export function writeAudit(db: AppDatabase, entry: AuditEntry): number {
  const result = db.prepare(`
    INSERT INTO change_log (
      user_id, action, entity_type, entity_id, old_value, new_value, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.userId ?? null,
    entry.action,
    entry.entityType,
    entry.entityId ?? null,
    entry.oldValue === undefined ? null : JSON.stringify(entry.oldValue),
    entry.newValue === undefined ? null : JSON.stringify(entry.newValue),
    entry.ipAddress ?? null,
  );
  return Number(result.lastInsertRowid);
}
