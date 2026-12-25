import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import type { Connection } from "../api";
import { RecordButton } from "./RecordButton";
import { ReviewDocument } from "./ReviewDocument";
import { useConnections } from "./useConnections";
import { useDocuments } from "./useDocuments";
import { rowLabel } from "./values";

export function ReviewPanel({ profile }: { profile: string }) {
  const { connections, error, retry } = useConnections(profile);
  const [params, setParams] = useSearchParams();
  if (error) return <ErrorAlert>{error}<Button size="sm" onClick={retry}>{tr("common-retry")}</Button></ErrorAlert>;
  if (!connections) return <LoadingStatus label={tr("common-loading")} />;
  if (!connections.length) return <FeedbackAlert>{tr("connect-review-no-connections")}</FeedbackAlert>;

  const name = params.get("connection") ?? connections[0].name;
  const connection = connections.find(item => item.name === name);
  const source = Number(params.get("source"));
  return <section className="grid min-w-0 gap-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      <span>{tr("connect-review-connection")}</span>
      <Select value={connection?.name ?? ""} onValueChange={connection => setParams({ connection })}>
        <SelectTrigger aria-label={tr("connect-review-connection")} className="min-w-0 max-w-full">
          <SelectValue placeholder={tr("connect-review-choose")} />
        </SelectTrigger>
        <SelectContent>{connections.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {connection ? <Documents key={connection.name} profile={profile} connection={connection}
      source={Number.isSafeInteger(source) && source > 0 ? source : 0} />
      : <ErrorAlert>{tr("connect-review-unavailable")}</ErrorAlert>}
  </section>;
}

function Documents({ profile, connection, source }: { profile: string; connection: Connection; source: number }) {
  const { all, showAll, page, error, receipt, allowed, dismiss, back, open, refresh, hasNewer, newer, older } =
    useDocuments(profile, connection.name, source);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  }, [source, page]);

  return <div ref={top} className="grid min-w-0 gap-3">
    {receipt && <FeedbackAlert tone="success" descriptionClassName="gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        <strong className="text-foreground">{tr("connect-review-saved", { document: rowLabel(receipt.display, receipt.source) })}</strong>
        <Button size="icon-xs" variant="ghost" aria-label={tr("connect-review-dismiss")} onClick={dismiss}><X /></Button>
      </div>
      <ol className="max-h-40 min-w-0 max-w-full list-decimal overflow-auto pl-6">
        {receipt.rows.map(({ table, row, created }, index) => <li key={index}>
          <RecordButton profile={profile} table={table} row={row}
            label={tr(created ? "connect-review-created" : "connect-review-updated", { table: table.name })} />
        </li>)}
      </ol>
    </FeedbackAlert>}
    {source ? <>
      <Button className="justify-self-start" variant="outline" size="sm" onClick={back}>
        <ArrowLeft />{tr("connect-review-documents")}
      </Button>
      <ReviewDocument key={source} profile={profile} connection={connection} source={source} onAllowed={allowed} />
    </> : <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold">{tr(all ? "connect-review-documents" : "connect-review-waiting")}</h2>
        <label className="flex items-center gap-2">
          <Switch checked={all} onCheckedChange={showAll} />
          {tr("connect-review-all")}
        </label>
        <Button variant="outline" size="sm" onClick={refresh}><RefreshCw />{tr("gui-refresh")}</Button>
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert> : !page ? <LoadingStatus label={tr("common-loading")} />
        : !page.sources.length ? <p className="text-muted-foreground">{tr(all ? "connect-review-empty" : "connect-review-none-waiting")}</p>
        : <ul className="min-w-0 divide-y rounded-lg border">
          {page.sources.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium"><bdi>{rowLabel(item.display, item.id)}</bdi></p>
              <p className="text-muted-foreground">{tr("connect-review-count", { linked: item.linked, total: item.rows, omitted: item.left_out })}</p>
            </div>
            {item.taken_by ? <span>{tr("connect-review-taken-by", { year: item.taken_by })}</span>
              : <Button size="sm" variant="outline" onClick={() => open(item.id)}>
                {tr("connect-review-open")}<ChevronRight />
              </Button>}
          </li>)}
        </ul>}
      {(hasNewer || !!page?.next_before) && <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="outline" disabled={!hasNewer} onClick={newer}>
          <ChevronLeft />{tr("connect-review-newer")}
        </Button>
        <Button size="sm" variant="outline" disabled={!page?.next_before} onClick={older}>
          {tr("connect-review-older")}<ChevronRight />
        </Button>
      </div>}
    </>}
  </div>;
}
