import { describe, expect, it } from "vitest";
import { getFieldRegistry, getGroupRegistry } from "./registry/index.js";
import { generateStudentSchema } from "./schemas/index.js";

describe("Field Registry", () => {
  it("adds level fields without UI-specific code", () => {
    const bachelor = getFieldRegistry("bachelor_diploma");
    const master = getFieldRegistry("master_phd");
    expect(bachelor.some((field) => field.key === "preferred_degree")).toBe(true);
    expect(master.some((field) => field.key === "preferred_research_area")).toBe(true);
  });

  it("generates a schema from registry fields", () => {
    const schema = generateStudentSchema("master_phd");
    const result = schema.safeParse({
      full_name: "Test Student",
      date_of_birth: "2000-01-01",
      gender: "male",
      phone: "03001234567",
      email: "student@example.com",
      address: "Islamabad",
      cnic: "12345-1234567-1",
      bachelor_degree: "BS",
      preferred_research_area: "Computer Science",
      intake: "Fall 2027",
    });
    expect(result.success).toBe(true);
  });

  it("includes repeatable education and experience groups", () => {
    const groups = getGroupRegistry("bachelor_diploma");
    expect(groups.find((group) => group.key === "education")?.repeatable).toBe(true);
  });
});
