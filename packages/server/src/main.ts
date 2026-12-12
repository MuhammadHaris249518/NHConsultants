import path from "node:path";
import { buildApp } from "./app.js";
import { ensureDataDirectories, loadConfig } from "./config/config.js";
import { createLogger } from "./utils/logger.js";
import { openDatabase } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";
import { SseHub } from "./modules/realtime/sse.js";
import { createFolderWatcher } from "./modules/watcher/folder-watcher.js";
import { createBackup } from "./modules/backup/backup.js";

const appDir = process.env.NHEC_APP_DIR
  ? path.resolve(process.env.NHEC_APP_DIR)
  : path.resolve(process.cwd());
const webDir = process.env.NHEC_WEB_DIR
  ? path.resolve(process.env.NHEC_WEB_DIR)
  : path.resolve(appDir, "web");
const config = loadConfig(appDir);
ensureDataDirectories(config);
const logger = createLogger(path.join(config.dataDir, "logs"));
const db = openDatabase(config.dataDir);
runMigrations(db);
const sseHub = new SseHub();
const watcher = createFolderWatcher(db, config, sseHub);
const app = buildApp({ config, webDir, logger, db, sseHub });

async function start(): Promise<void> {
  createBackup(db, config, "app_start");
  await app.listen({ host: config.host, port: config.port });
  await watcher.start();
  logger("info", `NHEC server listening on http://${config.host}:${config.port}`);
}

async function stop(signal: string): Promise<void> {
  logger("info", `Stopping after ${signal}`);
  await watcher.stop();
  await app.close();
  db.close();
  process.exit(0);
}

process.on("SIGINT", () => {
  void stop("SIGINT");
});
process.on("SIGTERM", () => {
  void stop("SIGTERM");
});

void start();
