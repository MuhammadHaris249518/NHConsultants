import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";
import { passportValidity, issuedDocumentValidity } from "@nhec/shared";
import { listStudents } from "../students/repository.js";

export function registerDashboardRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get("/api/dashboard", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const levelRows = db.prepare(`
      SELECT level, COUNT(*) AS count
      FROM students
      WHERE deleted_at IS NULL
      GROUP BY level
    `).all() as Array<{ level: string; count: number }>;
    const statusRows = db.prepare(`
      SELECT status, COUNT(*) AS count
      FROM students
      WHERE deleted_at IS NULL
      GROUP BY status
    `).all() as Array<{ status: string; count: number }>;
    const incomplete = db.prepare(`
      SELECT COUNT(*) AS count
      FROM students
      WHERE deleted_at IS NULL AND status != 'Complete'
    `).get() as { count: number };
    const deadlineRows = db.prepare(`
      SELECT a.id, a.student_id AS studentId, a.university, a.program,
             a.deadline, s.ref_no AS refNo
      FROM applications a
      JOIN students s ON s.id = a.student_id
      WHERE a.deleted_at IS NULL
        AND a.deadline IS NOT NULL
        AND a.deadline >= date('now')
        AND a.status != 'Acceptance Letter Received'
      ORDER BY a.deadline
      LIMIT 20
    `).all();
    const now = new Date();
    const expiring: Array<{ id: number; type: string; studentId: number; validity: "expiring" | "invalid" }> = [];
    const documents = db.prepare(`
      SELECT id, student_id AS studentId, type, issued_at AS issuedAt, expires_at AS expiresAt
      FROM documents
      WHERE deleted_at IS NULL AND internal_only = 0
    `).all() as Array<{
      id: number;
      studentId: number;
      type: string;
      issuedAt: string | null;
      expiresAt: string | null;
    }>;
    for (const document of documents) {
      let result;
      if (document.type === "passport" && document.expiresAt) {
        result = passportValidity(document.expiresAt, now);
      } else if (["police_character", "medical_report"].includes(document.type) && document.issuedAt) {
        result = issuedDocumentValidity(document.issuedAt, now);
      }
      if (result && (result.status === "expiring" || result.status === "invalid")) {
        expiring.push({ id: document.id, type: document.type, studentId: document.studentId, validity: result.status });
      }
    }
    return reply.send({
      studentsByLevel: levelRows,
      studentsByStatus: statusRows,
      incomplete: incomplete.count,
      expiringDocuments: expiring,
      upcomingDeadlines: deadlineRows,
      totalStudents: listStudents(db).length,
    });
  });
}
