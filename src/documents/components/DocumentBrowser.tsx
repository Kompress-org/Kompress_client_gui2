import { useMemo, useState, useSyncExternalStore } from "react";
import { Search, SearchX, X } from "lucide-react";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentStatus, documentTitle, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { InvoiceSendingStatus } from "./InvoiceSendingStatus";
import type { InvoiceSendings, SendingLookup } from "@/documents/lib/invoiceSending";
import { documentListStatus } from "@/documents/lib/recordDocuments";
import type { InvoicesNeedingAction } from "@/documents/useInvoicesNeedingAction";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { cn } from "@/shared/utils/utils";

const statuses = ["all", "draft", "finalized", "action"] as const;
type Status = typeof statuses[number];

function statusLabel(status: Status) {
  switch (status) {
    case "all": return tr("documents-all");
    case "draft": return tr("documents-drafts");
    case "action": return tr("documents-xml-filter-action");
    case "finalized": return tr("record-documents-state-finalized");
  }
}

function listRow(doc: DocumentSnapshot, sending: SendingLookup) {
  return { doc, title: documentTitle(doc), states: documentListStatus(documentStatus(doc), doc.history), sending };
}

export function DocumentBrowser({ docs, truncated, sendings, needingAction, name, selected, disabled, busy, onOpen }: {
  docs: DocumentSnapshot[];
  truncated: boolean;
  sendings: InvoiceSendings;
  needingAction: InvoicesNeedingAction;
  name: (document: DocumentSnapshot) => string;
  selected: string;
  disabled: boolean;
  busy: boolean;
  onOpen: (id: string, revision?: number) => void;
}) {
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const version = useSyncExternalStore(sendings.subscribe, sendings.version);
  const rows = useMemo(() => docs.map(doc => listRow(doc, sendings.lookup(doc))), [docs, sendings, version]);
  // This list comes from the server, so it also covers invoices missing from `docs`.
  const actionRows = useMemo(() => needingAction.invoices.map(item => listRow(item.document, item.sending)), [needingAction.invoices]);
  const query = filter.trim().toLocaleLowerCase();
  const matching = (items: typeof rows) => items.filter(({ doc, title }) => !query ||
    `${title} #${doc.document_id} ${name(doc)}`.toLocaleLowerCase().includes(query)
    || doc.source_records.some((source) => `${source.table_name} #${source.record_id}`.toLocaleLowerCase().includes(query))
    || doc.data_json.toLocaleLowerCase().includes(query));
  const matches = matching(rows);
  const hasInvoices = actionRows.length > 0 || !!needingAction.error || rows.some(row => row.sending !== null);
  const active = status === "action" && !hasInvoices ? "all" : status;
  const byStatus = (item: Status) => item === "action" ? matching(actionRows)
    : item === "all" ? matches : matches.filter(row => row.states.matches(item));
  const filtered = byStatus(active);
  const loading = active === "action" ? needingAction.busy : busy;

  return (
    <section aria-label={tr("nav-documents")} className="@container/list min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="px-8" aria-label={tr("documents-filter-placeholder")} placeholder={tr("documents-filter-placeholder")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {filter && <Button variant="ghost" size="icon-xs" className="absolute right-1.5 top-1/2 -translate-y-1/2" aria-label={tr("gui-clear-filter")} onClick={() => setFilter("")}><X /></Button>}
        </div>
        <div className={cn("grid w-full gap-1 @2xl/list:flex @2xl/list:w-auto", hasInvoices ? "grid-cols-2" : "grid-cols-3")}>
          {statuses.map((item) => (item !== "action" || hasInvoices) && (
            <Button key={item} size="sm" className="min-w-0 gap-1 px-1.5 text-xs" variant={active === item ? "secondary" : "ghost"} aria-pressed={active === item} onClick={() => setStatus(item)}>
              <span className="truncate">{statusLabel(item)}</span>
              <span className="text-muted-foreground tabular-nums">{item === "action" && needingAction.busy ? "…"
                : `${byStatus(item).length}${(item === "action" ? needingAction.next : truncated) ? "+" : ""}`}</span>
            </Button>
          ))}
        </div>
      </div>
      {active === "action" && needingAction.error && <ErrorAlert>{needingAction.error}</ErrorAlert>}
      {active !== "action" && truncated && <p role="status" className="p-3 text-xs text-warning-text">{tr("documents-truncated")}</p>}
      <div className="max-h-[max(20rem,calc(100dvh-20rem))] overflow-auto">
        {loading && !filtered.length ? <Skeleton className="m-3 h-28" /> : filtered.length ? (
          <table className="block w-full table-fixed text-left text-sm @2xl/list:table">
            <thead className="sticky top-0 z-10 hidden bg-muted text-xs text-muted-foreground @2xl/list:table-header-group">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                <th className="w-1/4">{tr("accounting-document")}</th>
                <th>{tr("documents-source")}</th>
                <th className="w-36">{tr("documents-status")}</th>
                <th className="w-44">{tr("documents-updated")}</th>
              </tr>
            </thead>
            <tbody className="block divide-y @2xl/list:table-row-group">
              {filtered.map(({ doc, title, states, sending }) => {
                const id = doc.document_id;
                const current = id === selected;
                // An unresolved outcome can belong to an issue before the latest one.
                const issue = sending && typeof sending === "object" ? sending.document_revision.expected_version_number : doc.version_number;
                const earlierIssue = issue === doc.version_number ? undefined : issue;
                const source = name(doc);
                return (
                  <tr key={id} className={cn("relative grid gap-1 p-3 hover:bg-accent focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring @2xl/list:table-row @2xl/list:[&>td]:p-3", current && "bg-accent text-accent-foreground")}>
                    <td className="min-w-0">
                      <button type="button" className="block w-full truncate text-left font-semibold outline-none after:absolute after:inset-0 enabled:cursor-pointer" aria-current={current || undefined} aria-label={`${title} · ${source}`} disabled={disabled} onClick={() => onOpen(id, earlierIssue)}>
                        {title}
                      </button>
                    </td>
                    <td className="truncate text-muted-foreground" title={source}>{source}</td>
                    <td>
                      <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} />
                      {sending && <InvoiceSendingStatus sending={sending} explained={active === "action"} />}
                      {states.pendingDraft && <p className="mt-1 text-xs text-warning-text">{tr("documents-pending-draft")}</p>}
                    </td>
                    <td className="text-xs text-muted-foreground">{formatLocalDateTime(doc.updated_at || doc.created_at, "minute")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : !(active === "action" && needingAction.error) && (
          <div className="space-y-2 p-6 text-center text-sm text-muted-foreground">
            <SearchX className="mx-auto size-5" />
            <p>{docs.length || active !== "all" ? tr("msg-no-documents-match-the-filter") : tr("documents-empty")}</p>
            {(active !== "all" || filter) && <Button variant="outline" size="sm" onClick={() => { setFilter(""); setStatus("all"); }}>{tr("gui-clear-filter")}</Button>}
          </div>
        )}
      </div>
      {active === "action" && needingAction.next && <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-sm">
        <span role="status">{tr("documents-xml-action-more")}</span>
        <Button size="sm" variant="outline" disabled={needingAction.busy} onClick={needingAction.more}>{tr("gui-load-more")}</Button>
      </div>}
    </section>
  );
}
