import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import type { Int64 } from "@/shared/utils/int64";
import type { Connection } from "../api";
import { RecordButton } from "./RecordButton";
import { ReviewDocument } from "./ReviewDocument";
import { useConnections } from "./useConnections";
import { useDocuments, type Receipt } from "./useDocuments";
import { rowLabel } from "./values";
import { OpenYearButton, YearNote } from "./YearNote";

export function ReviewPanel({ profile, onSetup }: { profile: string; onSetup: () => void }) {
  const { connections, hasConnections, error, retry } = useConnections(profile);
  const [params, setParams] = useSearchParams();
  if (error) return <ErrorAlert>{error}<RefreshButton onRefresh={retry} /></ErrorAlert>;
  if (!connections) return <LoadingStatus label={tr("common-loading")} />;
  if (!connections.length) return <FeedbackAlert>{tr(hasConnections ? "connect-review-none-waiting" : "connect-review-no-connections")}
    <Button size="sm" variant="outline" onClick={onSetup}>{tr("connect-setup-tab")}</Button>
  </FeedbackAlert>;

  const name = params.get("connection") ?? connections[0].name;
  const connection = connections.find(item => item.name === name);
  const source = normalizeRecordId(params.get("source")) ?? undefined;
  return <section className="grid min-w-0 gap-4 text-sm [overflow-wrap:anywhere]">
    {connections.length > 1 && (!source || !connection) && <div className="flex flex-wrap items-center gap-2">
      <span>{tr("connect-review-connection")}</span>
      <Select value={connection?.name ?? ""} onValueChange={connection => setParams({ connection })}>
        <SelectTrigger aria-label={tr("connect-review-connection")} className="min-w-0 max-w-full">
          <SelectValue placeholder={tr("connect-review-choose")} />
        </SelectTrigger>
        <SelectContent>{connections.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>}
    {connection ? <Documents key={connection.name} profile={profile} connection={connection}
      source={source} />
      : <ErrorAlert>{tr("connect-review-unavailable")}</ErrorAlert>}
  </section>;
}

function Documents({ profile, connection, source }: { profile: string; connection: Connection; source?: Int64 }) {
  const { all, showAll, page, scope, refreshing, error, receipt, allowed, dismiss, back, open, refresh, hasNewer, hasOlder, newer, older } =
    useDocuments(profile, connection.name, source);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  }, [source, scope]);

  const written = new Map<Int64, Receipt["rows"]>();
  for (const row of receipt?.rows ?? []) {
    if (!written.has(row.table.id)) written.set(row.table.id, []);
    written.get(row.table.id)!.push(row);
  }
  return <div ref={top} className="@container grid min-w-0 gap-3">
    {receipt && <FeedbackAlert tone="success" descriptionClassName="gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        <strong className="text-foreground">{tr("connect-review-saved", { document: rowLabel(receipt.display, receipt.source) })}</strong>
        <Button size="icon-xs" variant="ghost" aria-label={tr("connect-review-dismiss")} onClick={dismiss}><X /></Button>
      </div>
      <div className="max-h-48 w-full divide-y overflow-auto">
        {Array.from(written, ([id, rows]) => {
          const table = rows[0].table;
          const created = rows.filter(row => row.created).length;
          return <div key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
            <strong className="min-w-0 flex-[1_1_10rem] font-medium text-foreground">{table.name}</strong>
            <span className="tabular-nums">{tr("connect-review-written", { created, updated: rows.length - created })}</span>
            {rows.length === 1 ? <RecordButton profile={profile} table={table} row={rows[0].row} label={tr("gui-open")} />
              : <details className="min-w-0"><summary className="cursor-pointer py-1 text-primary-text">{tr("gui-open")} ({rows.length})</summary>
                <ol className="list-decimal pl-6">
                  {rows.map((entry, index) => <li key={index}><RecordButton profile={profile} table={table} row={entry.row}
                    label={tr(entry.created ? "connect-review-created" : "connect-review-updated", { table: table.name })} /></li>)}
                </ol>
              </details>}
          </div>;
        })}
      </div>
    </FeedbackAlert>}
    {source ? <ReviewDocument key={source} profile={profile} connection={connection} source={source}
      onAllowed={allowed} openYear={year => open(source, year)} back={back} next={!!receipt} /> : <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">{tr(all ? "connect-review-documents" : "connect-review-waiting")}</h2>
        <span className="text-muted-foreground">{connection.name} → {profile}</span>
        <label className="flex items-center gap-2">
          <Switch checked={all} onCheckedChange={showAll} />
          {tr("connect-review-all")}
        </label>
        <RefreshButton loading={refreshing} disabled={refreshing} onRefresh={refresh} />
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert> : !page ? <LoadingStatus label={tr("common-loading")} />
        : !page.sources.length ? <FeedbackAlert>{tr(all ? "connect-review-empty" : "connect-review-none-waiting")}</FeedbackAlert>
        : <ul aria-busy={refreshing} className="min-w-0 divide-y rounded-lg border">
          <li className="hidden grid-cols-[1fr_9rem_8rem_15rem] gap-3 rounded-t-lg bg-muted px-4 py-2 font-medium text-foreground @3xl:grid">
            <span>{tr("connect-review-document")}</span>
            <span className="text-right">{tr("connect-review-linked")}</span>
            <span className="text-right">{tr("connect-review-omitted")}</span>
          </li>
          {page.sources.map(item => <li key={item.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-cursorline hover:text-cursorline-foreground @3xl:grid-cols-[1fr_9rem_8rem_15rem]">
            <p className="col-span-2 grid gap-1 font-medium @3xl:col-span-1">
              <bdi>{rowLabel(item.display, item.id)}</bdi>
              {item.other_year && <YearNote year={item.other_year} />}
            </p>
            <span className="tabular-nums @3xl:text-right"><span className="text-muted-foreground @3xl:hidden">{tr("connect-review-linked")} </span>
              {tr("connect-review-shared", { part: item.linked, total: item.rows })}</span>
            <span className="col-start-1 tabular-nums @3xl:col-auto @3xl:text-right"><span className="text-muted-foreground @3xl:hidden">{tr("connect-review-omitted")} </span>{item.left_out}</span>
            <div className="col-start-2 row-span-2 row-start-2 max-w-48 justify-self-end text-right @3xl:col-auto @3xl:row-auto @3xl:max-w-full">
              {item.taken_by ? <span className="text-muted-foreground">{tr("connect-review-taken-by", { year: item.taken_by })}</span>
                : item.other_year?.profile ? <div className="flex flex-col items-end gap-1">
                  <OpenYearButton disabled={refreshing} year={item.other_year.profile} onOpen={year => open(item.id, year)} />
                  <Button size="sm" variant="link" className="h-auto max-w-full whitespace-normal" disabled={refreshing} onClick={() => open(item.id)}>
                    {tr("connect-review-open-here")}
                  </Button>
                </div>
                : <Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal" disabled={refreshing} onClick={() => open(item.id)}>
                  {tr(item.linked + item.left_out === item.rows ? "gui-open" : "connect-review-open")}<ChevronRight />
                </Button>}
            </div>
          </li>)}
        </ul>}
      {(hasNewer || hasOlder) && <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="outline" disabled={refreshing || !hasNewer} onClick={newer}>
          <ChevronLeft />{tr("connect-review-newer")}
        </Button>
        <Button size="sm" variant="outline" disabled={refreshing || !hasOlder} onClick={older}>
          {tr("connect-review-older")}<ChevronRight />
        </Button>
      </div>}
    </>}
  </div>;
}
