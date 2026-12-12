import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { documentTypes } from "@nhec/shared";
import type { AppConfig } from "../../config/config.js";
import type { AppDatabase } from "../../db/connection.js";
import { getStudent } from "../students/repository.js";
import { getSessionUser } from "../auth/auth.js";
import { writeAudit } from "../../utils/audit.js";
import {
  atomicMove,
  safeFileName,
  safeFolderName,
  streamToTemp,
  writeProfileMirror,
} from "../files/storage.js";
import { createDocument, getDocument, listDocuments, replaceDocument } from "./repository.js";

interface DocumentRoutesOptions {
  config: AppConfig;
}

export function registerDocumentRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  options: DocumentRoutesOptions,
): void {

  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/documents")) {
      return;
    }
    const sessionId = request.cookies.nhec_session;
    if (!sessionId || !getSessionUser(db, sessionId)) {
      return reply.code(401).send({ error: "Authentication required" });
    }
  });

  app.get("/api/documents/types", async () => ({
    types: documentTypes,
  }));

  app.get("/api/students/:studentId/documents", async (request, reply) => {
    const params = z.object({ studentId: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const student = getStudent(db, params.data.studentId);
    if (!student) {
      return reply.code(404).send({ error: "Student not found" });
    }
    const documents = listDocuments(db, student.id);
    const checklist = documentTypes.map((type) => ({
      key: type.key,
      label: type.label,
      required: type.required,
      internalOnly: type.internalOnly,
      validityKind: type.validityKind,
      received: documents.some((document) => document.type === type.key && document.status === "received"),
      documents: documents.filter((document) => document.type === type.key),
    }));
    return reply.send({ documents, checklist });
  });

  app.post("/api/students/:studentId/documents", async (request, reply) => {
    const params = z.object({ studentId: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid student id" });
    }
    const student = getStudent(db, params.data.studentId);
    if (!student) {
      return reply.code(404).send({ error: "Student not found" });
    }
    if (!request.isMultipart()) {
      return reply.code(400).send({ error: "Multipart file upload required" });
    }

    let type = "untagged";
    let replaceId: number | undefined;
    let originalName = "document";
    let stored: Awaited<ReturnType<typeof streamToTemp>> | null = null;
    const tmpDir = path.join(options.config.dataDir, "_tmp");

    for await (const part of request.parts()) {
      if (part.type === "field" && part.fieldname === "type") {
        type = String(part.value);
      } else if (part.type === "field" && part.fieldname === "replaceId") {
        const parsed = Number(part.value);
        replaceId = Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
      } else if (part.type === "file") {
        originalName = part.filename;
        try {
          stored = await streamToTemp(part.file, tmpDir, part.filename, 2 * 1024 * 1024 * 1024);
        } catch (error) {
          return reply.code(400).send({
            error: error instanceof Error ? error.message : "Upload rejected",
          });
        }
      }
    }
    if (!stored) {
      return reply.code(400).send({ error: "No file supplied" });
    }

    const docType = documentTypes.find((item) => item.key === type);
    const internalOnly = docType?.internalOnly ?? false;
    const year = Number(student.refNo.slice(4, 8));
    const name = typeof student.data.full_name === "string" && student.data.full_name
      ? safeFolderName(student.data.full_name.replace(/\s+/g, "_"))
      : "Student";
    const studentDir = path.join(
      options.config.dataDir,
      "students",
      String(year),
      `${student.refNo}_${name}`,
    );
    fs.mkdirSync(path.join(studentDir, internalOnly ? "Internal" : ""), { recursive: true });

    const safeName = safeFileName(originalName);
    const extension = path.extname(safeName);
    const base = extension ? safeName.slice(0, -extension.length) : safeName;
    let storedName = safeName;
    let destination = path.join(studentDir, storedName);

    const existing = replaceId ? getDocument(db, replaceId) : null;
    if (existing) {
      const version = existing.version + 1;
      storedName = `${base}_v${version}${extension}`;
      destination = path.join(studentDir, storedName);
    }

    let destinationCounter = 2;
    while (fs.existsSync(destination)) {
      storedName = `${base}_v${destinationCounter}${extension}`;
      destination = path.join(studentDir, storedName);
      destinationCounter += 1;
    }

    try {
      atomicMove(stored.tempPath, destination);
      const relativePath = path.relative(options.config.dataDir, destination).replace(/\\/g, "/");
      let document;
      if (existing) {
        document = replaceDocument(db, existing.id, {
          originalName: safeName,
          storedName,
          relativePath,
          sha256: stored.sha256,
          size: stored.size,
          mimeType: stored.mimeType,
        });
      } else {
        document = createDocument(db, {
          studentId: student.id,
          type,
          originalName: safeName,
          storedName,
          relativePath,
          sha256: stored.sha256,
          size: stored.size,
          mimeType: stored.mimeType,
          internalOnly,
        });
      }
      writeProfileMirror(studentDir, {
        refNo: student.refNo,
        level: student.level,
        data: student.data,
      });
      const sessionId = request.cookies.nhec_session;
      const actor = sessionId ? getSessionUser(db, sessionId) : null;
      writeAudit(db, {
        userId: actor?.id,
        action: existing ? "replace" : "upload",
        entityType: "document",
        entityId: String(document.id),
        newValue: { type, originalName: safeName, sha256: stored.sha256, size: stored.size },
        ipAddress: request.ip,
      });
      return reply.code(existing ? 200 : 201).send({ document });
    } catch (error) {
      if (fs.existsSync(destination)) {
        fs.rmSync(destination, { force: true });
      }
      throw error;
    }
  });

  app.get("/api/documents/:id/content", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid document id" });
    }
    const document = getDocument(db, params.data.id);
    if (!document) {
      return reply.code(404).send({ error: "Document not found" });
    }
    const absolutePath = path.resolve(options.config.dataDir, document.relativePath);
    const studentsRoot = path.resolve(options.config.dataDir, "students");
    if (absolutePath !== studentsRoot && !absolutePath.startsWith(`${studentsRoot}${path.sep}`)) {
      return reply.code(400).send({ error: "Invalid document path" });
    }
    if (!fs.existsSync(absolutePath)) {
      return reply.code(404).send({ error: "File not found" });
    }
    const stat = fs.statSync(absolutePath);
    const mime = document.mimeType ?? "application/octet-stream";
    reply.header("Accept-Ranges", "bytes");
    reply.header("Content-Type", mime);
    reply.header("Content-Disposition", `inline; filename="${document.originalName.replace(/["\r\n]/g, "_")}"`);

    const range = request.headers.range;
    if (!range) {
      reply.header("Content-Length", stat.size);
      return reply.send(fs.createReadStream(absolutePath));
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      return reply.code(416).send({ error: "Invalid Range" });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      reply.header("Content-Range", `bytes */${stat.size}`);
      return reply.code(416).send({ error: "Range not satisfiable" });
    }
    reply.code(206);
    reply.header("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    reply.header("Content-Length", end - start + 1);
    return reply.send(fs.createReadStream(absolutePath, { start, end }));
  });
}
