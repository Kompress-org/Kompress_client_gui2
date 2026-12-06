/**
 * Mirrors the TUI rule: an extension field is shown while it holds a value, or
 * while its phone number holds a value and the number or extension is the
 * active field. Returns true when the extension field at `index` is hidden.
 * `kindOf` maps a field's data type to its semantic kind (semanticKindFor).
 */
export function hiddenPhoneExtension(
  fields: readonly { dataKey: string; dataType: string }[],
  values: readonly string[],
  index: number,
  active: number,
  kindOf: (dataType: string) => string,
): boolean {
  const extension = fields[index];
  if (!extension || kindOf(extension.dataType) !== "phone-extension") return false;
  if (!extension.dataKey.endsWith("_ext")) return false;
  const numberKey = extension.dataKey.slice(0, -"_ext".length);
  const numberIndex = fields.findIndex((field) => field.dataKey === numberKey && kindOf(field.dataType) === "phone");
  if (numberIndex < 0) return false;
  const number = values[numberIndex] ?? "";
  const extensionValue = values[index] ?? "";
  const visible = extensionValue.trim() !== "" || (number.trim() !== "" && (active === numberIndex || active === index));
  return !visible;
}
