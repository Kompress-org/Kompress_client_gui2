import { useMemo, useState } from "react";
import { Search, SearchX, X } from "lucide-react";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentStatus, documentTitle, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { documentListStatus, hasSharedSource, listView, type DocumentView } from "@/documents/lib/recordDocuments";
import { translate as tr } from "@/i18n";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { cn } from "@/shared/utils/utils";

const statuses = ["all", "draft", "finalized"] as const;
type Status = typeof statuses[number];

function statusLabel(status: Status) {
  switch (status) {
    case "all": return tr("documents-all");
    case "draft": return tr("documents-drafts");
    case "finalized": return tr("record-documents-state-finalized");
  }
}

export function DocumentBrowser({ docs, name, shared, selected, disabled, busy, onOpen }: {
  docs: DocumentSnapshot[];
  name: (document: DocumentSnapshot) => string;
  /** The profile whose records every profile can use. */
  shared: string;
  selected: string;
  disabled: boolean;
  busy: boolean;
  onOpen: (id: string, view?: DocumentView) => void;
}) {
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const rows = useMemo(() => docs.map((doc) => ({ doc, title: documentTitle(doc), states: documentListStatus(documentStatus(doc), doc.history) })), [docs]);
  const query = filter.trim().toLocaleLowerCase();
  const matches = rows.filter(({ doc, title }) => !query ||
    `${title} #${doc.document_id} ${name(doc)}`.toLocaleLowerCase().includes(query)
    || doc.source_records.some((source) => `${source.table_name} #${source.record_id}`.toLocaleLowerCase().includes(query))
    || doc.data_json.toLocaleLowerCase().includes(query));
  const filtered = status === "all" ? matches : matches.filter((row) => row.states.matches(status));

  return (
    <section aria-label={tr("nav-documents")} className="@container/list min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="px-8" aria-label={tr("documents-filter-placeholder")} placeholder={tr("documents-filter-placeholder")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {filter && <Button variant="ghost" size="icon-xs" className="absolute right-1.5 top-1/2 -translate-y-1/2" aria-label={tr("gui-clear-filter")} onClick={() => setFilter("")}><X /></Button>}
        </div>
        <div className="grid w-full grid-cols-3 gap-1 @2xl/list:flex @2xl/list:w-auto">
          {statuses.map((item) => (
            <Button key={item} size="sm" className="min-w-0 gap-1 px-1.5 text-xs" variant={status === item ? "secondary" : "ghost"} aria-pressed={status === item} onClick={() => setStatus(item)}>
              <span className="truncate">{statusLabel(item)}</span>
              <span className="text-muted-foreground tabular-nums">{item === "all" ? matches.length : matches.filter((row) => row.states.matches(item)).length}</span>
            </Button>
          ))}
        </div>
      </div>
      {docs.length >= 500 && <p className="border-b px-3 py-2 text-xs text-muted-foreground">{tr("documents-workspace-limit")}</p>}
      <div className="max-h-[max(20rem,calc(100dvh-20rem))] overflow-auto">
        {busy && !docs.length ? <Skeleton className="m-3 h-28" /> : filtered.length ? (
          <table className="block w-full table-fixed text-left text-sm @2xl/list:table">
            <thead className="sticky top-0 z-10 hidden bg-muted text-xs text-muted-foreground @2xl/list:table-header-group">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                <th className="w-1/4">{tr("accounting-document")}</th>
                <th>{tr("documents-source")}</th>
                <th className="w-36">{tr("documents-status")}</th>
                <th className="w-44">{tr("documents-updated")}</th>
                <th className="w-24"><span className="sr-only">{tr("gui-open")}</span></th>
              </tr>
            </thead>
            <tbody className="block divide-y @2xl/list:table-row-group">
              {filtered.map(({ doc, title, states }) => {
                const id = doc.document_id;
                const current = id === selected;
                const source = name(doc);
                const view = listView(documentStatus(doc), doc.version_number, doc.history, status);
                const action = view === "draft" ? tr("documents-workspace-review") : tr("gui-open");
                return (
                  <tr key={id} className={cn("relative grid gap-1 p-3 hover:bg-accent focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring @2xl/list:table-row @2xl/list:[&>td]:p-3", current && "bg-accent text-accent-foreground")}>
                    <td className="min-w-0">
                      <button type="button" className="block w-full truncate text-left font-semibold outline-none after:absolute after:inset-0 enabled:cursor-pointer" aria-current={current || undefined} aria-label={`${action} · ${title} · ${source}`} disabled={disabled} onClick={() => onOpen(id, view)}>
                        {title}
                      </button>
                    </td>
                    <td className="min-w-0 text-muted-foreground" title={source}>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{source}</span>
                        {hasSharedSource(doc, shared) && <Badge variant="outline" className="shrink-0 text-muted-foreground">{tr("admin-global-label")}</Badge>}
                      </span>
                    </td>
                    <td>
                      <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} />
                      {states.pendingDraft && <p className="mt-1 text-xs text-warning-text">{tr("documents-pending-draft")}</p>}
                    </td>
                    <td className="text-xs text-muted-foreground">{formatLocalDateTime(doc.updated_at || doc.created_at, "minute")}</td>
                    <td aria-hidden className="text-xs font-medium text-primary-text @2xl/list:text-right">{action}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="space-y-2 p-6 text-center text-sm text-muted-foreground">
            <SearchX className="mx-auto size-5" />
            <p>{docs.length ? tr("msg-no-documents-match-the-filter") : tr("documents-empty")}</p>
            {(status !== "all" || filter) && <Button variant="outline" size="sm" onClick={() => { setFilter(""); setStatus("all"); }}>{tr("gui-clear-filter")}</Button>}
          </div>
        )}
      </div>
    </section>
  );
}
