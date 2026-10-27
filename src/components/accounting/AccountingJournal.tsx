import { formatTemporal } from "@/lib/temporal";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, X } from "lucide-react";
import { api } from "@/api/tauri";
import { useTranslation, translateError, translateAccountingDescription } from "@/i18n";
import { journalSideLabel, normalizeJournalResponse, type JournalPreview } from "@/lib/forms/journalPreview";
import { accountContains, isBalanced, journalSources, type AccountingSourceRecord } from "@/lib/accountingWorkspace";
import type { AccountingPeriod, JournalSummary } from "@/lib/accounting";
import { amountOf } from "@/lib/money";
import { permitsTable } from "@/lib/authz";
import { useAuth } from "@/stores/app";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { LoadingStatus } from "@/components/layout/LoadingStatus";

type JournalFilter = "all" | "open" | "unbalanced" | "closed" | "closing";

export function AccountingJournal({ profile, period, journals, account, closing, initialJournalId, onClearAccount, onOpenRecords }: {
  profile: string;
  period?: AccountingPeriod;
  journals: JournalSummary[];
  account: string;
  closing: boolean;
  initialJournalId?: string;
  onClearAccount: () => void;
  onOpenRecords: (journalId: string, sources: AccountingSourceRecord[], selected?: AccountingSourceRecord) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<JournalFilter>(closing ? "closing" : "all");
  const [selected, setSelected] = useState(initialJournalId ?? "");
  const [detail, setDetail] = useState<JournalPreview | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [accountMatches, setAccountMatches] = useState<Set<string> | null>(null);
  const [accountError, setAccountError] = useState("");
  const [accountLoading, setAccountLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [ascending, setAscending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setFilter(closing ? "closing" : "all"); }, [closing]);
  const candidates = useMemo(() => journals.filter((journal) => {
    if (period && journal.period_start > period.period_end) return false;
    if (filter !== "closing" && period && journal.period_end < period.period_start) return false;
    if ((filter === "open" || filter === "closing") && journal.closed) return false;
    if (filter === "closed" && !journal.closed) return false;
    if (filter === "unbalanced" && isBalanced(amountOf(journal.balance))) return false;
    return `${journal.journal_name} ${translateAccountingDescription(journal.description)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  }).sort((a, b) => (ascending ? -1 : 1) * (b.period_start.localeCompare(a.period_start) || b.created_at.localeCompare(a.created_at)) || a.journal_name.localeCompare(b.journal_name)), [journals, period, filter, query, ascending, t]);

  useEffect(() => {
    let cancelled = false;
    setAccountMatches(null);
    setAccountError("");
    if (!account) { setAccountLoading(false); return; }
    setAccountLoading(true);
    void (async () => {
      const matches = new Set<string>();
      // Bound concurrency when inspecting the lines behind an account balance.
      for (let start = 0; start < candidates.length && !cancelled; start += 6) {
        const batch = await Promise.all(candidates.slice(start, start + 6).map(async (journal) => {
          const value = normalizeJournalResponse(await api.getJournal(profile, journal.journal_id));
          return value.lines.some((line) => accountContains(account, line.account)) ? journal.journal_id : null;
        }));
        batch.forEach((id) => { if (id) matches.add(id); });
      }
      if (!cancelled) setAccountMatches(matches);
    })().catch((cause) => { if (!cancelled) setAccountError(translateError(cause)); }).finally(() => { if (!cancelled) setAccountLoading(false); });
    return () => { cancelled = true; };
  }, [profile, account, candidates, attempt]);

  const visible = account ? candidates.filter((journal) => accountMatches?.has(journal.journal_id)) : candidates;
  useEffect(() => { setPage(0); }, [profile, period?.id, filter, query, account, ascending]);
  useEffect(() => { setPage((current) => Math.min(current, Math.max(0, Math.ceil(visible.length / 25) - 1))); }, [visible.length]);
  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setDetailError("");
    setDetailLoading(!!selected);
    if (selected) void api.getJournal(profile, selected).then((response) => {
      if (!cancelled) setDetail(normalizeJournalResponse(response));
    }).catch((cause) => { if (!cancelled) setDetailError(translateError(cause)); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [profile, selected, journals, attempt]);
  const sources = detail ? journalSources(detail.lines) : [];
  const readableSources = sources.filter((source) => permitsTable(auth.permissions, profile, source.table, "read"));

  const detailPanel = <section className="space-y-3 rounded-lg border p-4 lg:sticky lg:top-2 lg:max-h-[80vh] lg:overflow-auto" aria-busy={detailLoading}>
      {detailLoading && <LoadingStatus label={t("accounting-loading")} />}
      {detailError && <ErrorAlert>{detailError}<RefreshButton className="ml-2" label={t("common-refresh")} loading={detailLoading} onRefresh={() => setAttempt((value) => value + 1)} /></ErrorAlert>}
      {detail?.id === selected && <>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{detail.name}</h3><p className={uiText.help}>{detail.periodStart} – {detail.periodEnd} · {translateAccountingDescription(detail.description)}</p></div>
          <div className="flex items-center gap-2">
            {readableSources.length > 0 && <Button variant="outline" onClick={() => onOpenRecords(detail.id, readableSources)}>{t("accounting-open-document-records")}</Button>}
            <Button variant="ghost" size="icon" aria-label={t("financial-close-panel")} onClick={() => setSelected("")}><X aria-hidden className="size-4" /></Button>
          </div>
        </div>
        {!isBalanced(detail.balance) && <ErrorAlert>{t("accounting-journal-difference", { amount: detail.balance, currency: detail.currency })}</ErrorAlert>}
        <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-account")}</TableHead><TableHead>{t("accounting-side")}</TableHead><TableHead className="text-right">{t("accounting-amount")}</TableHead><TableHead>{t("accounting-source-record")}</TableHead></TableRow></TableHeader><TableBody>
          {detail.lines.map((line) => <TableRow key={line.id} className={account && accountContains(account, line.account) ? "bg-muted" : undefined}>
            <TableCell>{line.account}</TableCell><TableCell>{journalSideLabel(line.side)}</TableCell><TableCell className={uiTable.numericCell}>{line.amount} {detail.currency}</TableCell>
            <TableCell>{line.sourceTableName && /^[1-9]\d*$/.test(line.sourceRecordId)
              ? <Button variant="link" className="h-auto px-0" disabled={!permitsTable(auth.permissions, profile, line.sourceTableName, "read")} onClick={() => onOpenRecords(detail.id, readableSources, { table: line.sourceTableName, id: line.sourceRecordId })}>{t("accounting-open-source", { table: line.sourceTableName, id: line.sourceRecordId })}</Button>
              : <span className={uiText.help}>{t("accounting-generated-entry")}</span>}</TableCell>
          </TableRow>)}
        </TableBody></Table></div>
        {readableSources.length === 0 && <p className={uiText.help}>{t("accounting-no-readable-source")}</p>}
      </>}
    </section>;

  return <div className="space-y-4">
    <div className="space-y-1"><h2 className="text-lg font-semibold">{t("accounting-journal-title")}</h2><p className={uiText.help}>{t("accounting-journal-help")}</p></div>
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1"><Label htmlFor="accounting-journal-search">{t("accounting-find-document")}</Label><Input id="accounting-journal-search" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <div className="grid gap-1"><Label htmlFor="accounting-journal-filter">{t("accounting-show")}</Label><Select value={filter} onValueChange={(value) => {
        if (value === "all" || value === "open" || value === "closed" || value === "unbalanced" || value === "closing") setFilter(value);
      }}><SelectTrigger id="accounting-journal-filter" className="w-60"><SelectValue /></SelectTrigger><SelectContent>
        {(["all", "open", "unbalanced", "closed", "closing"] as const).map((value) => <SelectItem key={value} value={value}>{t(`accounting-filter-${value}`)}</SelectItem>)}
      </SelectContent></Select></div>
      <Button variant="outline" onClick={() => setAscending((value) => !value)}><ArrowDownUp aria-hidden className="size-4" />{t(ascending ? "accounting-sort-oldest" : "accounting-sort-newest")}</Button>
      {account && <Button variant="outline" onClick={onClearAccount}>{account} · {t("accounting-clear-account")}</Button>}
    </div>
    {filter === "closing" && <p className={uiText.help}>{t("accounting-through-end", { date: formatTemporal(period?.period_end ?? "—") })}</p>}
    {accountError ? <ErrorAlert>{accountError}<RefreshButton className="ml-2" label={t("common-refresh")} loading={accountLoading} onRefresh={() => setAttempt((value) => value + 1)} /></ErrorAlert>
      : account && accountMatches === null ? <LoadingStatus className="p-6" label={t("accounting-loading-account")} />
        : <>
          <div className={selected ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_32rem]" : undefined}>
          <div className="min-w-0 rounded-lg border [&_[data-slot=table-container]]:max-h-[65vh] [&_[data-slot=table-container]]:overflow-y-auto"><Table><TableHeader className="sticky top-0 z-10 bg-background"><TableRow>
            <TableHead>{t("accounting-periods")}</TableHead><TableHead>{t("accounting-document")}</TableHead><TableHead>{t("accounting-description-column")}</TableHead>
            <TableHead className="text-right">{t("accounting-amount")}</TableHead><TableHead>{t("accounting-status")}</TableHead>
          </TableRow></TableHeader><TableBody>
            {visible.slice(page * 25, (page + 1) * 25).map((journal) => { const balanced = isBalanced(amountOf(journal.balance)); return <TableRow key={journal.journal_id} className={selected === journal.journal_id ? "bg-muted" : undefined}>
              <TableCell className="whitespace-nowrap">{formatTemporal(journal.period_start)} – {formatTemporal(journal.period_end)}</TableCell>
              <TableCell><Button variant="link" className="h-auto px-0" aria-pressed={selected === journal.journal_id} onClick={() => setSelected(selected === journal.journal_id ? "" : journal.journal_id)}>{journal.journal_name}</Button></TableCell>
              <TableCell>{translateAccountingDescription(journal.description)}</TableCell>
              <TableCell className={uiTable.numericCell}>{balanced ? <>{amountOf(journal.total_debit)} {journal.currency}</> : <>{t("accounting-debit")} {amountOf(journal.total_debit)}<br />{t("accounting-credit")} {amountOf(journal.total_credit)} {journal.currency}</>}</TableCell>
              <TableCell><Badge variant={!balanced ? "destructive" : "outline"}>{t(journal.closed ? "accounting-closed" : balanced ? "accounting-balanced-open" : "accounting-unbalanced")}</Badge></TableCell>
            </TableRow>; })}
            {visible.length === 0 && <TableRow><TableCell colSpan={5} className="p-8 text-center text-muted-foreground">{t("accounting-no-journals")}</TableCell></TableRow>}
          </TableBody></Table></div>
          {selected && detailPanel}
          </div>
          {visible.length > 25 && <div className="flex items-center justify-end gap-3 text-sm"><Button variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>{t("gui-prev")}</Button><span>{page + 1} / {Math.ceil(visible.length / 25)}</span><Button variant="outline" disabled={(page + 1) * 25 >= visible.length} onClick={() => setPage((value) => value + 1)}>{t("gui-next")}</Button></div>}
        </>}
  </div>;
}
