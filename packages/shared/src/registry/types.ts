export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "phone" | "email" | "video";
export type StudentLevel = "bachelor_diploma" | "master_phd";

export interface FieldOption {
  value: string;
  label: { en: string; ur: string };
}

export interface FieldDef {
  key: string;
  label: { en: string; ur: string };
  type: FieldType;
  group: string;
  required: boolean;
  level: "common" | StudentLevel;
  internalOnly: boolean;
  options?: FieldOption[];
  repeatKey?: string;
  placeholder?: { en: string; ur: string };
}

export interface GroupDef {
  key: string;
  label: { en: string; ur: string };
  repeatable: boolean;
}

export interface DocTypeDef {
  key: string;
  label: { en: string; ur: string };
  level: "common" | StudentLevel;
  required: boolean;
  internalOnly: boolean;
  validityMonths?: number;
  validityKind?: "expiry" | "issued";
}
