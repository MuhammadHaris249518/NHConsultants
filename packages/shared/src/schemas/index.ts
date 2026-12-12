import { z } from "zod";
import { getFieldRegistry } from "../registry/index.js";
import type { StudentLevel } from "../registry/types.js";

export function generateStudentSchema(level: StudentLevel): z.ZodObject<Record<string, z.ZodType>> {
  const shape: Record<string, z.ZodType> = {};
  for (const field of getFieldRegistry(level)) {
    let fieldSchema: z.ZodType<string | number | undefined>;
    if (field.type === "number") {
      const numberSchema = z.coerce.number();
      fieldSchema = field.required ? numberSchema : numberSchema.optional();
    } else if (field.type === "email") {
      const emailSchema = z.string().email();
      fieldSchema = field.required ? emailSchema : z.union([emailSchema, z.literal("")]).optional();
    } else if (field.type === "date") {
      const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
      fieldSchema = field.required ? dateSchema : z.union([dateSchema, z.literal("")]).optional();
    } else {
      const textSchema = z.string();
      fieldSchema = field.required ? textSchema.min(1) : textSchema.optional();
    }
    shape[field.key] = fieldSchema;
  }
  return z.object(shape).passthrough();
}
