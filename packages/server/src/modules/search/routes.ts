import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { listStudents } from "../students/repository.js";

export function registerSearchRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/search", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const query = z.object({
      q: z.string().trim().max(200).optional().default(""),
      level: z.enum(["bachelor_diploma", "master_phd"]).optional(),
      status: z.string().optional(),
      incomplete: z.enum(["true", "false"]).optional(),
    }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid search filters" });

    db.prepare("DELETE FROM student_search").run();
    for (const student of listStudents(db)) {
      const universities = db.prepare(`
        SELECT university FROM applications
        WHERE student_id = ? AND deleted_at IS NULL
      `).all(student.id) as Array<{ university: string }>;
      const insert = db.prepare(`
        INSERT INTO student_search (
          student_id, name, phone, cnic, passport, email, university, applications
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '')
      `);
      insert.run(
        student.id,
        String(student.data.full_name ?? ""),
        String(student.data.phone ?? ""),
        String(student.data.cnic ?? ""),
        String(student.data.passport ?? ""),
        String(student.data.email ?? ""),
        universities.map((row) => row.university).join(" "),
      );
    }

    const conditions: string[] = ["1 = 1"];
    const params: Array<string | number> = [];
    if (query.data.q) {
      const term = query.data.q.replace(/"/g, "").trim();
      if (term) {
        conditions.push(`student_search MATCH ?`);
        params.push(`"${term.replace(/"/g, "")}"`);
      }
    }
    if (query.data.level) {
      conditions.push("s.level = ?");
      params.push(query.data.level);
    }
    if (query.data.status) {
      conditions.push("s.status = ?");
      params.push(query.data.status);
    }
    if (query.data.incomplete === "true") {
      conditions.push("s.status != 'Complete'");
    }

    let rows: Array<Record<string, unknown>>;
    if (query.data.q) {
      rows = db.prepare(`
        SELECT s.*, ss.student_id
        FROM student_search ss
        JOIN students s ON s.id = ss.student_id
        WHERE ${conditions.join(" AND ")} AND s.deleted_at IS NULL
        LIMIT 500
      `).all(...params) as Array<Record<string, unknown>>;
      if (rows.length === 0) {
        const fallbackConditions: string[] = ["s.deleted_at IS NULL"];
        const fallbackParams: Array<string | number> = [];
        fallbackConditions.push("(s.data LIKE ? OR EXISTS (SELECT 1 FROM applications a WHERE a.student_id = s.id AND a.university LIKE ?))");
        fallbackParams.push(`%${query.data.q}%`, `%${query.data.q}%`);
        if (query.data.level) {
          fallbackConditions.push("s.level = ?");
          fallbackParams.push(query.data.level);
        }
        if (query.data.status) {
          fallbackConditions.push("s.status = ?");
          fallbackParams.push(query.data.status);
        }
        if (query.data.incomplete === "true") {
          fallbackConditions.push("s.status != 'Complete'");
        }
        rows = db.prepare(`
          SELECT s.*
          FROM students s
          WHERE ${fallbackConditions.join(" AND ")}
          ORDER BY s.created_at DESC
          LIMIT 500
        `).all(...fallbackParams) as Array<Record<string, unknown>>;
      }
    } else {
      rows = db.prepare(`
        SELECT s.*
        FROM students s
        WHERE s.deleted_at IS NULL
        ${query.data.level ? "AND s.level = ?" : ""}
        ${query.data.status ? "AND s.status = ?" : ""}
        ${query.data.incomplete === "true" ? "AND s.status != 'Complete'" : ""}
        ORDER BY s.created_at DESC
        LIMIT 500
      `).all(...params) as Array<Record<string, unknown>>;
    }
    return reply.send({
      students: rows.map((row) => {
        const data = typeof row.data === "string" ? JSON.parse(row.data) as Record<string, unknown> : {};
        return {
          id: row.id,
          refNo: row.ref_no,
          level: row.level,
          status: row.status,
          data,
        };
      }),
    });
  });
}
