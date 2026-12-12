import { describe, expect, it } from "vitest";
import { detectMimeType, safeFileName, safeFolderName } from "./storage.js";

describe("safe file storage", () => {
  it("detects PDF and image magic bytes", () => {
    expect(detectMimeType(Buffer.from("%PDF-1.7 test"))).toBe("application/pdf");
    expect(detectMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  });

  it("sanitizes Windows-incompatible names", () => {
    expect(safeFileName("bad:name?.pdf")).toBe("bad_name_.pdf");
    expect(safeFolderName("STU*Name")).toBe("STU_Name");
  });
});
