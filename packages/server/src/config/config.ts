import fs from "node:fs";
import path from "node:path";

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  backupDir: string;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace";
}

interface RawConfig {
  host?: unknown;
  port?: unknown;
  dataDir?: unknown;
  backupDir?: unknown;
  logLevel?: unknown;
}

const levels = new Set(["fatal", "error", "warn", "info", "debug", "trace"]);

function absoluteFromApp(value: string): string {
  return path.isAbsolute(value) ? path.normalize(value) : path.resolve(process.cwd(), value);
}

export function loadConfig(appDir: string): AppConfig {
  const configPath = path.join(appDir, "config.json");
  let raw: RawConfig = {};

  if (fs.existsSync(configPath)) {
    const parsed: unknown = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Config must be a JSON object: ${configPath}`);
    }
    raw = parsed as RawConfig;
  }

  const host = typeof raw.host === "string" ? raw.host : "127.0.0.1";
  const port = typeof raw.port === "number" && Number.isInteger(raw.port) && raw.port > 0 && raw.port < 65536
    ? raw.port
    : 4780;
  const dataDir = absoluteFromApp(typeof raw.dataDir === "string" ? raw.dataDir : "D:\\NHEC_Data");
  const backupDir = absoluteFromApp(typeof raw.backupDir === "string" ? raw.backupDir : "D:\\NHEC_Backup");
  const logLevel = typeof raw.logLevel === "string" && levels.has(raw.logLevel)
    ? raw.logLevel as AppConfig["logLevel"]
    : "info";

  return { host, port, dataDir, backupDir, logLevel };
}

export function ensureDataDirectories(config: AppConfig): void {
  const directories = [
    config.dataDir,
    path.join(config.dataDir, "db"),
    path.join(config.dataDir, "students"),
    path.join(config.dataDir, "_tmp"),
    path.join(config.dataDir, "_trash"),
    path.join(config.dataDir, "logs"),
    config.backupDir,
  ];

  for (const directory of directories) {
    fs.mkdirSync(directory, { recursive: true });
  }
}
