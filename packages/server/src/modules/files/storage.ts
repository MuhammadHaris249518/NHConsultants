import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";

export interface StoredFile {
  tempPath: string;
  size: number;
  sha256: string;
  mimeType: string;
  firstBytes: Buffer;
}

export function safeFileName(originalName: string): string {
  const base = path.basename(originalName).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").trim();
  return base || "document";
}

export function safeFolderName(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").trim().slice(0, 150) || "Student";
}

export async function streamToTemp(
  stream: Readable,
  tmpDir: string,
  originalName: string,
  maxBytes: number,
): Promise<StoredFile> {
  fs.mkdirSync(tmpDir, { recursive: true });
  const tempName = `${crypto.randomBytes(16).toString("hex")}-${safeFileName(originalName)}`;
  const tempPath = path.join(tmpDir, tempName);
  const hash = crypto.createHash("sha256");
  let size = 0;
  let firstBytes = Buffer.alloc(0);
  const output = fs.createWriteStream(tempPath, { flags: "wx" });

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: unknown): void => {
        if (settled) {
          return;
        }
        settled = true;
        reject(error);
      };
      output.once("finish", () => {
        if (settled) {
          return;
        }
        settled = true;
        resolve();
      });
      output.once("error", fail);
      stream.once("error", fail);
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          stream.destroy();
          fail(new Error("File exceeds the configured upload limit"));
          return;
        }
        if (firstBytes.length < 4096) {
          firstBytes = Buffer.concat([firstBytes, chunk.subarray(0, 4096 - firstBytes.length)]);
        }
        hash.update(chunk);
        if (!output.write(chunk)) {
          stream.pause();
          output.once("drain", () => stream.resume());
        }
      });
      stream.once("end", () => {
        output.end();
      });
    });
  } catch (error) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }

  const mimeType = detectMimeType(firstBytes);
  if (!mimeType) {
    fs.rmSync(tempPath, { force: true });
    throw new Error("Unsupported or unrecognized file type");
  }

  return {
    tempPath,
    size,
    sha256: hash.digest("hex"),
    mimeType,
    firstBytes,
  };
}

export function detectMimeType(bytes: Buffer): string | null {
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (bytes.length >= 12 && bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = bytes.subarray(8, 12).toString("ascii");
    if (brand === "mp42" || brand === "isom" || brand === "avc1") {
      return "video/mp4";
    }
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString("ascii") === "\u001aE\u00df\u00a3") {
    return "video/webm";
  }
  return null;
}

export function atomicMove(tempPath: string, destination: string): void {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.renameSync(tempPath, destination);
}

export function writeProfileMirror(studentDir: string, profile: unknown): void {
  fs.mkdirSync(studentDir, { recursive: true });
  const target = path.join(studentDir, "profile.json");
  const temp = `${target}.tmp-${crypto.randomBytes(6).toString("hex")}`;
  fs.writeFileSync(temp, JSON.stringify(profile, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, target);
}
