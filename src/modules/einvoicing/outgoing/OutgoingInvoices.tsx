import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, History as HistoryIcon } from "lucide-react";
import { toast } from "sonner";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { onRecordChanges } from "@/records/useRecordSync";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { amountOf } from "@/shared/utils/money";
import { switchProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { einvoicingApi, type Channel, type DraftKind, type PreparedInvoice, type XmlMappingSummary } from "../api";
import { sharedAttachmentTarget } from "../attachments";
import { useInvoicePages, usePreparedInvoices } from "../prepared/PreparedInvoices";
import { matchingInvoices, reviewTarget, reviewTemplate } from "../prepared/review";
import type { InvoiceTarget } from "../printed/model";
import { ManualInvoiceState, outgoingApi, type IssuedInvoice } from "./api";
import { DraftInvoice } from "./DraftInvoice";
import { History } from "./History";
import { IssuedDetails } from "./IssuedDetails";

export function InvoiceLine({ invoice, issue, open, onChoose, children }: {
  invoice: PreparedInvoice; issue?: IssuedInvoice; open: boolean; onChoose: () => void; children?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  return <article className="grid min-w-0 gap-2 p-3 text-sm">
    <button type="button" aria-expanded={open} onClick={onChoose}
      className="grid min-w-0 grid-cols-2 items-center gap-2 rounded-md p-1 text-left hover:bg-accent @3xl:grid-cols-[minmax(0,1.5fr)_auto_auto_minmax(0,1fr)]">
      <span className="min-w-0">
        <bdi className="block font-medium">{invoice.number || tr("postman-no-number")}</bdi>
        <bdi>{invoice.customer}</bdi>
        {invoice.source_profile && <bdi className="block text-xs text-muted-foreground">{invoice.source_profile}</bdi>}
      </span>
      <time dateTime={invoice.issue_date} className="text-muted-foreground tabular-nums">{formatTemporal(invoice.issue_date)}</time>
      <span className="flex flex-wrap gap-1">
        <Badge variant={issue ? "secondary" : "outline"}>{tr(issue ? "outgoing-issued" : "outgoing-draft")}</Badge>
        <Badge variant="outline">{tr(issue?.state === ManualInvoiceState.MarkedSent ? "outgoing-marked" : "outgoing-unmarked")}</Badge>
      </span>
      <span className="flex min-w-0 items-center justify-end gap-2 tabular-nums">
        {invoice.total && tr("postman-money", { amount: amountOf(invoice.total), currency: invoice.total.currency })}
        <ChevronDown aria-hidden className={open ? "size-4 shrink-0 rotate-180" : "size-4 shrink-0"} />
      </span>
    </button>
    {invoice.unreadable && !issue && <p className="text-warning-text">{tr("postman-unreadable")}</p>}
    {open && <div className="grid min-w-0 grid-cols-1 gap-3 border-t px-1 pt-3">{children}</div>}
  </article>;
}

function useAttachment(profile: string, setup?: Channel, table?: string) {
  const [files, setFiles] = useState<{ setup: Channel; target: ReturnType<typeof sharedAttachmentTarget> }>();
  useEffect(() => {
    setFiles(undefined);
    if (!setup || !table) return;
    let active = true;
    const names = [setup.mapping, ...setup.layouts.map(layout => layout.mapping)];
    void Promise.all(names.map(name => einvoicingApi.xmlMapping(profile, name))).then(details => {
      if (active && details.every((mapping, index) => mapping.profile_name === profile
        && mapping.name === names[index] && mapping.table_name === table)) {
        setFiles({ setup, target: sharedAttachmentTarget(details) });
      }
    }).catch(() => { /* Mapping details are optional for users with read-only access. */ });
    return () => { active = false; };
  }, [profile, setup, table]);
  return files && files.setup === setup ? files.target : undefined;
}

export function OutgoingInvoices({ active, profile, setup, channels, mappings, openPostman }: {
  active: boolean; openPostman: () => void; setup?: Channel; profile: string; channels: Channel[]; mappings: XmlMappingSummary[];
}) {
  const [params] = useSearchParams();
  const [requested, setRequested] = useState(() => params.get("review") === "1" && params.has("reviewInvoice"));
  const [year, setYear] = useState(() => requested ? "" : params.get("year") ?? "");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const [history, setHistory] = useState(false);
  const [filter, setFilter] = useState("");
  useEffect(() => { if (!active) setHistory(false); }, [active]);
  const sourceTable = mappings.find(item => item.name === setup?.mapping)?.table_name;
  const recordId = requested ? reviewTarget(params, profile, sourceTable) : selection;
  const attachment = useAttachment(profile, setup, sourceTable);
  const mayAttach = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const navigate = useNavigate();
  const draftKeys = useRef(new Map<string, string>());
  const creatingDraft = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function createDraft(target: InvoiceTarget, route: Channel | undefined, kind: DraftKind) {
    const table = mappings.find(item => item.name === route?.mapping)?.table_name;
    const source = JSON.stringify(target);
    if (creatingDraft.current.has(source)) return;
    if (!table) throw new Error(tr("msg-cannot-open-the-selected-record"));
    creatingDraft.current.add(source);
    try {
      const key = JSON.stringify([target, kind]);
      const operation = draftKeys.current.get(key) ?? crypto.randomUUID();
      draftKeys.current.set(key, operation);
      const draft = await einvoicingApi.createDraft(profile, target, kind, operation);
      if (!alive.current) return;
      if (!useWorkspace.getState().openExactRecord(profile, table, draft.record_id)) {
        throw new Error(tr("msg-cannot-open-the-selected-record"));
      }
      draftKeys.current.delete(key);
      navigate("/record?view=form");
    } finally { creatingDraft.current.delete(source); }
  }

  const prepared = usePreparedInvoices(profile, setup);
  const issued = useInvoicePages(useMemo(() => profile
    ? (before: string) => outgoingApi.issued(profile, before) : undefined, [profile]));
  const loadPrepared = prepared.load;
  const loadIssued = issued.load;
  const refresh = useCallback(() => Promise.all([loadPrepared(), loadIssued()]), [loadPrepared, loadIssued]);
  useEffect(() => onRecordChanges((_activeProfile, rows) => {
    if (!rows || (sourceTable && rows.has(sourceTable))) void refresh();
    return false;
  }), [refresh, sourceTable]);

  const byRecord = new Map(issued.invoices.map(issue => [issue.invoice?.record_id, issue]));
  const rows = [
    ...prepared.invoices.filter(invoice => !byRecord.has(invoice.record_id)),
    ...issued.invoices.flatMap(issue => issue.invoice ? [issue.invoice] : []),
  ];
  const visible = requested ? rows.filter(row => row.record_id === recordId) : matchingInvoices(rows, year, query);
  const loading = prepared.loading || issued.loading;
  const older = prepared.older !== "0" || issued.older !== "0";
  const openTemplates = mayAttach ? async (year: string) => {
    if (year && !await switchProfile(year)) return;
    navigate("/documents?section=templates");
  } : undefined;
  function choose(id: string) {
    setRequested(false);
    setSelection(id);
  }

  return <section className="@container grid min-w-0 grid-cols-1 gap-3 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-lg font-semibold">{tr("outgoing-title")}</h2>
      <Button variant="outline" aria-expanded={history} onClick={() => setHistory(!history)}>
        <HistoryIcon />{tr(history ? "outgoing-back" : "outgoing-history")}
      </Button>
      {!history && <RefreshButton loading={loading} onRefresh={refresh} />}
    </div>
    {history && active ? <History profile={profile} setup={setup} channels={channels} filter={channels.some(channel => channel.name === filter) ? filter : ""} onFilter={setFilter}
      createDraft={createDraft} onRecovered={() => void refresh()} openPostman={openPostman} /> : <>
      <p className="text-sm text-muted-foreground">{tr("outgoing-intro")}</p>
      {prepared.error && <ErrorAlert>{prepared.error}</ErrorAlert>}
      {issued.error && <ErrorAlert>{issued.error}</ErrorAlert>}
      {requested ? <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => choose("")}>{tr("outgoing-back")}</Button>
        {!visible.length && !loading && <p className="text-sm text-muted-foreground">
          {tr(recordId && older ? "documents-workspace-older" : "documents-workspace-gone")}
        </p>}
      </div> : <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-sm" type="search" value={query} aria-label={tr("documents-workspace-search")}
          placeholder={tr("documents-workspace-search")} onChange={event => { setQuery(event.target.value); choose(""); }} />
        {year && <>
          <span className="text-sm">{tr("documents-workspace-choose-year", { year })}</span>
          <Button size="sm" variant="outline" onClick={() => { setYear(""); choose(""); }}>{tr("gui-clear-filter")}</Button>
        </>}
      </div>}
      {loading && <LoadingStatus label={tr("common-loading")} />}
      {!requested && !loading && !visible.length && !prepared.error && !issued.error &&
        <p className="text-sm text-muted-foreground">{tr(rows.length ? "msg-no-documents-match-the-filter" : "outgoing-empty")}</p>}
      {!!visible.length && <div className="grid min-w-0 divide-y rounded-lg border">
        {visible.map(invoice => {
          const issue = byRecord.get(invoice.record_id);
          const open = recordId === invoice.record_id;
          return <InvoiceLine key={invoice.record_id} invoice={invoice} issue={issue} open={open}
            onChoose={() => choose(open ? "" : invoice.record_id)}>
            {!loading && (issue
              ? <IssuedDetails profile={profile} invoice={invoice} issue={issue} mayMark={issued.mayMarkSent && !issued.error}
                openTemplates={openTemplates} createDraft={kind => createDraft({ Record: invoice.record_id }, setup, kind)}
                onMarked={() => { toast.success(tr("outgoing-marked")); void refresh(); }} />
              : !prepared.error && <DraftInvoice profile={profile} table={sourceTable} invoice={invoice}
                initialTemplate={requested && params.has("reviewTemplate") ? reviewTemplate(params, invoice) : undefined}
                attachment={attachment} mayIssue={prepared.mayIssue} openTemplates={openTemplates}
                onIssued={() => { toast.success(tr("outgoing-issued")); void refresh(); }} />)}
          </InvoiceLine>;
        })}
      </div>}
      {older && (!requested || !visible.length) && <Button size="sm" variant="outline" className="justify-self-start" disabled={loading}
        onClick={() => {
          if (prepared.older !== "0") void loadPrepared(prepared.older);
          if (issued.older !== "0") void loadIssued(issued.older);
        }}>{tr("gui-load-more")}</Button>}
    </>}
  </section>;
}
