import type { FieldDef, GroupDef } from "./types.js";

export const masterGroups: GroupDef[] = [
  { key: "academic_goal", label: { en: "Master/PhD Academic Goal", ur: "ماسٹرز/پی ایچ ڈی تعلیمی مقصد" }, repeatable: false },
];

export const masterFields: FieldDef[] = [
  { key: "bachelor_degree", label: { en: "Bachelor degree", ur: "بیچلر ڈگری" }, type: "text", group: "academic_goal", required: true, level: "master_phd", internalOnly: false },
  { key: "research_experience", label: { en: "Research experience", ur: "تحقیقی تجربہ" }, type: "textarea", group: "academic_goal", required: false, level: "master_phd", internalOnly: false },
  { key: "preferred_research_area", label: { en: "Preferred research area", ur: "پسندیدہ تحقیقی شعبہ" }, type: "text", group: "academic_goal", required: true, level: "master_phd", internalOnly: false },
  { key: "intake", label: { en: "Intake", ur: "داخلہ" }, type: "text", group: "academic_goal", required: true, level: "master_phd", internalOnly: false },
];
