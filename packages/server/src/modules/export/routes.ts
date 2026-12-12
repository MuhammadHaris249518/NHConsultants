import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { AppConfig } from "../../config/config.js";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { listStudents } from "../students/repository.js";
import { listDocuments } from "../documents/repository.js";
import { writeAudit } from "../../utils/audit.js";

export function registerExportRoutes(app: FastifyInstance, db: AppDatabase, config: AppConfig): void {
  app.post("/api/export/zip", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const body = z.object({
      studentIds: z.array(z.number().int().positive()).optional(),
      includeInternal: z.boolean().default(false),
      scope: z.enum(["single", "selected", "all"]).default("all"),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid export options" });

    const all = listStudents(db);
    const selected = body.data.scope === "all"
      ? all
      : all.filter((student) => body.data.studentIds?.includes(student.id));
    if (selected.length === 0) return reply.code(400).send({ error: "No students selected" });

    const zip = new JSZip();
    for (const student of selected) {
      const folderName = `${student.refNo}_${typeof student.data.full_name === "string"
        ? student.data.full_name.replace(/\s+/g, "_")
        : "Student"}`;
      zip.folder(folderName)?.file("summary.txt", [
        "NHEC Student Summary",
        `Reference: ${student.refNo}`,
        `Level: ${student.level}`,
        `Status: ${student.status}`,
        ...Object.entries(student.data)
          .filter(([key]) => key !== "bank_statement" || body.data.includeInternal)
          .map(([key, value]) => `${key}: ${String(value)}`),
      ].join("\n"));

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Student");
      sheet.addRow(["Field", "Value"]);
      for (const [key, value] of Object.entries(student.data)) {
        if (key === "bank_statement" && !body.data.includeInternal) continue;
        sheet.addRow([key, String(value)]);
      }
      const excelBytes = await workbook.xlsx.writeBuffer();
      zip.folder(folderName)?.file("student.xlsx", Buffer.from(excelBytes));

      for (const document of listDocuments(db, student.id)) {
        if (document.internalOnly && !body.data.includeInternal) continue;
        const absolute = path.resolve(config.dataDir, document.relativePath);
        const studentRoot = path.resolve(config.dataDir, "students");
        if (!absolute.startsWith(`${studentRoot}${path.sep}`) || !fs.existsSync(absolute)) continue;
        zip.folder(folderName)?.folder("documents")?.file(document.originalName, fs.readFileSync(absolute));
      }
    }

    const studentsWorkbook = new ExcelJS.Workbook();
    const studentsSheet = studentsWorkbook.addWorksheet("Students");
    studentsSheet.addRow(["Ref", "Name", "Level", "Status", "Phone", "Email"]);
    for (const student of selected) {
      studentsSheet.addRow([
        student.refNo,
        student.data.full_name ?? "",
        student.level,
        student.status,
        student.data.phone ?? "",
        student.data.email ?? "",
      ]);
    }
    zip.file("students.xlsx", Buffer.from(await studentsWorkbook.xlsx.writeBuffer()));

    const applicationsWorkbook = new ExcelJS.Workbook();
    const applicationsSheet = applicationsWorkbook.addWorksheet("Applications");
    applicationsSheet.addRow(["Ref", "University", "Program", "Field", "Status", "Fee", "Remarks", "Deadline"]);
    for (const student of selected) {
      const rows = db.prepare(`
        SELECT university, program, field_of_study AS fieldOfStudy, status, fee, remarks, deadline
        FROM applications
        WHERE student_id = ? AND deleted_at IS NULL
      `).all(student.id) as Array<Record<string, unknown>>;
      for (const row of rows) {
        applicationsSheet.addRow([
          student.refNo, row.university, row.program, row.fieldOfStudy,
          row.status, row.fee, row.remarks, row.deadline,
        ]);
      }
    }
    zip.file("applications.xlsx", Buffer.from(await applicationsWorkbook.xlsx.writeBuffer()));

    db.prepare(`
      INSERT INTO exports_log(created_by, scope, include_internal, format, student_count)
      VALUES (?, ?, ?, 'zip_excel', ?)
    `).run(user.id, body.data.scope, body.data.includeInternal ? 1 : 0, selected.length);
    writeAudit(db, {
      userId: user.id,
      action: "export",
      entityType: "export",
      newValue: { scope: body.data.scope, includeInternal: body.data.includeInternal, studentCount: selected.length },
    });

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    reply.header("Content-Type", "application/zip");
    reply.header("Content-Disposition", `attachment; filename="NHEC-export-${new Date().toISOString().slice(0, 10)}.zip"`);
    return reply.send(zipBuffer);
  });

  app.get("/api/export/applications.xlsx", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Applications");
    sheet.addRow(["Ref", "University", "Program", "Field", "Status", "Fee", "Remarks", "Deadline"]);
    for (const student of listStudents(db)) {
      const rows = db.prepare(`
        SELECT university, program, field_of_study AS fieldOfStudy, status, fee, remarks, deadline
        FROM applications
        WHERE student_id = ? AND deleted_at IS NULL
      `).all(student.id) as Array<Record<string, unknown>>;
      for (const row of rows) {
        sheet.addRow([
          student.refNo, row.university, row.program, row.fieldOfStudy,
          row.status, row.fee, row.remarks, row.deadline,
        ]);
      }
    }
    const bytes = await workbook.xlsx.writeBuffer();
    reply.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    reply.header("Content-Disposition", 'attachment; filename="NHEC-applications.xlsx"');
    return reply.send(Buffer.from(bytes));
  });
}
