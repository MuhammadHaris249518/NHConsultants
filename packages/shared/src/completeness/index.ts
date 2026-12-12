import { documentTypes } from "../registry/documents.registry.js";
import { getFieldRegistry, getGroupRegistry } from "../registry/index.js";
import type { StudentLevel } from "../registry/types.js";

export interface MissingGroup {
  key: string;
  label: { en: string; ur: string };
  fields: Array<{ key: string; label: { en: string; ur: string } }>;
  documents: Array<{ key: string; label: { en: string; ur: string } }>;
}

export interface CompletenessResult {
  score: number;
  missing: MissingGroup[];
  completedRequired: number;
  totalRequired: number;
}

export function calculateCompleteness(
  level: StudentLevel,
  data: Record<string, unknown>,
  receivedDocumentTypes: string[],
): CompletenessResult {
  const fields = getFieldRegistry(level).filter((field) => field.required && !field.internalOnly);
  const documents = documentTypes.filter((document) =>
    document.required &&
    !document.internalOnly &&
    (document.level === "common" || document.level === level),
  );
  const groups = getGroupRegistry(level);
  const missing: MissingGroup[] = [];

  let completedRequired = 0;
  for (const field of fields) {
    const value = data[field.key];
    if (typeof value === "string" && value.trim().length > 0) {
      completedRequired += 1;
    } else if (typeof value === "number") {
      completedRequired += 1;
    }
  }
  for (const document of documents) {
    if (receivedDocumentTypes.includes(document.key)) {
      completedRequired += 1;
    }
  }

  const totalRequired = fields.length + documents.length;
  for (const group of groups) {
    const fieldsMissing = fields
      .filter((field) => field.group === group.key)
      .filter((field) => {
        const value = data[field.key];
        return typeof value !== "string" && typeof value !== "number";
      })
      .map((field) => ({ key: field.key, label: field.label }));
    const documentsMissing = documents
      .filter((document) =>
        !receivedDocumentTypes.includes(document.key) &&
        (group.key === "identity" || group.key === "education" || group.key === "personal"),
      )
      .map((document) => ({ key: document.key, label: document.label }));
    if (fieldsMissing.length > 0 || documentsMissing.length > 0) {
      missing.push({
        key: group.key,
        label: group.label,
        fields: fieldsMissing,
        documents: documentsMissing,
      });
    }
  }

  const passportMissing = documents.filter((document) =>
    !receivedDocumentTypes.includes(document.key),
  ).length;
  if (passportMissing > 0) {
    const existing = missing.find((group) => group.key === "identity");
    if (!existing) {
      missing.push({
        key: "documents",
        label: { en: "Required Documents", ur: "ضروری دستاویزات" },
        fields: [],
        documents: documents
          .filter((document) => !receivedDocumentTypes.includes(document.key))
          .map((document) => ({ key: document.key, label: document.label })),
      });
    }
  }

  const score = totalRequired === 0
    ? 100
    : Math.round((completedRequired / totalRequired) * 100);
  return { score, missing, completedRequired, totalRequired };
}
