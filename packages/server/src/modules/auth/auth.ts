import argon2 from "argon2";
import crypto from "node:crypto";
import type { AppDatabase } from "../../db/connection.js";
import { writeAudit } from "../../utils/audit.js";

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "member";
}

export interface SessionUser extends AuthUser {
  sessionId: string;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return argon2.verify(passwordHash, password);
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function createSession(
  db: AppDatabase,
  user: AuthUser,
  ipAddress: string,
): Promise<string> {
  const sessionId = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO sessions (id, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(sessionId, user.id, expiresAt);
  writeAudit(db, {
    userId: user.id,
    action: "login",
    entityType: "session",
    entityId: sessionId,
    ipAddress,
  });
  return sessionId;
}

export function getSessionUser(db: AppDatabase, sessionId: string): SessionUser | null {
  const row = db.prepare(`
    SELECT u.id, u.username, u.display_name AS displayName, u.role, s.id AS sessionId, s.expires_at AS expiresAt
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id = ? AND u.active = 1
  `).get(sessionId) as
    | { id: number; username: string; displayName: string; role: "admin" | "member"; sessionId: string; expiresAt: string }
    | undefined;

  if (!row || new Date(row.expiresAt).getTime() <= Date.now()) {
    if (row) {
      db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    }
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    role: row.role,
    sessionId: row.sessionId,
  };
}

export function destroySession(db: AppDatabase, sessionId: string, userId: number, ipAddress: string): void {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
  writeAudit(db, {
    userId,
    action: "logout",
    entityType: "session",
    entityId: sessionId,
    ipAddress,
  });
}
