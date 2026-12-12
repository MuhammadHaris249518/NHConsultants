import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_APPLICATION_STATUSES } from "@nhec/shared";
import type { AppConfig } from "../../config/config.js";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { getStudent } from "../students/repository.js";
import { writeAudit } from "../../utils/audit.js";
import { atomicMove, safeFileName, safeFolderName, streamToTemp } from "../files/storage.js";
import type { SseHub } from "../realtime/sse.js";

interface ApplicationRoutesOptions {
  config: AppConfig;
  sseHub?: SseHub;
}

const applicationSchema = z.object({
  studentId: z.number().int().positive(),
  university: z.string().trim().min(1).max(300),
  program: z.string().trim().min(1).max(300),
  fieldOfStudy: z.string().trim().max(300).optional(),
  status: z.string().trim().min(1).max(100).default("Not Yet Applied"),
  fee: z.string().trim().max(100).optional(),
  remarks: z.string().trim().max(5000).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

function latestChangeId(db: AppDatabase): number {
  const row = db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM change_log").get() as { id: number };
  return row.id;
}

export function registerApplicationRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  options: ApplicationRoutesOptions,
): void {

  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/applications") && !request.url.startsWith("/api/status-update-images")) {
      return;
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
  });

  app.get("/api/applications/statuses", async () => {
    const rows = db.prepare(`
      SELECT status, sort_order AS sortOrder, active
      FROM application_statuses
      WHERE active = 1
      ORDER BY sort_order, status
    `).all();
    return { statuses: rows };
  });

  app.put("/api/applications/statuses", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (user.role !== "admin") {
      return reply.code(403).send({ error: "Administrator role required" });
    }
    const schema = z.object({
      statuses: z.array(z.object({
        status: z.string().trim().min(1).max(100),
        active: z.boolean().optional(),
      })).min(1).max(100),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid status list" });
    }
    const transaction = db.transaction(() => {
      db.prepare("UPDATE application_statuses SET active = 0").run();
      for (const [index, item] of parsed.data.statuses.entries()) {
        db.prepare(`
          INSERT INTO application_statuses(status, sort_order, active)
          VALUES (?, ?, 1)
          ON CONFLICT(status) DO UPDATE SET sort_order = excluded.sort_order, active = 1
        `).run(item.status, index + 1);
      }
    });
    transaction();
    writeAudit(db, {
      userId: user.id,
      action: "update",
      entityType: "application_statuses",
      newValue: parsed.data.statuses,
      ipAddress: request.ip,
    });
    return reply.send({ ok: true });
  });

  app.get("/api/applications", async (request) => {
    const query = z.object({
      status: z.string().optional(),
      university: z.string().optional(),
      deadline: z.string().optional(),
      studentId: z.coerce.number().int().positive().optional(),
    }).safeParse(request.query);
    const filters = query.success ? query.data : {};
    const conditions: string[] = ["a.deleted_at IS NULL"];
    const params: Array<string | number> = [];
    if (filters.status) {
      conditions.push("a.status = ?");
      params.push(filters.status);
    }
    if (filters.university) {
      conditions.push("a.university LIKE ?");
      params.push(`%${filters.university}%`);
    }
    if (filters.deadline) {
      conditions.push("a.deadline = ?");
      params.push(filters.deadline);
    }
    if (filters.studentId) {
      conditions.push("a.student_id = ?");
      params.push(filters.studentId);
    }
    const rows = db.prepare(`
      SELECT a.*, s.ref_no AS refNo, s.data AS studentData
      FROM applications a
      JOIN students s ON s.id = a.student_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY COALESCE(a.deadline, '9999-12-31'), a.university
    `).all(...params) as Array<Record<string, unknown>>;
    return { applications: rows };
  });

  app.post("/api/applications", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const parsed = applicationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid application details" });
    }
    if (!getStudent(db, parsed.data.studentId)) {
      return reply.code(404).send({ error: "Student not found" });
    }
    const statusExists = db.prepare("SELECT 1 FROM application_statuses WHERE status = ? AND active = 1")
      .get(parsed.data.status);
    if (!statusExists && !(DEFAULT_APPLICATION_STATUSES as readonly string[]).includes(parsed.data.status)) {
      return reply.code(400).send({ error: "Unknown application status" });
    }
    const result = db.prepare(`
      INSERT INTO applications (
        student_id, university, program, field_of_study, status, fee, remarks, deadline
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsed.data.studentId,
      parsed.data.university,
      parsed.data.program,
      parsed.data.fieldOfStudy ?? null,
      parsed.data.status,
      parsed.data.fee ?? null,
      parsed.data.remarks ?? null,
      parsed.data.deadline ?? null,
    );
    const applicationId = Number(result.lastInsertRowid);
    writeAudit(db, {
      userId: user.id,
      action: "create",
      entityType: "application",
      entityId: String(applicationId),
      newValue: parsed.data,
      ipAddress: request.ip,
    });
    options.sseHub?.publish({
      id: latestChangeId(db),
      event: "application",
      data: { applicationId, action: "created" },
    });
    return reply.code(201).send({ application: getApplication(db, applicationId) });
  });

  app.get("/api/applications/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid application id" });
    }
    const application = getApplication(db, params.data.id);
    if (!application) {
      return reply.code(404).send({ error: "Application not found" });
    }
    const updates = db.prepare(`
      SELECT su.*, u.display_name AS createdByName,
             COALESCE((
               SELECT json_group_array(json_object(
                 'id', sui.id,
                 'originalName', sui.original_name,
                 'relativePath', sui.relative_path,
                 'mimeType', sui.mime_type,
                 'sha256', sui.sha256
               ))
               FROM status_update_images sui
               WHERE sui.status_update_id = su.id
             ), '[]') AS imagesJson
      FROM status_updates su
      LEFT JOIN users u ON u.id = su.created_by
      WHERE su.application_id = ?
      ORDER BY su.created_at DESC, su.id DESC
    `).all(params.data.id) as Array<Record<string, unknown>>;
    return reply.send({
      application,
      timeline: updates.map((row) => ({
        ...row,
        images: JSON.parse(String(row.imagesJson ?? "[]")) as Array<Record<string, unknown>>,
      })),
    });
  });

  app.post("/api/applications/:id/status-updates", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid application id" });
    }
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const application = getApplication(db, params.data.id);
    if (!application) {
      return reply.code(404).send({ error: "Application not found" });
    }

    if (!request.isMultipart()) {
      const body = z.object({
        status: z.string().trim().min(1).max(100),
        reason: z.string().trim().max(2000).optional(),
        remarks: z.string().trim().max(5000).optional(),
      }).safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: "Invalid status update" });
      }
      if (body.data.status === "Rejected" && !body.data.reason) {
        return reply.code(400).send({ error: "Rejected status requires a reason" });
      }
      return addStatusUpdate(db, options, reply, request, user.id, application, body.data.status, body.data.reason, body.data.remarks);
    }

    let status = "";
    let reason: string | undefined;
    let remarks: string | undefined;
    const imageFiles: Array<{ tempPath: string; originalName: string; sha256: string; size: number; mimeType: string }> = [];
    for await (const part of request.parts()) {
      if (part.type === "field") {
        if (part.fieldname === "status") status = String(part.value);
        if (part.fieldname === "reason") reason = String(part.value);
        if (part.fieldname === "remarks") remarks = String(part.value);
      } else if (part.type === "file") {
        const stored = await streamToTemp(part.file, path.join(options.config.dataDir, "_tmp"), part.filename, 25 * 1024 * 1024);
        if (!["image/png", "image/jpeg", "image/webp"].includes(stored.mimeType)) {
          fs.rmSync(stored.tempPath, { force: true });
          return reply.code(400).send({ error: "Only PNG, JPEG, or WebP images are allowed" });
        }
        imageFiles.push({
          tempPath: stored.tempPath,
          originalName: safeFileName(part.filename),
          sha256: stored.sha256,
          size: stored.size,
          mimeType: stored.mimeType,
        });
      }
    }
    if (!status) {
      return reply.code(400).send({ error: "Status is required" });
    }
    if (status === "Rejected" && !reason) {
      for (const image of imageFiles) fs.rmSync(image.tempPath, { force: true });
      return reply.code(400).send({ error: "Rejected status requires a reason" });
    }
    return addStatusUpdate(db, options, reply, request, user.id, application, status, reason, remarks, imageFiles);
  });

  app.get("/api/status-update-images/:id/content", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid image id" });
    }
    const image = db.prepare(`
      SELECT * FROM status_update_images WHERE id = ?
    `).get(params.data.id) as
      | { original_name: string; relative_path: string; mime_type: string }
      | undefined;
    if (!image) {
      return reply.code(404).send({ error: "Image not found" });
    }
    const absolutePath = path.resolve(options.config.dataDir, image.relative_path);
    const studentsRoot = path.resolve(options.config.dataDir, "students");
    if (!absolutePath.startsWith(`${studentsRoot}${path.sep}`) || !fs.existsSync(absolutePath)) {
      return reply.code(404).send({ error: "Image file not found" });
    }
    reply.header("Content-Type", image.mime_type);
    reply.header("Content-Disposition", `inline; filename="${image.original_name.replace(/["\r\n]/g, "_")}"`);
    return reply.send(fs.createReadStream(absolutePath));
  });
}

function getApplication(db: AppDatabase, id: number): Record<string, unknown> | null {
  const row = db.prepare(`
    SELECT a.*, s.ref_no AS refNo, s.data AS studentData
    FROM applications a
    JOIN students s ON s.id = a.student_id
    WHERE a.id = ? AND a.deleted_at IS NULL
  `).get(id) as Record<string, unknown> | undefined;
  return row ?? null;
}

async function addStatusUpdate(
  db: AppDatabase,
  options: ApplicationRoutesOptions,
  reply: FastifyReply,
  request: FastifyRequest,
  userId: number,
  application: Record<string, unknown>,
  status: string,
  reason: string | undefined,
  remarks: string | undefined,
  imageFiles: Array<{
    tempPath: string;
    originalName: string;
    sha256: string;
    size: number;
    mimeType: string;
  }> = [],
): Promise<FastifyReply> {
  const statusExists = db.prepare("SELECT 1 FROM application_statuses WHERE status = ? AND active = 1")
    .get(status);
  if (!statusExists && !(DEFAULT_APPLICATION_STATUSES as readonly string[]).includes(status)) {
    for (const image of imageFiles) fs.rmSync(image.tempPath, { force: true });
    return reply.code(400).send({ error: "Unknown application status" });
  }

  const transaction = db.transaction(() => {
    const update = db.prepare(`
      INSERT INTO status_updates(application_id, status, reason, remarks, created_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(application.id, status, reason ?? null, remarks ?? null, userId);
    const updateId = Number(update.lastInsertRowid);

    db.prepare(`
      UPDATE applications
      SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, application.id);

    const studentId = Number(application.student_id);
    const student = getStudent(db, studentId);
    if (!student) {
      throw new Error("Student not found");
    }
    const year = String(application.refNo).slice(4, 8);
    const name = typeof student.data.full_name === "string"
      ? safeFolderName(student.data.full_name.replace(/\s+/g, "_"))
      : "Student";
    const statusDir = path.join(
      options.config.dataDir,
      "students",
      year,
      `${application.refNo}_${name}`,
      "status",
    );
    fs.mkdirSync(statusDir, { recursive: true });

    for (const image of imageFiles) {
      const storedName = `${status}-${Date.now()}-${safeFileName(image.originalName)}`;
      const destination = path.join(statusDir, storedName);
      atomicMove(image.tempPath, destination);
      const relativePath = path.relative(options.config.dataDir, destination).replace(/\\/g, "/");
      db.prepare(`
        INSERT INTO status_update_images (
          status_update_id, original_name, stored_name, relative_path, sha256, size, mime_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        updateId,
        image.originalName,
        storedName,
        relativePath,
        image.sha256,
        image.size,
        image.mimeType,
      );
    }

    writeAudit(db, {
      userId,
      action: "status_update",
      entityType: "application",
      entityId: String(application.id),
      oldValue: { status: application.status },
      newValue: { status, reason, remarks, imageCount: imageFiles.length },
      ipAddress: request.ip,
    });
    return updateId;
  });

  const updateId = transaction();
  options.sseHub?.publish({
    id: latestChangeId(db),
    event: "application",
    data: { applicationId: application.id, statusUpdateId: updateId, action: "status_updated" },
  });
  return reply.code(201).send({ statusUpdateId: updateId });
}
