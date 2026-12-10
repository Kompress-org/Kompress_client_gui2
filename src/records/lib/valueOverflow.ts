/**
 * How a record value that is shown on one line gives way when it does not fit.
 *
 * - `middle`: identifiers, whose start and end both matter (IBAN, card number, GTIN, e-mail, phone).
 * - `end`: names and prose, read from the start.
 * - `none`: amounts, numbers, dates and times are never cut; they wrap if they ever outgrow the line.
 *
 * The phone record form uses it now; the desktop record form is meant to adopt it too.
 * `kind` is the field's semantic kind (`semanticKindFor`), passed in so this stays free of i18n.
 */
export type ValueOverflow = "middle" | "end" | "none";

const MIDDLE_KINDS = new Set(["iban", "credit-card", "gtin-8", "gtin-12", "gtin-13", "gtin-14", "email", "phone", "phone-extension"]);
const NUMBER_TYPES = new Set(["int", "integer", "bigint", "smallint", "serial", "bigserial", "numeric", "decimal", "money", "float", "double", "real"]);

/** Amounts and other numbers, which read right-aligned so their digits line up. */
export function isNumberValue(dataType: string, kind: string): boolean {
  return kind === "decimal" || NUMBER_TYPES.has(dataType.trim().toLowerCase());
}

export function valueOverflow(dataType: string, kind: string): ValueOverflow {
  if (MIDDLE_KINDS.has(kind)) return "middle";
  if (isNumberValue(dataType, kind) || kind.startsWith("jiff-")) return "none";
  return "end";
}
