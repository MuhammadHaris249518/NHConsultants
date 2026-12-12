import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppDatabase } from "../../db/connection.js";
import { getSessionUser } from "../auth/auth.js";

export interface SseEvent {
  id: number;
  event: string;
  data: unknown;
}

export class SseHub {
  private readonly clients = new Set<{ reply: FastifyReply; close: () => void }>();

  publish(event: SseEvent): void {
    const payload = `id: ${event.id}\nevent: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
    for (const client of this.clients) {
      try {
        client.reply.raw.write(payload);
      } catch {
        client.close();
        this.clients.delete(client);
      }
    }
  }

  register(reply: FastifyReply, close: () => void): void {
    const client = { reply, close };
    this.clients.add(client);
  }

  unregister(reply: FastifyReply): void {
    for (const client of this.clients) {
      if (client.reply === reply) {
        this.clients.delete(client);
      }
    }
  }

  get size(): number {
    return this.clients.size;
  }
}

export function registerSseRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: SseHub,
): void {
  app.get("/api/events", async (request: FastifyRequest, reply: FastifyReply) => {
    const sessionId = request.cookies.nhec_session;
    const user = sessionId ? getSessionUser(db, sessionId) : null;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const lastEventId = request.headers["last-event-id"];
    const numericId = typeof lastEventId === "string" ? Number(lastEventId) : 0;
    if (Number.isInteger(numericId) && numericId >= 0) {
      const rows = db.prepare(`
        SELECT id, action, entity_type AS entityType, entity_id AS entityId,
               old_value AS oldValue, new_value AS newValue, created_at AS createdAt
        FROM change_log
        WHERE id > ?
        ORDER BY id ASC
      `).all(numericId) as Array<{ id: number; action: string; entityType: string; entityId: string | null; oldValue: string | null; newValue: string | null; createdAt: string }>;

      for (const row of rows) {
        hub.publish({
          id: row.id,
          event: "change",
          data: {
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            createdAt: row.createdAt,
          },
        });
      }
    }

    reply.raw.write(": connected\n\n");
    let closed = false;
    const close = (): void => {
      if (closed) {
        return;
      }
      closed = true;
    };
    hub.register(reply, close);
    request.raw.on("close", () => {
      close();
      hub.unregister(reply);
    });

    await new Promise<void>((resolve) => {
      request.raw.on("close", resolve);
    });
  });
}
