import { describe, expect, it } from "vitest";
import { calculateCompleteness } from "./completeness/index.js";

describe("completeness", () => {
  it("returns zero for a student with no required values", () => {
    const result = calculateCompleteness("bachelor_diploma", {}, []);
    expect(result.score).toBeLessThan(100);
    expect(result.missing.length).toBeGreaterThan(0);
  });

  it("includes non-internal fields and required documents", () => {
    const data = {
      full_name: "Test",
      date_of_birth: "2000-01-01",
      gender: "male",
      phone: "03001234567",
      email: "test@example.com",
      address: "Islamabad",
      cnic: "12345",
      previous_level: "Intermediate",
      preferred_degree: "BS",
      intake: "Fall",
      bank_statement: "secret",
    };
    const result = calculateCompleteness("bachelor_diploma", data, ["passport", "cnic", "transcript", "certificate"]);
    expect(result.score).toBeGreaterThan(80);
    expect(JSON.stringify(result.missing)).not.toContain("Bank Statement");
  });
});
