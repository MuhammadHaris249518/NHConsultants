import type { FastifyInstance } from "fastify";
import ExcelJS from "exceljs";
import { z } from "zod";
import type { StudentLevel } from "@nhec/shared";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { listStudents, createStudent, updateStudent } from "../students/repository.js";
import { writeAudit } from "../../utils/audit.js";
import { createImportTemplate, parseImportWorkbook } from "./excel.js";

export function registerImporterRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/import/template", async (request, reply) => {
    const query = z.object({ level: z.enum(["bachelor_diploma", "master_phd"]).default("bachelor_diploma") })
      .safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({ error: "Invalid level" });
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const bytes = await createImportTemplate(query.data.level);
    reply.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    reply.header("Content-Disposition", `attachment; filename="NHEC-${query.data.level}-template.xlsx"`);
    return reply.send(bytes);
  });

  app.post("/api/import/preview", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (!request.isMultipart()) {
      return reply.code(400).send({ error: "Multipart Excel upload required" });
    }

    let level: StudentLevel = "bachelor_diploma";
    let fileBytes: Buffer | null = null;
    let originalName = "import.xlsx";
    for await (const part of request.parts()) {
      if (part.type === "field" && part.fieldname === "level") {
        const parsed = z.enum(["bachelor_diploma", "master_phd"]).safeParse(String(part.value));
        if (parsed.success) level = parsed.data;
      } else if (part.type === "file") {
        originalName = part.filename;
        const chunks: Buffer[] = [];
        for await (const chunk of part.file) {
          chunks.push(Buffer.from(chunk));
          if (chunks.reduce((sum, item) => sum + item.length, 0) > 100 * 1024 * 1024) {
            return reply.code(413).send({ error: "Import workbook exceeds 100 MB" });
          }
        }
        fileBytes = Buffer.concat(chunks);
      }
    }
    if (!fileBytes) {
      return reply.code(400).send({ error: "No workbook supplied" });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(fileBytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    } catch {
      const result = db.prepare(`
        INSERT INTO import_batches (
          level, original_name, status, fatal_error, total_rows, valid_rows,
          duplicate_rows, created_by
        ) VALUES (?, ?, 'failed', 'Invalid or unreadable Excel workbook', 0, 0, 0, ?)
      `).run(level, originalName, user.id);
      const batchId = Number(result.lastInsertRowid);
      writeAudit(db, {
        userId: user.id,
        action: "import_preview",
        entityType: "import_batch",
        entityId: String(batchId),
        newValue: { fatalError: "Invalid or unreadable Excel workbook" },
        ipAddress: request.ip,
      });
      return reply.code(400).send({
        batchId,
        fatalError: "Invalid or unreadable Excel workbook",
        rows: [],
      });
    }

    const existing = listStudents(db).map((student) => ({
      id: student.id,
      data: student.data,
    }));
    const preview = await parseImportWorkbook(workbook, level, existing);
    const status = preview.fatalError ? "failed" : preview.errorRows > 0 ? "preview_errors" : "preview";
    const result = db.prepare(`
      INSERT INTO import_batches (
        level, original_name, status, fatal_error, total_rows, valid_rows,
        duplicate_rows, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      level,
      originalName,
      status,
      preview.fatalError,
      preview.totalRows,
      preview.validRows,
      preview.duplicateRows,
      user.id,
    );
    const batchId = Number(result.lastInsertRowid);
    const insertRow = db.prepare(`
      INSERT INTO import_rows (
        batch_id, row_number, data, errors, duplicate_student_id, action, preview_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of preview.rows) {
      insertRow.run(
        batchId,
        row.rowNumber,
        JSON.stringify(row.data),
        JSON.stringify(row.errors),
        row.duplicateStudentId,
        row.action,
        row.previewStatus,
      );
    }
    writeAudit(db, {
      userId: user.id,
      action: "import_preview",
      entityType: "import_batch",
      entityId: String(batchId),
      newValue: {
        level,
        totalRows: preview.totalRows,
        validRows: preview.validRows,
        duplicateRows: preview.duplicateRows,
        errorRows: preview.errorRows,
        fatalError: preview.fatalError,
      },
      ipAddress: request.ip,
    });
    return reply.send({
      batchId,
      level,
      ...preview,
    });
  });

  app.get("/api/import/batches/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid batch id" });
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const batch = db.prepare("SELECT * FROM import_batches WHERE id = ?").get(params.data.id);
    if (!batch) {
      return reply.code(404).send({ error: "Batch not found" });
    }
    const rows = db.prepare(`
      SELECT * FROM import_rows
      WHERE batch_id = ?
      ORDER BY row_number
    `).all(params.data.id) as Array<Record<string, unknown>>;
    return reply.send({
      batch,
      rows: rows.map((row) => ({
        ...row,
        data: JSON.parse(String(row.data)),
        errors: JSON.parse(String(row.errors)),
      })),
    });
  });

  app.post("/api/import/batches/:id/commit", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid batch id" });
    }
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const batch = db.prepare("SELECT * FROM import_batches WHERE id = ?").get(params.data.id) as
      | { id: number; level: StudentLevel; status: string; fatal_error: string | null }
      | undefined;
    if (!batch) {
      return reply.code(404).send({ error: "Batch not found" });
    }
    if (batch.status === "committed") {
      return reply.code(409).send({ error: "Batch already committed" });
    }
    if (batch.fatal_error) {
      return reply.code(400).send({ error: batch.fatal_error });
    }
    const stagedRows = db.prepare(`
      SELECT * FROM import_rows
      WHERE batch_id = ?
      ORDER BY row_number
    `).all(batch.id) as Array<{
      id: number;
      row_number: number;
      data: string;
      errors: string;
      duplicate_student_id: number | null;
      action: "new" | "update";
      preview_status: "valid" | "error" | "duplicate";
    }>;
    if (stagedRows.some((row) => row.preview_status === "error")) {
      return reply.code(400).send({ error: "Batch contains row errors; no rows were committed" });
    }

    const transaction = db.transaction(() => {
      let created = 0;
      let updated = 0;
      for (const staged of stagedRows) {
        const data = JSON.parse(staged.data) as Record<string, unknown>;
        if (staged.preview_status === "duplicate" && staged.duplicate_student_id) {
          const before = listStudents(db).find((student) => student.id === staged.duplicate_student_id);
          if (!before) continue;
          updateStudent(db, before.id, before.version, { data: { ...before.data, ...data } });
          updated += 1;
        } else if (staged.preview_status === "valid") {
          createStudent(db, {
            level: batch.level,
            intake: typeof data.intake === "string" ? data.intake : null,
            assignedMember: null,
            status: "New",
            data,
          });
          created += 1;
        }
      }
      db.prepare(`
        UPDATE import_batches
        SET status = 'committed', committed_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(batch.id);
      return { created, updated };
    });
    const counts = transaction();
    writeAudit(db, {
      userId: user.id,
      action: "import_commit",
      entityType: "import_batch",
      entityId: String(batch.id),
      newValue: counts,
      ipAddress: request.ip,
    });
    return reply.send({ ok: true, batchId: batch.id, ...counts });
  });

  app.get("/api/import/batches/:id/errors", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid batch id" });
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const rows = db.prepare(`
      SELECT row_number AS rowNumber, data, errors
      FROM import_rows
      WHERE batch_id = ? AND preview_status = 'error'
      ORDER BY row_number
    `).all(params.data.id) as Array<{ rowNumber: number; data: string; errors: string }>;
    const report = [
      "row_number,data,errors",
      ...rows.map((row) =>
        `${row.rowNumber},"${row.data.replace(/"/g, '""')}","${row.errors.replace(/"/g, '""')}"`,
      ),
    ].join("\n");
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="NHEC-import-${params.data.id}-errors.csv"`);
    return reply.send(report);
  });
}
