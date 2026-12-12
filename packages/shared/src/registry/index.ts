import { bachelorFields, bachelorGroups } from "./bachelor.fields.js";
import { commonFields, commonGroups } from "./common.fields.js";
import { masterFields, masterGroups } from "./master.fields.js";
import type { FieldDef, GroupDef, StudentLevel } from "./types.js";

export * from "./types.js";
export * from "./common.fields.js";
export * from "./bachelor.fields.js";
export * from "./master.fields.js";
export * from "./documents.registry.js";

export function getFieldRegistry(level: StudentLevel): FieldDef[] {
  return [...commonFields, ...(level === "bachelor_diploma" ? bachelorFields : masterFields)];
}

export function getGroupRegistry(level: StudentLevel): GroupDef[] {
  return [...commonGroups, ...(level === "bachelor_diploma" ? bachelorGroups : masterGroups)];
}
