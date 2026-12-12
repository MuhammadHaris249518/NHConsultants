import { describe, expect, it } from "vitest";
import { nhecSharedVersion } from "./index.js";

describe("shared package", () => {
  it("exposes a stable package version", () => {
    expect(nhecSharedVersion).toBe("1.0.0");
  });
});
