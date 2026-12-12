import fastifyStatic from "@fastify/static";
import fastifyCookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config/config.js";
import type { AppDatabase } from "./db/connection.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { registerSetupRoutes } from "./modules/setup/routes.js";
import { registerUserRoutes } from "./modules/users/routes.js";
import { registerStudentRoutes } from "./modules/students/routes.js";
import { registerDocumentRoutes } from "./modules/documents/routes.js";
import { registerSseRoutes, SseHub } from "./modules/realtime/sse.js";
import { registerApplicationRoutes } from "./modules/applications/routes.js";
import { registerImporterRoutes } from "./modules/importer/routes.js";
import { registerTemplateRoutes } from "./modules/templates/routes.js";
import { registerMessageRoutes } from "./modules/messages/routes.js";
import { registerSearchRoutes } from "./modules/search/routes.js";
import { registerDashboardRoutes } from "./modules/dashboard/routes.js";
import { registerExportRoutes } from "./modules/export/routes.js";
import { registerBackupRoutes } from "./modules/backup/routes.js";
import { createBackup } from "./modules/backup/backup.js";

export interface BuildAppOptions {
  config: AppConfig;
  webDir: string;
  logger: (level: string, message: string) => void;
  db: AppDatabase;
  sseHub?: SseHub;
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: false,
    trustProxy: false,
  });

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
    return payload;
  });

  app.register(fastifyCookie);
  app.register(multipart, {
    limits: {
      fileSize: 2 * 1024 * 1024 * 1024,
      files: 12,
    },
  });

  app.addHook("onRequest", async (request) => {
    options.logger("info", `${request.method} ${request.url}`);
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
      const today = new Date().toISOString().slice(0, 10);
      const setting = options.db.prepare("SELECT value FROM settings WHERE key = 'last_write_backup_date'")
        .get() as { value: string } | undefined;
      if (!setting || setting.value !== today) {
        createBackup(options.db, options.config, "first_write_of_day");
        options.db.prepare(`
          INSERT INTO settings(key, value, updated_at)
          VALUES ('last_write_backup_date', ?, CURRENT_TIMESTAMP)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `).run(today);
      }
    }
  });

  app.get("/api/health", async () => ({
    ok: true,
    service: "nhec-system",
    version: "1.0.0",
  }));

  registerSetupRoutes(app, options.db);
  registerAuthRoutes(app, options.db);
  registerUserRoutes(app, options.db);
  registerStudentRoutes(app, options.db, { config: options.config });
  registerDocumentRoutes(app, options.db, { config: options.config });
  registerApplicationRoutes(app, options.db, {
    config: options.config,
    ...(options.sseHub ? { sseHub: options.sseHub } : {}),
  });
  registerImporterRoutes(app, options.db);
  registerTemplateRoutes(app, options.db);
  registerMessageRoutes(app, options.db);
  registerSearchRoutes(app, options.db);
  registerDashboardRoutes(app, options.db);
  registerExportRoutes(app, options.db, options.config);
  registerBackupRoutes(app, options.db, options.config);
  if (options.sseHub) {
    registerSseRoutes(app, options.db, options.sseHub);
  }

  if (fs.existsSync(options.webDir)) {
    app.register(fastifyStatic, {
      root: path.resolve(options.webDir),
      index: ["index.html"],
    });
  }

  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Not Found" });
    }
    const indexPath = path.join(options.webDir, "index.html");
    if (fs.existsSync(indexPath)) {
      return reply.type("text/html").send(fs.readFileSync(indexPath));
    }
    return reply.code(404).send({ error: "Web build not found" });
  });

  app.setErrorHandler(async (error: unknown, request, reply) => {
    const knownError = error instanceof Error ? error : new Error("Unknown server error");
    const statusCode = typeof (error as { statusCode?: unknown }).statusCode === "number"
      ? (error as { statusCode: number }).statusCode
      : 500;
    options.logger("error", `${request.method} ${request.url}: ${knownError.message}`);
    return reply.code(statusCode).send({
      error: statusCode < 500 ? knownError.message : "Internal Server Error",
    });
  });

  return app;
}
