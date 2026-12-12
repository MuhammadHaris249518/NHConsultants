import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./connection.js";

export function runMigrations(db: AppDatabase, migrationsDir?: string): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const directory = migrationsDir
    ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
  if (!fs.existsSync(directory)) {
    return;
  }

  const applied = new Set(
    (db.prepare("SELECT name FROM schema_migrations").all() as Array<{ name: string }>)
      .map((row) => row.name),
  );

  const files = fs.readdirSync(directory)
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = fs.readFileSync(path.join(directory, file), "utf8");
    db.transaction(() => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(file);
    })();
  }
}
