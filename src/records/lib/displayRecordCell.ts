import { translate as tr } from "@/i18n";
import { formatFieldValue } from "@/shared/temporal/temporal";
import type { RecordCell } from "./recordCell";

// Convert to display text only at the rendering boundary.
export function displayRecordCell(value: RecordCell | null, type: string, label?: string | null): string {
  if (!value) return label ?? tr("row-history-unavailable");
  if ("Empty" in value) return tr("record-lookup-unset");
  if ("Money" in value) return `${value.Money.amount} ${value.Money.currency}`;
  if ("Integer" in value) return value.Integer;
  if ("Decimal" in value) return value.Decimal;
  if ("Boolean" in value) return tr(value.Boolean ? "common-yes" : "common-no");
  if ("Temporal" in value) return formatFieldValue(value.Temporal, type.split("(")[0]);
  if ("Link" in value) return label ? `${label} (#${value.Link.id})` : `#${value.Link.id}`;
  return value.Text || '""';
}
