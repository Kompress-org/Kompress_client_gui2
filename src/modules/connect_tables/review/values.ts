import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import type { Int64 } from "@/shared/utils/int64";
import { amountOf } from "@/shared/utils/money";
import type { CellValue } from "../api";

export function rowLabel(display: string, row: Int64): string {
  return display && display !== `#${row}` ? display : tr("connect-review-unnamed");
}

export function cellText(value?: CellValue | null, display?: string): string {
  const kind = value?.kind;
  if (!kind || "Empty" in kind) return display || "";
  if ("Text" in kind) return kind.Text;
  if ("Decimal" in kind) return kind.Decimal;
  if ("Integer" in kind) return kind.Integer;
  if ("Boolean" in kind) return tr(kind.Boolean ? "common-yes" : "common-no");
  if ("Temporal" in kind) return formatTemporal(kind.Temporal);
  if ("Money" in kind) return `${amountOf(kind.Money)} ${kind.Money.currency}`;
  return display ? rowLabel(display, kind.Link.id) : tr("connect-review-linked-record");
}
