import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { createImportTemplate, mapHeaderKey, parseImportWorkbook } from "./excel.js";

describe("Excel importer", () => {
  it("round-trips registry headers in generated template", async () => {
    const bytes = await createImportTemplate("bachelor_diploma");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    expect(workbook.worksheets[0]?.getRow(1).getCell(1).text).toBe("Full name");
  });

  it("maps English and registry keys to field keys", () => {
    expect(mapHeaderKey("Full name", "bachelor_diploma")).toBe("full_name");
    expect(mapHeaderKey("full_name", "master_phd")).toBe("full_name");
  });

  it("detects required-field errors and duplicate identities", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Import");
    sheet.addRow(["Full name", "Phone", "Email", "CNIC"]);
    sheet.addRow(["Duplicate Student", "03001234567", "test@example.com", "12345-1234567-1"]);
    const preview = await parseImportWorkbook(workbook, "bachelor_diploma", [{
      id: 7,
      data: { phone: "+923001234567", cnic: "" },
    }]);
    expect(preview.totalRows).toBe(1);
    expect(preview.rows[0]?.duplicateStudentId).toBe(7);
  });

  it("rejects a workbook with no recognized headers", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Import");
    sheet.addRow(["Unknown column"]);
    sheet.addRow(["value"]);
    const preview = await parseImportWorkbook(workbook, "bachelor_diploma", []);
    expect(preview.fatalError).toContain("No recognized");
  });
});
