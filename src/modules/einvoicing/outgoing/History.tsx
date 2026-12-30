import { useCallback, useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { DocumentSource, DraftKind, einvoicingApi, type Channel, type Delivery } from "../api";
import { ChannelPicker, PostmanName, type HistoryFilter } from "../ChannelPicker";
import { DeliveryRecovery } from "../DeliveryRecovery";
import { DeliveryResult, DeliveryTrackingPanel } from "../postman/DeliveryTracking";
import { InvoicePdf } from "../postman/InvoicePdf";
import { deliveryEnvironment, type PostmanProblem } from "../postman/model";
import { OriginalDocument } from "../postman/OriginalDocument";
import { ProblemNotice } from "../postman/ProblemNotice";
import { DocumentPdfDialog, type PdfEdition } from "../printed/DocumentPdf";
import type { InvoiceTarget } from "../printed/model";
import { PrintedInvoices, usePrintedInvoices } from "../printed/PrintedInvoices";
import { useInvoiceAction } from "../useInvoiceAction";

type HistoryProps = HistoryFilter & {
  profile: string; setup?: Channel; channels: Channel[]; openPostman: () => void;
  createDraft: (target: InvoiceTarget, route: Channel | undefined, kind: DraftKind) => Promise<void>;
  onRecovered: () => void;
};

function DeliveryEntry({ profile, delivery, channel, createDraft, onRecovered, openPdf }: {
  profile: string; delivery: Delivery; channel?: Channel; createDraft: HistoryProps["createDraft"];
  onRecovered: () => void; openPdf: (pdf: PdfEdition) => void;
}) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useInvoiceAction();
  return <div className="flex flex-wrap gap-3 rounded-md border p-2 text-sm">
    <PostmanName name={delivery.channel} channel={channel} environment={deliveryEnvironment(delivery) || undefined} />
    <span>{formatLocalDateTime(delivery.created_at)}</span><bdi>{delivery.number || "#" + delivery.record_id}</bdi>
    <DeliveryResult delivery={delivery} />
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
    {delivery.draft_kinds.map(kind => <Button key={kind} size="sm" variant="outline" disabled={busy}
      onClick={() => run(() => createDraft({ Delivery: delivery.id }, channel, kind))}>
      {tr(kind === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
    </Button>)}
    <DeliveryTrackingPanel profile={profile} delivery={delivery} open={open} toggle={() => setOpen(!open)}
      mayReadAccount={channel?.account?.may_read_account} />
    {delivery.printed && <Button size="sm" variant="outline" onClick={() => {
      if (delivery.printed) openPdf({ document: delivery.printed, number: delivery.number });
    }}>{tr("printed-open")}</Button>}
    <InvoicePdf profile={profile} item={delivery} channel={channel} />
    <OriginalDocument source={DocumentSource.Delivery} profile={profile} item={delivery} />
    <DeliveryRecovery profile={profile} delivery={delivery} busy={busy}
      run={work => run(async () => { await work(); onRecovered(); })} />
  </div>;
}

/** Only an explicit visit to history can refresh tracking with the postman. */
export function History({ profile, setup, channels, filter, onFilter, openPostman, createDraft, onRecovered }: HistoryProps) {
  const [pdf, setPdf] = useState<PdfEdition>();
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [following, setFollowing] = useState<PostmanProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [older, setOlder] = useState("0");
  const printed = usePrintedInvoices(profile, setup);
  const sequence = useRef(0);
  const load = useCallback(async (before = "0") => {
    if (!channels.length) return;
    const read = ++sequence.current;
    setRefreshing(true); setError("");
    try {
      const page = await einvoicingApi.einvoicingDeliveries(profile, filter, before);
      if (sequence.current !== read) return;
      setDeliveries(items => before === "0" ? page.deliveries : [...items, ...page.deliveries]);
      if (before === "0") setFollowing(page.problem);
      setOlder(page.next_before_id);
    } catch (cause) {
      if (sequence.current === read) setError(translateError(cause));
    } finally { if (sequence.current === read) setRefreshing(false); }
  }, [profile, channels.length, filter]);
  useEffect(() => {
    setDeliveries([]); setFollowing(null); setOlder("0");
    void load();
    return () => { sequence.current++; };
  }, [load]);

  return <section className="grid min-w-0 grid-cols-1 gap-3">
    {channels.length > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{tr("einvoicing-deliveries")}</h2>
        <ChannelPicker channels={channels} filter={filter} onFilter={onFilter} disabled={refreshing} />
        <RefreshButton loading={refreshing} onRefresh={() => load()} />
      </div>
      {following && <ProblemNotice problem={following} stopped="postman-following-stopped" openPostman={openPostman} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!refreshing && !error && !deliveries.length && <p className="text-muted-foreground">{tr("einvoicing-no-deliveries")}</p>}
      {deliveries.map(delivery => <DeliveryEntry key={delivery.id} profile={profile} delivery={delivery}
        channel={channels.find(item => item.name === delivery.channel)} createDraft={createDraft} openPdf={setPdf}
        onRecovered={() => { onRecovered(); void load(); }} />)}
      {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={refreshing}
        onClick={() => load(older)}>{tr("gui-load-more")}</Button>}
    </>}
    {setup && <PrintedInvoices pages={printed} openPdf={setPdf}
      createDraft={(record, kind) => createDraft({ Record: record }, setup, kind)} />}
    {pdf && <DocumentPdfDialog {...pdf} onClose={() => setPdf(undefined)} />}
  </section>;
}
