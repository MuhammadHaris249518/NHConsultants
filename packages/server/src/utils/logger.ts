import fs from "node:fs";
import path from "node:path";

const maxBytes = 5 * 1024 * 1024;
const maxFiles = 5;

function rotateFile(filePath: string): void {
  for (let index = maxFiles - 1; index >= 1; index -= 1) {
    const newer = `${filePath}.${index}`;
    const older = `${filePath}.${index + 1}`;
    if (fs.existsSync(newer)) {
      fs.renameSync(newer, older);
    }
  }
  if (fs.existsSync(filePath)) {
    fs.renameSync(filePath, `${filePath}.1`);
  }
}

export function createLogger(logDir: string): (level: string, message: string) => void {
  fs.mkdirSync(logDir, { recursive: true });
  const filePath = path.join(logDir, "server.log");

  return (level, message) => {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}\n`;
    try {
      if (fs.existsSync(filePath) && fs.statSync(filePath).size + Buffer.byteLength(line) > maxBytes) {
        rotateFile(filePath);
      }
      fs.appendFileSync(filePath, line, { encoding: "utf8" });
    } catch (error) {
      process.stderr.write(`Logger failure: ${error instanceof Error ? error.message : "Unknown error"}\n`);
    }
  };
}
