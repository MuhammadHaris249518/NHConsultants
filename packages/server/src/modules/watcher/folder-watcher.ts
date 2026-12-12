import chokidar, { type FSWatcher } from "chokidar";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { AppDatabase } from "../../db/connection.js";
import type { AppConfig } from "../../config/config.js";
import type { SseHub } from "../realtime/sse.js";
import { createDocument, listDocuments } from "../documents/repository.js";
import { detectMimeType } from "../files/storage.js";
import { writeAudit } from "../../utils/audit.js";

export interface FolderWatcher {
  start(): Promise<void>;
  stop(): Promise<void>;
  reconcile(): Promise<number>;
}

export function createFolderWatcher(
  db: AppDatabase,
  config: AppConfig,
  hub: SseHub,
): FolderWatcher {
  let watcher: FSWatcher | null = null;

  async function processFile(filePath: string): Promise<boolean> {
    const studentsRoot = path.resolve(config.dataDir, "students");
    const absolute = path.resolve(filePath);
    if (!absolute.startsWith(`${studentsRoot}${path.sep}`)) {
      return false;
    }
    if (!fs.existsSync(absolute) || fs.statSync(absolute).isDirectory()) {
      return false;
    }

    const relative = path.relative(studentsRoot, absolute);
    const parts = relative.split(path.sep);
    const folderName = parts[1];
    const match = folderName?.match(/^(STU-\d{4}-\d{3})(?:_|$)/);
    if (!match) {
      return false;
    }

    const student = db.prepare("SELECT * FROM students WHERE ref_no = ? AND deleted_at IS NULL")
      .get(match[1]) as
      | { id: number; data: string }
      | undefined;
    if (!student) {
      return false;
    }

    const relativePath = path.relative(config.dataDir, absolute).replace(/\\/g, "/");
    const existing = listDocuments(db, student.id).find((document) => document.relativePath === relativePath);
    if (existing) {
      return false;
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const bytes = fs.readFileSync(absolute);
        const mimeType = detectMimeType(bytes.subarray(0, 4096));
        if (!mimeType) {
          return false;
        }
        const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
        const originalName = path.basename(absolute);
        const lowerName = originalName.toLowerCase();
        let type = "untagged";
        if (lowerName.includes("passport")) type = "passport";
        else if (lowerName.includes("cnic")) type = "cnic";
        else if (lowerName.includes("police")) type = "police_character";
        else if (lowerName.includes("medical")) type = "medical_report";
        else if (lowerName.includes("transcript")) type = "transcript";
        else if (lowerName.includes("certificate")) type = "certificate";

        const document = createDocument(db, {
          studentId: student.id,
          type,
          originalName,
          storedName: originalName,
          relativePath,
          sha256,
          size: bytes.length,
          mimeType,
          internalOnly: parts.includes("Internal"),
        });
        writeAudit(db, {
          action: "folder_scan",
          entityType: "document",
          entityId: String(document.id),
          newValue: { type, relativePath, sha256 },
        });
        hub.publish({
          id: getLatestChangeId(db),
          event: "document",
          data: { studentId: student.id, documentId: document.id, action: "added" },
        });
        return true;
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "EBUSY" && code !== "EPERM") {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      }
    }
    return false;
  }

  function getLatestChangeId(db: AppDatabase): number {
    const row = db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM change_log").get() as { id: number };
    return row.id;
  }

  async function reconcile(): Promise<number> {
    const studentsRoot = path.resolve(config.dataDir, "students");
    if (!fs.existsSync(studentsRoot)) {
      return 0;
    }
    let count = 0;
    const stack = [studentsRoot];
    while (stack.length > 0) {
      const directory = stack.pop();
      if (!directory) {
        break;
      }
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const child = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          stack.push(child);
        } else if (entry.isFile()) {
          if (await processFile(child)) {
            count += 1;
          }
        }
      }
    }
    return count;
  }

  return {
    async start(): Promise<void> {
      await reconcile();
      const studentsRoot = path.resolve(config.dataDir, "students");
      watcher = chokidar.watch(studentsRoot, {
        ignoreInitial: true,
        persistent: true,
        awaitWriteFinish: {
          stabilityThreshold: 2000,
          pollInterval: 250,
        },
      });
      watcher.on("add", (filePath) => {
        void processFile(filePath).catch(() => undefined);
      });
      watcher.on("unlink", (filePath) => {
        const relativePath = path.relative(config.dataDir, path.resolve(filePath)).replace(/\\/g, "/");
        const existing = db.prepare(`
          SELECT id FROM documents
          WHERE relative_path = ? AND deleted_at IS NULL
        `).get(relativePath) as { id: number } | undefined;
        if (existing) {
          db.prepare("UPDATE documents SET status = 'missing', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
            .run(existing.id);
          writeAudit(db, {
            action: "folder_delete",
            entityType: "document",
            entityId: String(existing.id),
            newValue: { status: "missing", relativePath },
          });
          hub.publish({
            id: getLatestChangeId(db),
            event: "document",
            data: { documentId: existing.id, action: "missing" },
          });
        }
      });
    },
    async stop(): Promise<void> {
      if (watcher) {
        await watcher.close();
        watcher = null;
      }
    },
    reconcile,
  };
}
