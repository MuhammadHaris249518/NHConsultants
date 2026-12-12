import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { normalizePhone } from "@nhec/shared";
import type { AppDatabase } from "../../db/connection.js";
import type { AppConfig } from "../../config/config.js";
import fs from "node:fs";
import path from "node:path";
import { getSessionUser } from "../auth/auth.js";
import { writeAudit } from "../../utils/audit.js";
import {
  createStudent,
  getStudent,
  listStudents,
  softDeleteStudent,
  updateStudent,
  type StudentRow,
} from "./repository.js";
import { safeFolderName, writeProfileMirror } from "../files/storage.js";

interface StudentRoutesOptions {
  config: AppConfig;
}

function mirrorStudent(options: StudentRoutesOptions, student: StudentRow): void {
  const year = student.refNo.slice(4, 8);
  const name = typeof student.data.full_name === "string"
    ? safeFolderName(student.data.full_name.replace(/\s+/g, "_"))
    : "Student";
  const studentDir = path.join(options.config.dataDir, "students", year, `${student.refNo}_${name}`);
  fs.mkdirSync(studentDir, { recursive: true });
  writeProfileMirror(studentDir, student);
}

const levelSchema = z.enum(["bachelor_diploma", "master_phd"]);
const createSchema = z.object({
  level: levelSchema,
  intake: z.string().nullable().optional(),
  assignedMember: z.number().int().positive().nullable().optional(),
  status: z.string().default("New"),
  data: z.record(z.string(), z.unknown()).default({}),
  draft: z.boolean().optional(),
});
const updateSchema = z.object({
  version: z.number().int().positive(),
  level: levelSchema.optional(),
  intake: z.string().nullable().optional(),
  assignedMember: z.number().int().positive().nullable().optional(),
  status: z.string().optional(),
  data: z.record(z.string(), z.unknown()),
});

function currentUser(db: AppDatabase, request: { cookies: Record<string, string | undefined>; ip: string }): number | undefined {
  const sessionId = request.cookies.nhec_session;
  return sessionId ? getSessionUser(db, sessionId)?.id : undefined;
}

export function registerStudentRoutes(app: FastifyInstance, db: AppDatabase, options: StudentRoutesOptions): void {
  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/students")) {
      return;
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
  });

  app.get("/api/students", async () => ({ students: listStudents(db) }));

  app.post("/api/students", async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid student details" });
    }
    const data = { ...parsed.data.data };
    if (typeof data.phone === "string") {
      data.phone = normalizePhone(data.phone);
    }
    if (typeof data.whatsapp === "string") {
      data.whatsapp = normalizePhone(data.whatsapp);
    }
    const student = createStudent(db, {
      level: parsed.data.level,
      intake: parsed.data.intake ?? null,
      assignedMember: parsed.data.assignedMember ?? null,
      status: parsed.data.status,
      data,
    });
    writeAudit(db, {
      userId: currentUser(db, request),
      action: "create",
      entityType: "student",
      entityId: String(student.id),
      newValue: student,
      ipAddress: request.ip,
    });
    mirrorStudent(options, student);
    return reply.code(201).send({ student });
  });

  app.get("/api/students/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const student = getStudent(db, params.data.id);
    if (!student || student.deletedAt) {
      return reply.code(404).send({ error: "Student not found" });
    }
    return reply.send({ student });
  });

  app.put("/api/students/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid student update" });
    }
    const data = { ...parsed.data.data };
    if (typeof data.phone === "string") {
      data.phone = normalizePhone(data.phone);
    }
    if (typeof data.whatsapp === "string") {
      data.whatsapp = normalizePhone(data.whatsapp);
    }
    const before = getStudent(db, params.data.id);
    if (!before || before.deletedAt) {
      return reply.code(404).send({ error: "Student not found" });
    }
    const updateInput = {
      data,
      ...(parsed.data.level !== undefined ? { level: parsed.data.level } : {}),
      ...(parsed.data.intake !== undefined ? { intake: parsed.data.intake } : {}),
      ...(parsed.data.assignedMember !== undefined ? { assignedMember: parsed.data.assignedMember } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    };
    const result = updateStudent(db, params.data.id, parsed.data.version, updateInput);
    if (result.conflict) {
      return reply.code(409).send({
        error: "Student changed in another browser",
        current: result.current,
      });
    }
    writeAudit(db, {
      userId: currentUser(db, request),
      action: "update",
      entityType: "student",
      entityId: String(result.current.id),
      oldValue: before,
      newValue: result.current,
      ipAddress: request.ip,
    });
    mirrorStudent(options, result.current);
    return reply.send({ student: result.current });
  });

  app.delete("/api/students/:id", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const before = getStudent(db, params.data.id);
    if (!before) {
      return reply.code(404).send({ error: "Student not found" });
    }
    const deleted = softDeleteStudent(db, params.data.id);
    if (!deleted) {
      return reply.code(404).send({ error: "Student not found" });
    }
    writeAudit(db, {
      userId: currentUser(db, request),
      action: "soft_delete",
      entityType: "student",
      entityId: String(params.data.id),
      oldValue: before,
      newValue: { deletedAt: true },
      ipAddress: request.ip,
    });
    return reply.send({ ok: true });
  });

  app.get("/api/students/:id/duplicates", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const student = getStudent(db, params.data.id);
    if (!student) {
      return reply.code(404).send({ error: "Student not found" });
    }
    const values = ["phone", "cnic", "passport", "email"]
      .map((key) => student.data[key])
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    const matches = listStudents(db).filter((candidate) =>
      candidate.id !== student.id &&
      values.some((value) => Object.values(candidate.data).includes(value)),
    );
    return reply.send({ matches: matches.map((candidate) => ({
      id: candidate.id,
      refNo: candidate.refNo,
      fullName: candidate.data.full_name,
    })) });
  });
}
