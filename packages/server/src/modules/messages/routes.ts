import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { calculateCompleteness } from "@nhec/shared";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { getStudent } from "../students/repository.js";
import { listDocuments } from "../documents/repository.js";
import { writeAudit } from "../../utils/audit.js";

function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{([a-z_]+)\}\}/g, (_match, key: string) => values[key] ?? "");
}

export function registerMessageRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/applications/:id/status-message-preview", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid application id" });
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const query = z.object({ language: z.enum(["en", "ur"]).default("en") }).safeParse(request.query);
    const language = query.success ? query.data.language : "en";
    const application = db.prepare(`
      SELECT a.*, s.ref_no AS refNo, s.data AS studentData
      FROM applications a
      JOIN students s ON s.id = a.student_id
      WHERE a.id = ? AND a.deleted_at IS NULL
    `).get(params.data.id) as
      | { refNo: string; studentData: string; university: string; status: string }
      | undefined;
    if (!application) return reply.code(404).send({ error: "Application not found" });
    const data = JSON.parse(application.studentData) as Record<string, unknown>;
    const template = db.prepare(`
      SELECT body FROM templates
      WHERE kind = 'status_update' AND language = ? AND active = 1
      ORDER BY id DESC LIMIT 1
    `).get(language) as { body: string } | undefined;
    const text = renderTemplate(template?.body ?? "", {
      name: typeof data.full_name === "string" ? data.full_name : "Student",
      ref_no: application.refNo,
      score: "",
      missing_groups: "",
      status: application.status,
      university: application.university,
    });
    return reply.send({ text });
  });
  app.get("/api/students/:id/message-preview", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid student id" });
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const student = getStudent(db, params.data.id);
    if (!student) return reply.code(404).send({ error: "Student not found" });
    const query = z.object({ language: z.enum(["en", "ur"]).default("en") }).safeParse(request.query);
    const language = query.success ? query.data.language : "en";
    const documents = listDocuments(db, student.id)
      .filter((document) => document.status === "received" && !document.internalOnly);
    const completeness = calculateCompleteness(
      student.level,
      student.data,
      documents.map((document) => document.type),
    );
    const template = db.prepare(`
      SELECT body FROM templates
      WHERE kind = 'missing_info' AND language = ? AND active = 1
      ORDER BY id DESC LIMIT 1
    `).get(language) as { body: string } | undefined;

    const missingEn = completeness.missing.flatMap((group) => [
      ...group.fields.map((field) => field.label.en),
      ...group.documents.map((document) => document.label.en),
    ]);
    const missingUr = completeness.missing.flatMap((group) => [
      ...group.fields.map((field) => field.label.ur),
      ...group.documents.map((document) => document.label.ur),
    ]);
    const missingGroups = language === "ur"
      ? missingUr.join("، ")
      : missingEn.join(", ");
    const text = renderTemplate(template?.body ?? "", {
      name: typeof student.data.full_name === "string" ? student.data.full_name : "Student",
      ref_no: student.refNo,
      score: String(completeness.score),
      missing_groups: missingGroups,
      status: "",
      university: "",
    });
    const lastLog = db.prepare(`
      SELECT id, prepared_at AS preparedAt
      FROM messages_log
      WHERE student_id = ?
      ORDER BY id DESC LIMIT 1
    `).get(student.id) as { id: number; preparedAt: string } | undefined;
    const cursor = lastLog?.id ?? 0;
    const changes = db.prepare(`
      SELECT COUNT(*) AS count
      FROM change_log
      WHERE id > ?
    `).get(cursor) as { count: number };
    return reply.send({
      text,
      score: completeness.score,
      missing: completeness.missing,
      whatChangedSinceLastMessage: changes.count,
      lastNotifiedLogId: cursor,
    });
  });

  app.post("/api/students/:id/messages", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid student id" });
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const body = z.object({
      kind: z.enum(["missing_info", "status_update"]),
      language: z.enum(["en", "ur"]),
      text: z.string().min(1).max(10000),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid message" });
    const cursorRow = db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM change_log").get() as { id: number };
    const result = db.prepare(`
      INSERT INTO messages_log (
        student_id, kind, language, prepared_text, prepared_by,
        last_notified_log_id
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      params.data.id,
      body.data.kind,
      body.data.language,
      body.data.text,
      user.id,
      cursorRow.id,
    );
    const logId = Number(result.lastInsertRowid);
    writeAudit(db, {
      userId: user.id,
      action: "prepare_message",
      entityType: "message",
      entityId: String(logId),
      newValue: { studentId: params.data.id, kind: body.data.kind, language: body.data.language },
      ipAddress: request.ip,
    });
    return reply.code(201).send({ ok: true, logId });
  });
}
