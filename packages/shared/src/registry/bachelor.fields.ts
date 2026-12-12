import type { FieldDef, GroupDef } from "./types.js";

export const bachelorGroups: GroupDef[] = [
  { key: "academic_goal", label: { en: "Bachelor/Diploma Academic Goal", ur: "بیچلر/ڈپلومہ تعلیمی مقصد" }, repeatable: false },
];

export const bachelorFields: FieldDef[] = [
  { key: "previous_level", label: { en: "Current/previous education level", ur: "موجودہ/گزشتہ تعلیمی سطح" }, type: "text", group: "academic_goal", required: true, level: "bachelor_diploma", internalOnly: false },
  { key: "preferred_degree", label: { en: "Preferred degree", ur: "پسندیدہ ڈگری" }, type: "text", group: "academic_goal", required: true, level: "bachelor_diploma", internalOnly: false },
  { key: "intake", label: { en: "Intake", ur: "داخلہ" }, type: "text", group: "academic_goal", required: true, level: "bachelor_diploma", internalOnly: false },
];
