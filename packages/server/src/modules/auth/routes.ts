import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../../db/connection.js";
import { createSession, destroySession, getSessionUser, normalizeUsername, verifyPassword } from "./auth.js";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(256),
});

export function registerAuthRoutes(app: FastifyInstance, db: AppDatabase): void {
  const attempts = new Map<string, { count: number; blockedUntil: number }>();

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Username and password are required" });
    }

    const username = normalizeUsername(parsed.data.username);
    const attemptKey = `${request.ip}:${username}`;
    const attempt = attempts.get(attemptKey);
    if (attempt && attempt.blockedUntil > Date.now()) {
      return reply.code(429).send({ error: "Too many login attempts. Try again later." });
    }
    const row = db.prepare(`
      SELECT id, username, display_name AS displayName, password_hash AS passwordHash, role, active
      FROM users
      WHERE username = ?
    `).get(username) as
      | { id: number; username: string; displayName: string; passwordHash: string; role: "admin" | "member"; active: number }
      | undefined;

    if (!row || row.active !== 1 || !(await verifyPassword(row.passwordHash, parsed.data.password))) {
      const next = attempts.get(attemptKey);
      const count = (next?.count ?? 0) + 1;
      attempts.set(attemptKey, {
        count,
        blockedUntil: count >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
      });
      return reply.code(401).send({ error: "Invalid username or password" });
    }
    attempts.delete(attemptKey);

    const sessionId = await createSession(db, {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      role: row.role,
    }, request.ip);

    reply.setCookie("nhec_session", sessionId, {
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return reply.send({
      user: {
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        role: row.role,
      },
    });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    if (sessionId) {
      const user = getSessionUser(db, sessionId);
      if (user) {
        destroySession(db, sessionId, user.id, request.ip);
      }
    }
    reply.clearCookie("nhec_session", { path: "/" });
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", async (request, reply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    return reply.send({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
    });
  });
}
