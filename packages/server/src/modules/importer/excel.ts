import ExcelJS from "exceljs";
import { getFieldRegistry, normalizePhone, type StudentLevel } from "@nhec/shared";

export interface ImportPreviewRow {
  rowNumber: number;
  data: Record<string, unknown>;
  errors: string[];
  duplicateStudentId: number | null;
  action: "new" | "update";
  previewStatus: "valid" | "error" | "duplicate";
}

export interface ImportPreview {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: ImportPreviewRow[];
  fatalError: string | null;
}

export function mapHeaderKey(header: string, level: StudentLevel): string | null {
  const normalized = header.trim().toLowerCase();
  const fields = getFieldRegistry(level);
  for (const field of fields) {
    if (
      normalized === field.key ||
      normalized === field.label.en.trim().toLowerCase() ||
      normalized === field.label.ur.trim()
    ) {
      return field.key;
    }
  }
  return null;
}

export async function parseImportWorkbook(
  workbook: ExcelJS.Workbook,
  level: StudentLevel,
  existingStudents: Array<{
    id: number;
    data: Record<string, unknown>;
  }>,
): Promise<ImportPreview> {
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return {
      totalRows: 0,
      validRows: 0,
      duplicateRows: 0,
      errorRows: 0,
      rows: [],
      fatalError: "Workbook has no worksheet",
    };
  }

  const headerRow = sheet.getRow(1);
  const headers = new Map<number, string>();
  headerRow.eachCell((cell, columnNumber) => {
    const key = mapHeaderKey(String(cell.value ?? ""), level);
    if (key) {
      headers.set(columnNumber, key);
    }
  });
  if (headers.size === 0) {
    return {
      totalRows: 0,
      validRows: 0,
      duplicateRows: 0,
      errorRows: 0,
      rows: [],
      fatalError: "No recognized registry headers found",
    };
  }

  const fields = getFieldRegistry(level);
  const rows: ImportPreviewRow[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    if (row.cellCount === 0) {
      continue;
    }
    const data: Record<string, unknown> = {};
    const errors: string[] = [];
    for (const [columnNumber, key] of headers) {
      const value = row.getCell(columnNumber).text.trim();
      if (value) {
        data[key] = value;
      }
    }
    if (typeof data.phone === "string") {
      data.phone = normalizePhone(data.phone);
    }
    if (typeof data.whatsapp === "string") {
      data.whatsapp = normalizePhone(data.whatsapp);
    }

    for (const field of fields) {
      if (field.required && (data[field.key] === undefined || data[field.key] === "")) {
        errors.push(`Missing required field: ${field.label.en}`);
      }
      if (field.type === "email" && typeof data[field.key] === "string" && data[field.key]) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data[field.key]))) {
          errors.push(`Invalid email: ${field.label.en}`);
        }
      }
    }

    let duplicateStudentId: number | null = null;
    const identityKeys = ["phone", "cnic", "passport", "email"];
    for (const existing of existingStudents) {
      const matches = identityKeys.some((key) =>
        typeof data[key] === "string" &&
        typeof existing.data[key] === "string" &&
        String(data[key]).length > 0 &&
        String(data[key]) === String(existing.data[key]),
      );
      if (matches) {
        duplicateStudentId = existing.id;
        break;
      }
    }

    const previewStatus = errors.length > 0
      ? "error"
      : duplicateStudentId !== null
        ? "duplicate"
        : "valid";
    rows.push({
      rowNumber,
      data,
      errors,
      duplicateStudentId,
      action: duplicateStudentId !== null ? "update" : "new",
      previewStatus,
    });
  }

  return {
    totalRows: rows.length,
    validRows: rows.filter((row) => row.previewStatus === "valid").length,
    duplicateRows: rows.filter((row) => row.previewStatus === "duplicate").length,
    errorRows: rows.filter((row) => row.previewStatus === "error").length,
    rows,
    fatalError: null,
  };
}

export async function createImportTemplate(level: StudentLevel): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NHEC";
  const sheet = workbook.addWorksheet(level === "bachelor_diploma" ? "Bachelor Diploma" : "Master PhD");
  const fields = getFieldRegistry(level);
  sheet.addRow(fields.map((field) => field.label.en));
  sheet.addRow(fields.map((field) =>
    `${field.required ? "Required" : "Optional"} | ${field.level}${field.internalOnly ? " | Internal" : ""}`,
  ));
  sheet.views = [{ state: "frozen", ySplit: 2 }];

  fields.forEach((field, index) => {
    if (field.options && field.options.length > 0) {
      const formula = `"${field.options.map((option) => option.label.en).join(",")}"`;
      for (let rowNumber = 3; rowNumber <= 1000; rowNumber += 1) {
        sheet.getRow(rowNumber).getCell(index + 1).dataValidation = {
          type: "list",
          allowBlank: !field.required,
          formulae: [formula],
        };
      }
    }
  });
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(2).font = { italic: true, color: { argb: "FF666666" } };
  const bytes = await workbook.xlsx.writeBuffer();
  return Buffer.from(bytes);
}
