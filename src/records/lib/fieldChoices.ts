import type { FieldValidation } from "./validation.ts";

export function allowedFieldValues(validation: FieldValidation | null | undefined): string[] | null {
  const allowed = validation?.allowed_values;
  if (!allowed) return null;
  const values = allowed.values.filter((value) => value !== "");
  if (allowed.allow_empty && !validation?.required) values.unshift("");
  return [...new Set(values)];
}
