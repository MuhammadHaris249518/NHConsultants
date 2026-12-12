import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { writeAudit } from "../../utils/audit.js";

export function registerTemplateRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/templates", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const rows = db.prepare(`
      SELECT id, kind, language, name, body, active, updated_at AS updatedAt
      FROM templates
      ORDER BY kind, language, name
    `).all();
    return reply.send({ templates: rows });
  });

  app.put("/api/templates/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid template id" });
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    if (user.role !== "admin") return reply.code(403).send({ error: "Administrator role required" });
    const body = z.object({
      name: z.string().trim().min(1).max(200),
      body: z.string().trim().min(1).max(10000),
      active: z.boolean().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid template" });
    const before = db.prepare("SELECT * FROM templates WHERE id = ?").get(params.data.id);
    if (!before) return reply.code(404).send({ error: "Template not found" });
    db.prepare(`
      UPDATE templates
      SET name = ?, body = ?, active = COALESCE(?, active),
          updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      body.data.name,
      body.data.body,
      body.data.active === undefined ? null : body.data.active ? 1 : 0,
      user.id,
      params.data.id,
    );
    writeAudit(db, {
      userId: user.id,
      action: "update",
      entityType: "template",
      entityId: String(params.data.id),
      oldValue: before,
      newValue: body.data,
      ipAddress: request.ip,
    });
    return reply.send({ ok: true });
  });
}
