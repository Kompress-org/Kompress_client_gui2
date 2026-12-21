import { useMemo, useState, useSyncExternalStore } from "react";
import { Search, SearchX, X } from "lucide-react";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentStatus, documentTitle, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { InvoiceDeliveryStatus } from "./InvoiceDeliveryStatus";
import { awaitingSubmission, type InvoiceHistory } from "@/documents/lib/invoiceDelivery";
import { documentListStatus } from "@/documents/lib/recordDocuments";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { cn } from "@/shared/utils/utils";

const statuses = ["all", "draft", "finalized", "unsent"] as const;
type Status = typeof statuses[number];

function statusLabel(status: Status) {
  switch (status) {
    case "all": return tr("documents-all");
    case "draft": return tr("documents-drafts");
    case "unsent": return tr("documents-xml-filter-unsent");
    case "finalized": return tr("record-documents-state-finalized");
  }
}

export function DocumentBrowser({ docs, invoices, name, selected, disabled, busy, onOpen }: {
  docs: DocumentSnapshot[];
  invoices: InvoiceHistory;
  name: (document: DocumentSnapshot) => string;
  selected: string;
  disabled: boolean;
  busy: boolean;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const version = useSyncExternalStore(invoices.subscribe, invoices.version);
  const rows = useMemo(() => docs.map(doc => ({
    doc, title: documentTitle(doc), states: documentListStatus(documentStatus(doc), doc.history), delivery: invoices.lookup(doc),
  })), [docs, invoices, version]);
  const query = filter.trim().toLocaleLowerCase();
  const matches = rows.filter(({ doc, title }) => !query ||
    `${title} #${doc.document_id} ${name(doc)}`.toLocaleLowerCase().includes(query)
    || doc.source_records.some((source) => `${source.table_name} #${source.record_id}`.toLocaleLowerCase().includes(query))
    || doc.data_json.toLocaleLowerCase().includes(query));
  const hasInvoices = rows.some(row => row.delivery !== null);
  const loadingInvoices = matches.some(row => row.delivery?.status === "loading");
  const unavailable = matches.some(row => row.delivery?.status === "unavailable");
  const active = status === "unsent" && !hasInvoices ? "all" : status;
  const byStatus = (item: Status) => item === "all" ? matches : matches.filter(row =>
    item === "unsent" ? awaitingSubmission(row.delivery) : row.states.matches(item));
  const filtered = byStatus(active);

  return (
    <section aria-label={tr("nav-documents")} className="@container/list min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="px-8" aria-label={tr("documents-filter-placeholder")} placeholder={tr("documents-filter-placeholder")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {filter && <Button variant="ghost" size="icon-xs" className="absolute right-1.5 top-1/2 -translate-y-1/2" aria-label={tr("gui-clear-filter")} onClick={() => setFilter("")}><X /></Button>}
        </div>
        <div className={cn("grid w-full gap-1 @2xl/list:flex @2xl/list:w-auto", hasInvoices ? "grid-cols-2" : "grid-cols-3")}>
          {statuses.map((item) => (item !== "unsent" || hasInvoices) && (
            <Button key={item} size="sm" className="min-w-0 gap-1 px-1.5 text-xs" variant={active === item ? "secondary" : "ghost"} aria-pressed={active === item} onClick={() => setStatus(item)}>
              <span className="truncate">{statusLabel(item)}</span>
              <span className="text-muted-foreground tabular-nums">{item === "unsent" && loadingInvoices ? "…" : byStatus(item).length}</span>
            </Button>
          ))}
        </div>
      </div>
      {active === "unsent" && unavailable && <p role="status" className="p-3 text-xs text-warning-text">
        {tr("documents-xml-status-unavailable")}
      </p>}
      <div className="max-h-[max(20rem,calc(100dvh-20rem))] overflow-auto">
        {(busy && !docs.length) || (active === "unsent" && loadingInvoices && !filtered.length) ? <Skeleton className="m-3 h-28" /> : filtered.length ? (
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
              {filtered.map(({ doc, title, states, delivery }) => {
                const id = doc.document_id;
                const current = id === selected;
                const source = name(doc);
                return (
                  <tr key={id} className={cn("relative grid gap-1 p-3 hover:bg-accent focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring @2xl/list:table-row @2xl/list:[&>td]:p-3", current && "bg-accent text-accent-foreground")}>
                    <td className="min-w-0">
                      <button type="button" className="block w-full truncate text-left font-semibold outline-none after:absolute after:inset-0 enabled:cursor-pointer" aria-current={current || undefined} aria-label={`${title} · ${source}`} disabled={disabled} onClick={() => onOpen(id)}>
                        {title}
                      </button>
                    </td>
                    <td className="truncate text-muted-foreground" title={source}>{source}</td>
                    <td>
                      <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} />
                      {delivery && <InvoiceDeliveryStatus delivery={delivery} />}
                      {states.pendingDraft && <p className="mt-1 text-xs text-warning-text">{tr("documents-pending-draft")}</p>}
                    </td>
                    <td className="text-xs text-muted-foreground">{formatLocalDateTime(doc.updated_at || doc.created_at, "minute")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="space-y-2 p-6 text-center text-sm text-muted-foreground">
            <SearchX className="mx-auto size-5" />
            <p>{docs.length ? tr("msg-no-documents-match-the-filter") : tr("documents-empty")}</p>
            {(active !== "all" || filter) && <Button variant="outline" size="sm" onClick={() => { setFilter(""); setStatus("all"); }}>{tr("gui-clear-filter")}</Button>}
          </div>
        )}
      </div>
    </section>
  );
}
