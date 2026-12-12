import { describe, expect, it } from "vitest";
import { issuedDocumentValidity, passportValidity } from "./validity/index.js";

describe("document validity", () => {
  it("marks passport invalid at expiry", () => {
    expect(passportValidity("2026-12-12", new Date("2026-12-12T00:00:00Z")).status).toBe("invalid");
  });

  it("marks passport expiring under six months", () => {
    expect(passportValidity("2027-03-01", new Date("2026-12-12T00:00:00Z")).status).toBe("expiring");
  });

  it("marks six-month-issued document invalid after six months", () => {
    expect(issuedDocumentValidity("2026-06-12", new Date("2026-12-12T00:00:00Z")).status).toBe("invalid");
  });

  it("marks recently issued document valid", () => {
    expect(issuedDocumentValidity("2026-10-01", new Date("2026-12-12T00:00:00Z")).status).toBe("valid");
  });
});
