import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser, hashPassword, normalizeUsername } from "../auth/auth.js";
import { writeAudit } from "../../utils/audit.js";

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(100),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(256),
  role: z.enum(["admin", "member"]),
});

export function registerUserRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/users")) {
      return;
    }
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (user.role !== "admin") {
      return reply.code(403).send({ error: "Administrator role required" });
    }
  });

  app.get("/api/users", async () => {
    const rows = db.prepare(`
      SELECT id, username, display_name AS displayName, role, active, created_at AS createdAt
      FROM users
      ORDER BY username
    `).all();
    return { users: rows };
  });

  app.post("/api/users", async (request, reply) => {
    const parsed = createUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid user details" });
    }
    const username = normalizeUsername(parsed.data.username);
    if (db.prepare("SELECT id FROM users WHERE username = ?").get(username)) {
      return reply.code(409).send({ error: "Username already exists" });
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const result = db.prepare(`
      INSERT INTO users (username, display_name, password_hash, role, active)
      VALUES (?, ?, ?, ?, 1)
    `).run(username, parsed.data.displayName, passwordHash, parsed.data.role);
    const userId = Number(result.lastInsertRowid);
    const sessionId = request.cookies.nhec_session;
    const actor = sessionId ? getSessionUser(db, sessionId) : null;
    writeAudit(db, {
      userId: actor?.id,
      action: "create",
      entityType: "user",
      entityId: String(userId),
      newValue: { username, displayName: parsed.data.displayName, role: parsed.data.role, active: true },
      ipAddress: request.ip,
    });
    return reply.code(201).send({
      user: { id: userId, username, displayName: parsed.data.displayName, role: parsed.data.role, active: true },
    });
  });

  app.patch("/api/users/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid user id" });
    }
    const body = z.object({
      displayName: z.string().trim().min(1).max(100).optional(),
      role: z.enum(["admin", "member"]).optional(),
      active: z.boolean().optional(),
    }).safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: "Invalid user details" });
    }
    const oldRow = db.prepare(`
      SELECT id, username, display_name AS displayName, role, active
      FROM users WHERE id = ?
    `).get(params.data.id);
    if (!oldRow) {
      return reply.code(404).send({ error: "User not found" });
    }
    db.prepare(`
      UPDATE users
      SET display_name = COALESCE(?, display_name),
          role = COALESCE(?, role),
          active = COALESCE(?, active),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      body.data.displayName ?? null,
      body.data.role ?? null,
      body.data.active === undefined ? null : body.data.active ? 1 : 0,
      params.data.id,
    );
    const sessionId = request.cookies.nhec_session;
    const actor = sessionId ? getSessionUser(db, sessionId) : null;
    writeAudit(db, {
      userId: actor?.id,
      action: "update",
      entityType: "user",
      entityId: String(params.data.id),
      oldValue: oldRow,
      newValue: body.data,
      ipAddress: request.ip,
    });
    return reply.send({ ok: true });
  });
}
