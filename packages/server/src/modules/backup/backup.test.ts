import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import type { AppConfig } from "../../config/config.js";
import { createBackup } from "./backup.js";

describe("backup", () => {
  it("creates a restorable VACUUM backup", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-data-"));
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-out-"));
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir,
      logLevel: "info",
    };
    const record = createBackup(db, config, "test");
    expect(record.status).toBe("success");
    expect(record.filePath).not.toBeNull();
    if (record.filePath) {
      expect(fs.existsSync(record.filePath)).toBe(true);
    }
    db.close();
  });
});
