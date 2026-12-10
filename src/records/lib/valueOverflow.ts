/**
 * How a record value that is shown on one line gives way when it does not fit: every value is cut
 * in the middle (MiddleEllipsis), so both its start and its end stay readable, except amounts,
 * numbers, dates and times, which are never cut because a hidden digit reads as a different value.
 * They wrap instead if they ever outgrow the line.
 *
 * The phone record form uses it now; the desktop record form is meant to adopt it too.
 * `kind` is the field's semantic kind (`semanticKindFor`), passed in so this stays free of i18n.
 */
const NUMBER_TYPES = new Set(["int", "integer", "bigint", "smallint", "serial", "bigserial", "numeric", "decimal", "money", "float", "double", "real"]);

/** Amounts and other numbers, which read right-aligned so their digits line up. */
export function isNumberValue(dataType: string, kind: string): boolean {
  return kind === "decimal" || NUMBER_TYPES.has(dataType.trim().toLowerCase());
}

/** Values that are never cut with an ellipsis: numbers, dates and times. */
export function isNeverCut(dataType: string, kind: string): boolean {
  return isNumberValue(dataType, kind) || kind.startsWith("jiff-");
}
