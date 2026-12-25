import { LockKeyhole, LockOpen, TriangleAlert } from "lucide-react";
import { translateAccountingDescription, useTranslation } from "@/i18n";
import type { JournalSummary } from "@/modules/accounting/lib/accounting";
import { isBalanced, journalShortfall } from "@/modules/accounting/lib/accountingWorkspace";
import { journalDifference } from "@/modules/accounting/lib/journalPreview";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { TableCell, TableRow } from "@/shared/ui/table";
import { amountOf } from "@/shared/utils/money";
import { uiTable } from "@/shared/utils/uiTable";

export function JournalRow({ journal, selected, onSelect }: {
  journal: JournalSummary;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const balance = amountOf(journal.balance);
  const balanced = isBalanced(balance);
  const { first_posting_date: first, last_posting_date: last, currency } = journal;
  return <TableRow data-state={selected ? "selected" : undefined}>
    <TableCell className="whitespace-nowrap">
      {first ? <>{formatTemporal(first)}{last !== first && <> – {formatTemporal(last)}</>}</> : "—"}
    </TableCell>
    <TableCell>
      <Button variant="link" className="h-auto p-0 text-left whitespace-normal aria-pressed:font-semibold aria-pressed:underline"
        aria-pressed={selected} onClick={() => onSelect(selected ? "" : journal.journal_id)}>
        {journal.journal_name}
      </Button>
    </TableCell>
    <TableCell className="min-w-36">
      {translateAccountingDescription(journal.description)}
      {!balanced && <div className="text-balance font-medium text-destructive-text tabular-nums">{journalDifference({ balance, currency })}</div>}
    </TableCell>
    <TableCell className={`${uiTable.numericCell} font-medium`}>
      {balanced ? <>{amountOf(journal.total_debit)} {currency}</> : <>
        <div>{t("accounting-debit")} {amountOf(journal.total_debit)} {currency}</div>
        <div>{t("accounting-credit")} {amountOf(journal.total_credit)} {currency}</div>
      </>}
    </TableCell>
    <TableCell>
      <div className="flex flex-wrap gap-1">
        {!balanced && <Badge variant="destructive"><TriangleAlert aria-hidden />
          {t(currency && journalShortfall(balance) ? "accounting-unbalanced" : "financial-unbalanced-short")}
        </Badge>}
        {journal.closed && <Badge variant="outline" className="text-inherit"><LockKeyhole aria-hidden />{t("accounting-closed")}</Badge>}
        {balanced && !journal.closed && <Badge variant="outline" className="text-inherit"><LockOpen aria-hidden />{t("accounting-balanced-open")}</Badge>}
      </div>
    </TableCell>
  </TableRow>;
}
