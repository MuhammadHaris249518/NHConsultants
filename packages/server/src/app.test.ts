import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import type { AppConfig } from "./config/config.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";

describe("server app", () => {
  it("returns a healthy response", async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-web-"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-data-")),
      backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-")),
      logLevel: "info",
    };
    const db = openDatabase(config.dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const app = buildApp({ config, webDir, logger: () => undefined, db });

    const response = await app.inject({
      method: "GET",
      url: "/api/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, service: "nhec-system" });
    await app.close();
    db.close();
  });

  it("requires first-run setup and creates the initial admin", async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-web-"));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-data-"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-")),
      logLevel: "info",
    };
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const app = buildApp({ config, webDir, logger: () => undefined, db });

    const status = await app.inject({ method: "GET", url: "/api/setup/status" });
    expect(status.json()).toEqual({ setupRequired: true });

    const setup = await app.inject({
      method: "POST",
      url: "/api/setup",
      payload: {
        username: "admin",
        displayName: "System Administrator",
        password: "A-strong-password-123",
      },
    });
    expect(setup.statusCode).toBe(201);
    expect(setup.cookies.some((cookie) => cookie.name === "nhec_session")).toBe(true);

    const secondSetup = await app.inject({
      method: "POST",
      url: "/api/setup",
      payload: {
        username: "other",
        displayName: "Other Admin",
        password: "A-strong-password-456",
      },
    });
    expect(secondSetup.statusCode).toBe(403);

    await app.close();
    db.close();
  });

  it("rejects wrong passwords and prevents members from opening admin routes", async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-web-"));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-data-"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-")),
      logLevel: "info",
    };
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const app = buildApp({ config, webDir, logger: () => undefined, db });

    const setup = await app.inject({
      method: "POST",
      url: "/api/setup",
      payload: {
        username: "admin",
        displayName: "System Administrator",
        password: "A-strong-password-123",
      },
    });
    const adminCookie = setup.cookies.find((cookie) => cookie.name === "nhec_session");
    expect(adminCookie).toBeDefined();
    const cookieHeader = `${adminCookie?.name}=${adminCookie?.value}`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { username: "admin", password: "Wrong-password-123" },
      });
      expect(wrong.statusCode).toBe(401);
    }
    const blocked = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "A-strong-password-123" },
    });
    expect(blocked.statusCode).toBe(429);

    const createMember = await app.inject({
      method: "POST",
      url: "/api/users",
      headers: { cookie: cookieHeader },
      payload: {
        username: "member",
        displayName: "Staff Member",
        password: "Member-password-123",
        role: "member",
      },
    });
    expect(createMember.statusCode).toBe(201);

    const memberLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "member", password: "Member-password-123" },
    });
    expect(memberLogin.statusCode).toBe(200);
    const memberCookie = memberLogin.cookies.find((cookie) => cookie.name === "nhec_session");
    expect(memberCookie).toBeDefined();

    const memberAdminPage = await app.inject({
      method: "GET",
      url: "/api/users",
      headers: { cookie: `${memberCookie?.name}=${memberCookie?.value}` },
    });
    expect(memberAdminPage.statusCode).toBe(403);

    await app.close();
    db.close();
  });

  it("creates students and returns optimistic-lock conflicts", async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-web-"));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-data-"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-")),
      logLevel: "info",
    };
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const app = buildApp({ config, webDir, logger: () => undefined, db });

    const setup = await app.inject({
      method: "POST",
      url: "/api/setup",
      payload: {
        username: "admin",
        displayName: "System Administrator",
        password: "A-strong-password-123",
      },
    });
    const cookie = setup.cookies.find((item) => item.name === "nhec_session");
    const headers = { cookie: `${cookie?.name}=${cookie?.value}` };

    const created = await app.inject({
      method: "POST",
      url: "/api/students",
      headers,
      payload: {
        level: "bachelor_diploma",
        data: {
          full_name: "Test Student",
          phone: "0300 1234567",
          cnic: "12345-1234567-1",
        },
      },
    });
    expect(created.statusCode).toBe(201);
    const student = created.json().student as { id: number; refNo: string; version: number; data: Record<string, unknown> };
    expect(student.refNo).toMatch(/^STU-\d{4}-001$/);
    expect(student.data.phone).toBe("+923001234567");

    const updated = await app.inject({
      method: "PUT",
      url: `/api/students/${student.id}`,
      headers,
      payload: {
        version: student.version,
        data: { full_name: "Updated Student", phone: "03001234567" },
      },
    });
    expect(updated.statusCode).toBe(200);

    const conflict = await app.inject({
      method: "PUT",
      url: `/api/students/${student.id}`,
      headers,
      payload: {
        version: student.version,
        data: { full_name: "Stale Browser" },
      },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current.version).toBe(2);

    await app.close();
    db.close();
  });

  it("creates applications and requires reasons for rejected updates", async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-web-"));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nhec-data-"));
    const config: AppConfig = {
      host: "127.0.0.1",
      port: 4780,
      dataDir,
      backupDir: fs.mkdtempSync(path.join(os.tmpdir(), "nhec-backup-")),
      logLevel: "info",
    };
    const db = openDatabase(dataDir);
    runMigrations(db, path.resolve("src/db/migrations"));
    const app = buildApp({ config, webDir, logger: () => undefined, db });

    const setup = await app.inject({
      method: "POST",
      url: "/api/setup",
      payload: {
        username: "admin",
        displayName: "System Administrator",
        password: "A-strong-password-123",
      },
    });
    const cookie = setup.cookies.find((item) => item.name === "nhec_session");
    const headers = { cookie: `${cookie?.name}=${cookie?.value}` };

    const student = await app.inject({
      method: "POST",
      url: "/api/students",
      headers,
      payload: {
        level: "master_phd",
        data: { full_name: "Application Test", phone: "03001234567" },
      },
    });
    const studentId = student.json().student.id as number;

    const application = await app.inject({
      method: "POST",
      url: "/api/applications",
      headers,
      payload: {
        studentId,
        university: "Test University",
        program: "MPhil",
        fieldOfStudy: "Computer Science",
        status: "Pending",
        deadline: "2027-01-15",
      },
    });
    expect(application.statusCode).toBe(201);
    const applicationId = application.json().application.id as number;

    const missingReason = await app.inject({
      method: "POST",
      url: `/api/applications/${applicationId}/status-updates`,
      headers,
      payload: { status: "Rejected", remarks: "No reason supplied" },
    });
    expect(missingReason.statusCode).toBe(400);

    const withReason = await app.inject({
      method: "POST",
      url: `/api/applications/${applicationId}/status-updates`,
      headers,
      payload: { status: "Rejected", reason: "Academic requirements not met" },
    });
    expect(withReason.statusCode).toBe(201);

    const detail = await app.inject({
      method: "GET",
      url: `/api/applications/${applicationId}`,
      headers,
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().timeline[0].status).toBe("Rejected");

    await app.close();
    db.close();
  });
});
