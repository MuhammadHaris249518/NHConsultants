import type { FieldDef, GroupDef } from "./types.js";

export const commonGroups: GroupDef[] = [
  { key: "personal", label: { en: "Personal Information", ur: "ذاتی معلومات" }, repeatable: false },
  { key: "contact", label: { en: "Contact Information", ur: "رابطہ کی معلومات" }, repeatable: false },
  { key: "identity", label: { en: "Identity Documents", ur: "شناختی دستاویزات" }, repeatable: false },
  { key: "education", label: { en: "Education", ur: "تعلیم" }, repeatable: true },
  { key: "experience", label: { en: "Experience", ur: "تجربہ" }, repeatable: true },
  { key: "internal", label: { en: "Internal Staff Fields", ur: "اندرونی عملے کی فیلڈز" }, repeatable: false },
];

export const commonFields: FieldDef[] = [
  { key: "full_name", label: { en: "Full name", ur: "پورا نام" }, type: "text", group: "personal", required: true, level: "common", internalOnly: false },
  { key: "date_of_birth", label: { en: "Date of birth", ur: "تاریخ پیدائش" }, type: "date", group: "personal", required: true, level: "common", internalOnly: false },
  { key: "gender", label: { en: "Gender", ur: "جنس" }, type: "select", group: "personal", required: true, level: "common", internalOnly: false, options: [
    { value: "male", label: { en: "Male", ur: "مرد" } },
    { value: "female", label: { en: "Female", ur: "عورت" } },
    { value: "other", label: { en: "Other", ur: "دیگر" } },
  ] },
  { key: "phone", label: { en: "Phone", ur: "فون" }, type: "phone", group: "contact", required: true, level: "common", internalOnly: false },
  { key: "whatsapp", label: { en: "WhatsApp", ur: "واٹس ایپ" }, type: "phone", group: "contact", required: false, level: "common", internalOnly: false },
  { key: "email", label: { en: "Email", ur: "ای میل" }, type: "email", group: "contact", required: true, level: "common", internalOnly: false },
  { key: "address", label: { en: "Address", ur: "پتہ" }, type: "textarea", group: "contact", required: true, level: "common", internalOnly: false },
  { key: "cnic", label: { en: "CNIC", ur: "شناختی کارڈ" }, type: "text", group: "identity", required: true, level: "common", internalOnly: false },
  { key: "passport", label: { en: "Passport number", ur: "پاسپورٹ نمبر" }, type: "text", group: "identity", required: false, level: "common", internalOnly: false },
  { key: "passport_expiry", label: { en: "Passport expiry", ur: "پاسپورٹ کی میعاد" }, type: "date", group: "identity", required: false, level: "common", internalOnly: false },
  { key: "education", label: { en: "Education record", ur: "تعلیمی ریکارڈ" }, type: "text", group: "education", required: false, level: "common", internalOnly: false, repeatKey: "education" },
  { key: "experience", label: { en: "Experience record", ur: "تجربے کا ریکارڈ" }, type: "text", group: "experience", required: false, level: "common", internalOnly: false, repeatKey: "experience" },
  { key: "self_intro_video", label: { en: "Self-introduction video", ur: "خود تعارف ویڈیو" }, type: "video", group: "personal", required: false, level: "common", internalOnly: false },
  { key: "bank_statement", label: { en: "Bank Statement", ur: "بینک بیان" }, type: "text", group: "internal", required: false, level: "common", internalOnly: true },
];
