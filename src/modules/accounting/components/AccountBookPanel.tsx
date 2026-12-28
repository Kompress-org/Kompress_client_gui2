import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { accountingApi } from "@/modules/accounting/api";
import { translateError, useTranslation } from "@/i18n";
import { normalizeJournalResponse, type JournalSide } from "@/modules/accounting/lib/journalPreview";
import { accountContains } from "@/modules/accounting/lib/accountingWorkspace";
import type { JournalSummary, TrialBalanceRow } from "@/modules/accounting/lib/accounting";
import { amountOf } from "@/shared/utils/money";
import { uiText } from "@/shared/utils/uiText";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatTemporal } from "@/shared/temporal/temporal";
import { uiTable } from "@/shared/utils/uiTable";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

type Props = {
  profile: string;
  account: string;
  journals: JournalSummary[];
  summary?: TrialBalanceRow;
  currency: string;
  onClose: () => void;
  onOpenJournal: () => void;
  onOpenRecords?: () => void;
};
type BookLine = { key: string; account: string; side: JournalSide; amount: string; date: string; document: string; description: string; original: string };
const pairs = [["accounting-opening", "opening"], ["financial-period-movements", "period"], ["accounting-closing", "closing"]] as const;

export function AccountBookPanel({ profile, account, journals, summary, currency, onClose, onOpenJournal, onOpenRecords }: Props) {
  const { t } = useTranslation();
  const [lines, setLines] = useState<BookLine[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLines(null); setError("");
    void (async () => {
      const found: BookLine[] = [];
      // Bound concurrency; journals are read one detail at a time because no per-account query exists yet.
      for (let start = 0; start < journals.length && !cancelled; start += 6) {
        const batch = await Promise.all(journals.slice(start, start + 6).map(async (journal) => normalizeJournalResponse(await accountingApi.getJournal(profile, journal.journal_id))));
        batch.forEach((detail) => detail.lines.filter((line) => accountContains(account, line.account)).forEach((line) => found.push({
          key: `${detail.id}:${line.id}`, account: line.account, side: line.side, amount: line.amount, date: line.postingDate,
          document: detail.name, description: line.description, original: line.originalCurrency ? `${line.originalAmount} ${line.originalCurrency}` : "",
        })));
      }
      if (!cancelled) setLines(found);
    })().catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, account, journals, attempt]);

  return <aside className="sticky top-2 flex max-h-[80vh] min-w-0 flex-col gap-3 overflow-hidden rounded-lg border p-4 max-sm:static max-sm:p-3" aria-label={account}>
    <div className="flex items-start justify-between gap-2">
      <div><h3 className="font-semibold"><AccountNumber value={account} /></h3><p className={uiText.help}>{currency}</p></div>
      <Button variant="ghost" size="icon" aria-label={t("financial-close-panel")} onClick={onClose}><X aria-hidden className="size-4" /></Button>
    </div>
    {summary && <Table>
      <TableHeader><TableRow><TableHead />{["financial-debit", "financial-credit"].map((label) => <TableHead key={label} className="text-right">{t(label)}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{pairs.map(([label, key]) => <TableRow key={key} className={key === "closing" ? "font-semibold" : undefined}><TableCell>{t(label)}</TableCell><TableCell className={`${uiTable.numericCell} font-mono`}>{amountOf(summary[`${key}_debit`])}</TableCell><TableCell className={`${uiTable.numericCell} font-mono`}>{amountOf(summary[`${key}_credit`])}</TableCell></TableRow>)}</TableBody>
    </Table>}
    <h4 className="text-sm font-medium">{t("accounting-account-postings")}{lines && <span className={`${uiText.help} font-normal`}> · {lines.length}</span>}</h4>
    <div className="min-h-0 flex-1 overflow-auto rounded-md border">
      {error ? <div className="p-3"><ErrorAlert>{error}<RefreshButton onRefresh={() => setAttempt((value) => value + 1)} /></ErrorAlert></div>
        : lines === null ? <LoadingStatus label={t("accounting-loading-account")} />
          : <Table>
            <TableHeader className="sticky top-0 z-10 bg-background"><TableRow><TableHead>{t("accounting-document")}</TableHead><TableHead className="text-right">{t("financial-debit")}</TableHead><TableHead className="text-right">{t("financial-credit")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {lines.map((line) => <TableRow key={line.key}>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{line.document}</div>
                  <div className={uiText.help}>{formatTemporal(line.date)}{line.account !== account && <> · <AccountNumber value={line.account} /></>}{line.description && <> · {line.description}</>}</div>
                </TableCell>
                <TableCell className={`${uiTable.numericCell} font-mono`}>{line.side === "debit" ? <>{line.amount}{line.original && <div className={uiText.help}>{line.original}</div>}</> : ""}</TableCell>
                <TableCell className={`${uiTable.numericCell} font-mono`}>{line.side === "credit" ? <>{line.amount}{line.original && <div className={uiText.help}>{line.original}</div>}</> : ""}</TableCell>
              </TableRow>)}
              {!lines.length && <TableRow><TableCell colSpan={3} className="p-6 text-center text-muted-foreground">{t("gui-no-active-lines")}</TableCell></TableRow>}
            </TableBody>
          </Table>}
    </div>
    <div className="flex flex-wrap gap-2">
      {onOpenRecords && <Button variant="outline" size="sm" onClick={onOpenRecords}>{t("accounting-open-catalog-records")}</Button>}
      <Button variant="outline" size="sm" onClick={onOpenJournal}>{t("accounting-open-in-journal")}</Button>
    </div>
  </aside>;
}
