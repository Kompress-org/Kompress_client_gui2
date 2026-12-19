import { AccountNumber } from "@/modules/accounting/components/AccountNumber";
import { formatTemporal } from "@/shared/temporal/temporal";
import { useEffect, useState } from "react";
import { ArrowDownUp, X } from "lucide-react";
import { accountingApi } from "@/modules/accounting/api";
import { useTranslation, translateError, translateAccountingDescription } from "@/i18n";
import { journalDifference, journalSideLabel, normalizeJournalResponse, type JournalPreview } from "@/modules/accounting/lib/journalPreview";
import { accountContains, isBalanced, journalSources, type AccountingSourceRecord } from "@/modules/accounting/lib/accountingWorkspace";
import type { AccountingPeriod, JournalSummary } from "@/modules/accounting/lib/accounting";
import { amountOf } from "@/shared/utils/money";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { uiText } from "@/shared/utils/uiText";
import { uiTable } from "@/shared/utils/uiTable";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";

const PAGE_SIZE = 25;
type JournalFilter = "all" | "open" | "unbalanced" | "closed" | "closing";

export function AccountingJournal({ profile, period, account, closing, initialJournalId, onClearAccount, onOpenRecords, onOpenPostings }: {
  profile: string;
  period?: AccountingPeriod;
  account: string;
  closing: boolean;
  initialJournalId?: string;
  onClearAccount: () => void;
  onOpenRecords: (journalId: string, sources: AccountingSourceRecord[], selected?: AccountingSourceRecord) => void;
  onOpenPostings?: () => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<JournalFilter>(closing ? "closing" : "all");
  const [selected, setSelected] = useState(initialJournalId ?? "");
  const [detail, setDetail] = useState<JournalPreview | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [items, setItems] = useState<JournalSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  // Cursor of each page shown so far; the server returns only the next one.
  const [cursors, setCursors] = useState<string[]>([""]);
  const [nextCursor, setNextCursor] = useState("");
  const [ascending, setAscending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [debounced, setDebounced] = useState("");
  useEffect(() => { setFilter(closing ? "closing" : "all"); }, [closing]);
  useEffect(() => { const timer = setTimeout(() => setDebounced(query), 300); return () => clearTimeout(timer); }, [query]);
  useEffect(() => { setCursors([""]); }, [profile, period?.id, filter, debounced, account, ascending]);

  const cursor = cursors[cursors.length - 1];
  const page = cursors.length - 1;
  useEffect(() => {
    let cancelled = false;
    setListLoading(true); setListError("");
    void accountingApi.searchJournalsPage({
      profile, text: debounced.trim(), status: filter === "closing" ? "open" : filter,
      periodFrom: filter === "closing" ? "" : period?.period_start ?? "", periodTo: period?.period_end ?? "",
      account, newestFirst: !ascending, pageSize: PAGE_SIZE, pageToken: cursor,
    }).then((response) => {
      if (cancelled) return;
      setItems(response.journals ?? []); setTotal(response.total_count); setNextCursor(response.next_page_token);
    }).catch((cause) => { if (!cancelled) setListError(translateError(cause)); })
      .finally(() => { if (!cancelled) setListLoading(false); });
    return () => { cancelled = true; };
  }, [profile, period?.period_start, period?.period_end, filter, debounced, account, ascending, cursor, attempt]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setDetailError("");
    setDetailLoading(!!selected);
    if (selected) void accountingApi.getJournal(profile, selected).then((response) => {
      if (!cancelled) setDetail(normalizeJournalResponse(response));
    }).catch((cause) => { if (!cancelled) setDetailError(translateError(cause)); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [profile, selected, attempt]);
  const sources = detail ? journalSources(detail.lines) : [];
  const readableSources = sources.filter((source) => permitsTable(auth.permissions, profile, source.table, "read"));

  const detailPanel = <section className="space-y-3 rounded-lg border p-4 max-sm:min-w-0 max-sm:p-3 lg:sticky lg:top-2 lg:max-h-[80vh] lg:overflow-auto" aria-busy={detailLoading}>
      {detailLoading && <LoadingStatus label={t("accounting-loading")} />}
      {detailError && <ErrorAlert>{detailError}<RefreshButton className="ml-2" label={t("common-refresh")} loading={detailLoading} onRefresh={() => setAttempt((value) => value + 1)} /></ErrorAlert>}
      {detail?.id === selected && <>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{detail.name}</h3><p className={uiText.help}>{detail.periodStart} – {detail.periodEnd} · {translateAccountingDescription(detail.description)}</p></div>
          <div className="flex items-center gap-2">
            {readableSources.length > 0 && <Button variant="outline" onClick={() => onOpenRecords(detail.id, readableSources)}>{t("accounting-open-document-records")}</Button>}
            <Button variant="ghost" size="icon" aria-label={t("financial-close-panel")} onClick={() => setSelected("")}><X aria-hidden className="size-4" /></Button>
          </div>
        </div>
        {!isBalanced(detail.balance) && <ErrorAlert>
          <p className="font-medium">{journalDifference(detail)}</p>
          <p>{t("accounting-debit")} {detail.totalDebit} {detail.currency} · {t("accounting-credit")} {detail.totalCredit} {detail.currency}</p>
          <p>{t("accounting-review-lines")}</p>
        </ErrorAlert>}
        <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{t("accounting-date")}</TableHead><TableHead>{t("accounting-account")}</TableHead><TableHead>{t("accounting-side")}</TableHead><TableHead className="text-right">{t("accounting-amount")}</TableHead><TableHead>{t("accounting-source-record")}</TableHead></TableRow></TableHeader><TableBody>
          {detail.lines.map((line) => <TableRow key={line.id} className={account && accountContains(account, line.account) ? "bg-muted" : undefined}>
            <TableCell className="whitespace-nowrap">{formatTemporal(line.postingDate)}</TableCell><TableCell><AccountNumber value={line.account} /></TableCell><TableCell>{journalSideLabel(line.side)}</TableCell><TableCell className={uiTable.numericCell}>{line.amount} {detail.currency}
              {line.originalAmount && line.originalCurrency && line.originalCurrency !== detail.currency &&
                <div className="text-xs text-muted-foreground">{line.originalAmount} {line.originalCurrency}</div>}
            </TableCell>
            <TableCell>{line.sourceTableName && /^[1-9]\d*$/.test(line.sourceRecordId)
              ? <Button variant="link" className="h-auto px-0" disabled={!permitsTable(auth.permissions, profile, line.sourceTableName, "read")} onClick={() => onOpenRecords(detail.id, readableSources, { table: line.sourceTableName, id: line.sourceRecordId })}>{t("accounting-open-source", { table: line.sourceTableName, id: line.sourceRecordId })}</Button>
              : <span className={uiText.help}>{t("accounting-generated-entry")}</span>}</TableCell>
          </TableRow>)}
        </TableBody></Table></div>
        {readableSources.length === 0 && <p className={uiText.help}>{t("accounting-no-readable-source")}</p>}
      </>}
    </section>;

  const filtered = !!debounced.trim() || filter !== "all" || !!account;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <Input className="max-w-xs" type="search" aria-label={t("accounting-find-document")} placeholder={t("accounting-find-document")} value={query} onChange={(event) => setQuery(event.target.value)} />
      <Select value={filter} onValueChange={(value) => {
        if (value === "all" || value === "open" || value === "closed" || value === "unbalanced" || value === "closing") setFilter(value);
      }}><SelectTrigger aria-label={t("accounting-show")} className="w-56 max-sm:w-full max-sm:flex-1"><SelectValue /></SelectTrigger><SelectContent>
        {(["all", "open", "unbalanced", "closed", "closing"] as const).map((value) => <SelectItem key={value} value={value}>{t(`accounting-filter-${value}`)}</SelectItem>)}
      </SelectContent></Select>
      <Button variant="outline" onClick={() => setAscending((value) => !value)}><ArrowDownUp aria-hidden className="size-4" />{t(ascending ? "accounting-sort-oldest" : "accounting-sort-newest")}</Button>
      {account && <Button variant="outline" onClick={onClearAccount}><AccountNumber value={account} /> · {t("accounting-clear-account")}</Button>}
      {!listError && <span className={`ml-auto ${uiText.help}`}>{t("accounting-journals-total", { count: String(total) })}</span>}
    </div>
    {filter === "closing" && <p className={uiText.help}>{t("accounting-through-end", { date: formatTemporal(period?.period_end ?? "—") })}</p>}
    {listError ? <ErrorAlert>{listError}<RefreshButton className="ml-2" label={t("common-refresh")} loading={listLoading} onRefresh={() => setAttempt((value) => value + 1)} /></ErrorAlert>
      : listLoading && items.length === 0 ? <LoadingStatus className="p-6" label={t(account ? "accounting-loading-account" : "accounting-loading")} />
        : <>
          <div className={selected ? "grid items-start gap-4 max-md:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_32rem]" : undefined}>
          <div className="min-w-0 rounded-lg border [&_[data-slot=table-container]]:max-h-[calc(100dvh-13rem)] [&_[data-slot=table-container]]:overflow-y-auto"><Table><TableHeader className="sticky top-0 z-10 bg-background"><TableRow>
            <TableHead className="w-48">{t("accounting-date")}</TableHead><TableHead className="w-56">{t("accounting-document")}</TableHead><TableHead>{t("accounting-description-column")}</TableHead>
            <TableHead className="w-44 text-right">{t("accounting-amount")}</TableHead><TableHead className="w-36">{t("accounting-status")}</TableHead>
          </TableRow></TableHeader><TableBody>
            {items.map((journal) => { const balanced = isBalanced(amountOf(journal.balance)); return <TableRow key={journal.journal_id} className={selected === journal.journal_id ? "bg-muted" : undefined}>
              <TableCell className="whitespace-nowrap">{journal.first_posting_date ? <>{formatTemporal(journal.first_posting_date)}{journal.last_posting_date !== journal.first_posting_date && <> – {formatTemporal(journal.last_posting_date)}</>}</> : "—"}</TableCell>
              <TableCell><Button variant="link" className="h-auto px-0" aria-pressed={selected === journal.journal_id} onClick={() => setSelected(selected === journal.journal_id ? "" : journal.journal_id)}>{journal.journal_name}</Button></TableCell>
              <TableCell>{translateAccountingDescription(journal.description)}</TableCell>
              <TableCell className={uiTable.numericCell}>{balanced ? <>{amountOf(journal.total_debit)} {journal.currency}</> : <>{t("accounting-debit")} {amountOf(journal.total_debit)}<br />{t("accounting-credit")} {amountOf(journal.total_credit)} {journal.currency}</>}</TableCell>
              <TableCell><Badge variant={!balanced ? "destructive" : "outline"}>{t(journal.closed ? "accounting-closed" : balanced ? "accounting-balanced-open" : "accounting-unbalanced")}</Badge></TableCell>
            </TableRow>; })}
            {items.length === 0 && <TableRow><TableCell colSpan={5} className="p-8 text-center text-muted-foreground">{filtered ? t("accounting-no-journals") : <span className="inline-flex flex-wrap items-center justify-center gap-3">{t("accounting-no-journals-yet")}{onOpenPostings && <Button variant="outline" size="sm" onClick={onOpenPostings}>{t("accounting-open-postings-records")}</Button>}</span>}</TableCell></TableRow>}
          </TableBody></Table></div>
          {selected && detailPanel}
          </div>
          {(page > 0 || nextCursor) && <div className="flex flex-wrap items-center justify-end gap-3 text-sm"><Button variant="outline" disabled={page === 0 || listLoading} onClick={() => setCursors((current) => current.slice(0, -1))}>{t("gui-prev")}</Button><span>{page + 1} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}</span><Button variant="outline" disabled={!nextCursor || listLoading} onClick={() => setCursors((current) => [...current, nextCursor])}>{t("gui-next")}</Button></div>}
        </>}
  </div>;
}
