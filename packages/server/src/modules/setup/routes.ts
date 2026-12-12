import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../../db/connection.js";
import { createSession, hashPassword, normalizeUsername } from "../auth/auth.js";
import { writeAudit } from "../../utils/audit.js";

const setupSchema = z.object({
  username: z.string().trim().min(3).max(100),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(256),
});

export function registerSetupRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/setup/status", async () => {
    const result = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
    return { setupRequired: result.count === 0 };
  });

  app.post("/api/setup", async (request, reply) => {
    const count = (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count;
    if (count > 0) {
      return reply.code(403).send({ error: "Setup has already been completed" });
    }

    const parsed = setupSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Use a username, display name, and password of at least 12 characters",
      });
    }

    const username = normalizeUsername(parsed.data.username);
    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
    if (existing) {
      return reply.code(409).send({ error: "Username already exists" });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const result = db.prepare(`
      INSERT INTO users (username, display_name, password_hash, role, active)
      VALUES (?, ?, ?, 'admin', 1)
    `).run(username, parsed.data.displayName, passwordHash);
    const userId = Number(result.lastInsertRowid);
    writeAudit(db, {
      userId,
      action: "setup",
      entityType: "user",
      entityId: String(userId),
      newValue: { username, displayName: parsed.data.displayName, role: "admin" },
      ipAddress: request.ip,
    });

    const sessionId = await createSession(db, {
      id: userId,
      username,
      displayName: parsed.data.displayName,
      role: "admin",
    }, request.ip);

    reply.setCookie("nhec_session", sessionId, {
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return reply.code(201).send({
      user: {
        id: userId,
        username,
        displayName: parsed.data.displayName,
        role: "admin",
      },
    });
  });
}
