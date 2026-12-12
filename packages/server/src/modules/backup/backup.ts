import fs from "node:fs";
import path from "node:path";
import type { AppDatabase } from "../../db/connection.js";
import type { AppConfig } from "../../config/config.js";
import { writeAudit } from "../../utils/audit.js";

export interface BackupRecord {
  status: "success" | "failed";
  filePath: string | null;
  sizeBytes: number | null;
  trigger: string;
  error: string | null;
}

export function createBackup(
  db: AppDatabase,
  config: AppConfig,
  trigger: string,
  userId?: number,
): BackupRecord {
  fs.mkdirSync(config.backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(config.backupDir, `nhec-app-${stamp}.db`);
  let record: BackupRecord;
  try {
    db.exec(`VACUUM INTO '${filePath.replace(/'/g, "''")}'`);
    const size = fs.statSync(filePath).size;
    record = { status: "success", filePath, sizeBytes: size, trigger, error: null };
  } catch (error) {
    record = {
      status: "failed",
      filePath: null,
      sizeBytes: null,
      trigger,
      error: error instanceof Error ? error.message : "Unknown backup error",
    };
  }
  db.prepare(`
    INSERT INTO backup_status(status, file_path, size_bytes, trigger, error)
    VALUES (?, ?, ?, ?, ?)
  `).run(record.status, record.filePath, record.sizeBytes, record.trigger, record.error);
  writeAudit(db, {
    ...(userId === undefined ? {} : { userId }),
    action: "backup",
    entityType: "backup",
    newValue: record,
  });
  return record;
}

export function getBackupStatus(db: AppDatabase): {
  latest: Record<string, unknown> | null;
  backupDir: string;
  availableBackups: Array<{ name: string; sizeBytes: number; modifiedAt: string }>;
} {
  const latest = db.prepare(`
    SELECT id, status, file_path AS filePath, size_bytes AS sizeBytes,
           trigger, error, created_at AS createdAt
    FROM backup_status
    ORDER BY id DESC LIMIT 1
  `).get() as Record<string, unknown> | undefined;
  return {
    latest: latest ?? null,
    backupDir: "",
    availableBackups: [],
  };
}
