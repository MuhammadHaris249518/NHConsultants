import { getFieldRegistry, getGroupRegistry, normalizePhone, type StudentLevel } from "@nhec/shared";
import { useMemo, type FormEvent } from "react";

export interface DynamicFormProps {
  level: StudentLevel;
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
  onSubmit?: (value: Record<string, unknown>) => void;
  submitLabel?: string;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function DynamicForm({
  level,
  value,
  onChange,
  onSubmit,
  submitLabel = "Save",
}: DynamicFormProps) {
  const fields = useMemo(() => getFieldRegistry(level), [level]);
  const groups = useMemo(() => getGroupRegistry(level), [level]);

  function setField(key: string, fieldValue: string): void {
    const nextValue = { ...value, [key]: fieldValue };
    onChange(nextValue);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!onSubmit) {
      return;
    }
    const normalized = { ...value };
    if (typeof normalized.phone === "string") {
      normalized.phone = normalizePhone(normalized.phone);
    }
    if (typeof normalized.whatsapp === "string") {
      normalized.whatsapp = normalizePhone(normalized.whatsapp);
    }
    onSubmit(normalized);
  }

  return (
    <form className="dynamic-form" onSubmit={submit}>
      {groups.map((group) => {
        const groupFields = fields.filter((field) => field.group === group.key);
        if (groupFields.length === 0) {
          return null;
        }
        return (
          <fieldset key={group.key} className={fieldLabel(group.key)}>
            <legend>{group.label.en}</legend>
            {groupFields.map((field) => (
              <label key={field.key}>
                <span>{field.label.en}{field.required ? " *" : ""}</span>
                {field.type === "textarea" ? (
                  <textarea
                    value={stringValue(value[field.key])}
                    required={field.required}
                    onChange={(event) => setField(field.key, event.target.value)}
                  />
                ) : field.type === "select" ? (
                  <select
                    value={stringValue(value[field.key])}
                    required={field.required}
                    onChange={(event) => setField(field.key, event.target.value)}
                  >
                    <option value="">Select</option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>{option.label.en}</option>
                    ))}
                  </select>
                ) : field.type === "video" ? (
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(event) => setField(field.key, event.target.files?.[0]?.name ?? "")}
                  />
                ) : (
                  <input
                    type={field.type === "date" ? "date" : field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
                    value={typeof value[field.key] === "string" || typeof value[field.key] === "number" ? String(value[field.key]) : ""}
                    required={field.required}
                    onChange={(event) => setField(field.key, event.target.value)}
                  />
                )}
              </label>
            ))}
          </fieldset>
        );
      })}
      {onSubmit && <button type="submit">{submitLabel}</button>}
    </form>
  );
}

function fieldLabel(group: string): string {
  return group === "internal" ? "internal-fields" : "";
}
