import { describe, expect, it } from "vitest";
import { normalizePhone } from "./phone.js";

describe("phone normalization", () => {
  it("normalizes Pakistani formats", () => {
    expect(normalizePhone("0300 1234567")).toBe("+923001234567");
    expect(normalizePhone("+92 300 1234567")).toBe("+923001234567");
  });
});
