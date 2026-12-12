import type { DocTypeDef } from "./types.js";

export const documentTypes: DocTypeDef[] = [
  { key: "passport", label: { en: "Passport", ur: "پاسپورٹ" }, level: "common", required: true, internalOnly: false, validityMonths: 6, validityKind: "expiry" },
  { key: "cnic", label: { en: "CNIC", ur: "شناختی کارڈ" }, level: "common", required: true, internalOnly: false },
  { key: "police_character", label: { en: "Police Character Certificate", ur: "پولیس کریکٹر سرٹیفکیٹ" }, level: "common", required: false, internalOnly: false, validityMonths: 6, validityKind: "issued" },
  { key: "medical_report", label: { en: "Medical Report", ur: "طبی رپورٹ" }, level: "common", required: false, internalOnly: false, validityMonths: 6, validityKind: "issued" },
  { key: "transcript", label: { en: "Academic Transcript", ur: "تعلیمی ٹرانسکرپٹ" }, level: "common", required: true, internalOnly: false },
  { key: "certificate", label: { en: "Degree Certificate", ur: "ڈگری سرٹیفکیٹ" }, level: "common", required: true, internalOnly: false },
  { key: "bank_statement", label: { en: "Bank Statement", ur: "بینک بیان" }, level: "common", required: false, internalOnly: true },
];
