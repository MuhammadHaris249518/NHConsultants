import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../../config/config.js";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { createBackup } from "./backup.js";

export function registerBackupRoutes(app: FastifyInstance, db: AppDatabase, config: AppConfig): void {
  app.get("/api/backup/status", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const latest = db.prepare(`
      SELECT id, status, file_path AS filePath, size_bytes AS sizeBytes,
             trigger, error, created_at AS createdAt
      FROM backup_status
      ORDER BY id DESC LIMIT 1
    `).get() as Record<string, unknown> | undefined;
    fs.mkdirSync(config.backupDir, { recursive: true });
    const availableBackups = fs.readdirSync(config.backupDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".db"))
      .map((entry) => {
        const filePath = path.join(config.backupDir, entry.name);
        const stat = fs.statSync(filePath);
        return { name: entry.name, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    return reply.send({ latest: latest ?? null, backupDir: config.backupDir, availableBackups });
  });

  app.post("/api/backup/now", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    if (user.role !== "admin") return reply.code(403).send({ error: "Administrator role required" });
    const record = createBackup(db, config, "manual", user.id);
    if (record.status === "failed") return reply.code(500).send(record);
    return reply.send(record);
  });
}
