import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { connectApi, type Allowed, type Connection, type Source } from "../api";
import { RecordButton } from "./RecordButton";
import { ReviewDocument } from "./ReviewDocument";
import { useConnections } from "./useConnections";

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

type Page = { sources: Source[]; next_before: number };
type Receipt = { display: string; rows: Allowed["rows"] };

function Documents({ profile, connection, source }: { profile: string; connection: Connection; source: number }) {
  const [, setParams] = useSearchParams();
  const [all, setAll] = useState(false);
  const [pages, setPages] = useState<number[]>([]);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  const advance = useRef(false);
  const top = useRef<HTMLDivElement>(null);
  const name = connection.name;

  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest" });
    if (source) return;
    let active = true;
    setError("");
    setPage(undefined);
    void connectApi.sources(profile, name, !all, pages.at(-1), 25).then(result => {
      if (!active) return;
      setPage(result);
      if (advance.current && result.sources.length) {
        setParams({ connection: name, source: String(result.sources[0].id) }, { replace: true });
      }
      advance.current = false;
    }, cause => {
      if (active) {
        advance.current = false;
        setError(translateError(cause));
      }
    });
    return () => { active = false; };
  }, [profile, name, source, all, pages, setParams]);

  function allowed(result: Receipt) {
    setReceipt(result);
    setAll(false);
    setPages([]);
    advance.current = true;
    setParams({ connection: name }, { replace: true });
  }

  return <div ref={top} className="grid min-w-0 gap-3">
    {receipt && <FeedbackAlert tone="success" descriptionClassName="gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        <strong className="text-foreground">{tr("connect-review-saved", { document: receipt.display })}</strong>
        <Button size="icon-xs" variant="ghost" aria-label={tr("connect-review-dismiss")} onClick={() => setReceipt(undefined)}><X /></Button>
      </div>
      <div className="flex max-h-40 min-w-0 max-w-full flex-wrap gap-2 overflow-auto">
        {receipt.rows.map(({ table, row, created }) => <RecordButton key={JSON.stringify([table.id, row])}
          profile={profile} table={table} row={row}
          label={tr(created ? "connect-review-created" : "connect-review-updated", { table: table.name })} />)}
      </div>
    </FeedbackAlert>}
    {source ? <>
      <Button className="justify-self-start" variant="outline" size="sm" onClick={() => setParams({ connection: name })}>
        <ArrowLeft />{tr("connect-review-documents")}
      </Button>
      <ReviewDocument key={source} profile={profile} connection={connection} source={source} onAllowed={allowed} />
    </> : <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold">{tr(all ? "connect-review-documents" : "connect-review-waiting")}</h2>
        <label className="flex items-center gap-2">
          <Switch checked={all} onCheckedChange={value => { setAll(value); setPages([]); }} />
          {tr("connect-review-all")}
        </label>
        <Button variant="outline" size="sm" onClick={() => setPages([...pages])}><RefreshCw />{tr("gui-refresh")}</Button>
      </div>
      {error ? <ErrorAlert>{error}</ErrorAlert> : !page ? <LoadingStatus label={tr("common-loading")} />
        : !page.sources.length ? <p className="text-muted-foreground">{tr(all ? "connect-review-empty" : "connect-review-none-waiting")}</p>
        : <ul className="min-w-0 divide-y rounded-lg border">
          {page.sources.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium"><bdi>{item.display}</bdi></p>
              <p className="text-muted-foreground">{tr("connect-review-count", { linked: item.linked, total: item.rows, omitted: item.left_out })}</p>
            </div>
            {item.taken_by ? <span>{tr("connect-review-taken-by", { year: item.taken_by })}</span>
              : <Button size="sm" variant="outline" onClick={() => setParams({ connection: name, source: String(item.id) })}>
                {tr("connect-review-open")}<ChevronRight />
              </Button>}
          </li>)}
        </ul>}
      {(pages.length > 0 || !!page?.next_before) && <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="outline" disabled={!pages.length} onClick={() => setPages(pages.slice(0, -1))}>
          <ChevronLeft />{tr("connect-review-newer")}
        </Button>
        <Button size="sm" variant="outline" disabled={!page?.next_before} onClick={() => page && setPages([...pages, page.next_before])}>
          {tr("connect-review-older")}<ChevronRight />
        </Button>
      </div>}
    </>}
  </div>;
}
