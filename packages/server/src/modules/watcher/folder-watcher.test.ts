import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { SseHub } from "../realtime/sse.js";
import { createFolderWatcher } from "./folder-watcher.js";
import type { AppConfig } from "../../config/config.js";

describe("folder watcher reconcile", () => {
  it("picks up an offline-added PDF in a student folder", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-watcher-"));
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-"));
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    db.prepare(`
      INSERT INTO students (ref_no, level, status, data, version)
      VALUES ('STU-2026-001', 'bachelor_diploma', 'New', '{}', 1)
    `).run();
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir,
      logLevel: "info",
    };
    const folder = path.join(dataDir, "students", "2026", "STU-2026-001_Test");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "passport.pdf"), Buffer.from("%PDF-1.7 test"));

    const watcher = createFolderWatcher(db, config, new SseHub());
    const count = await watcher.reconcile();

    expect(count).toBe(1);
    const document = db.prepare("SELECT type FROM documents").get() as { type: string };
    expect(document.type).toBe("passport");
    db.close();
  });
});
