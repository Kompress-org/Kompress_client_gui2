import { useSyncExternalStore } from "react";
import { ExternalLink } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { recordHeading } from "@/modules/connect_tables/review/sourceState";
import { openRecord } from "@/modules/connect_tables/review/RecordButton";
import { rowLabel } from "@/modules/connect_tables/review/values";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { InboxView, ReceivedKind, type ReceivedDocument } from "../api";
import { RowLabels, StateText } from "./RowState";
import { hasProblem, importRoute, isImported, isOverdue, isRejected, rowState, yearOf, type Taken } from "./state";

const kinds: Partial<Record<ReceivedKind, string>> = {
  [ReceivedKind.CreditNote]: "received-kind-credit", [ReceivedKind.SelfBilling]: "received-kind-self",
};

export type RowActions = { open: (route: string) => void; importAgain: () => void };

/** Of a document that is not here yet only the electronic address of the sender is known. */
export function documentName(item: ReceivedDocument) {
  return item.document_id || (item.not_fetched && item.sender_participant_id ? tr("received-sender", { id: item.sender_participant_id }) : tr("postman-no-number"));
}

export function supplierName(item: ReceivedDocument) {
  return item.supplier_name || tr("postman-no-supplier");
}

/** With `reviewing` it is still being read how far the document is in the person's own tables. */
export function ReceivedLine({ profile, item, taken, reviewing, view, today, selected, select, mayImport, busy, actions }: {
  profile: string; item: ReceivedDocument; taken?: Taken; reviewing: boolean; view: InboxView; today: string;
  selected: boolean; select: (selected: boolean) => void; mayImport: boolean; busy: boolean; actions: RowActions;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const kind = kinds[item.kind];
  const state = rowState(item, taken);
  const unknown = reviewing && !taken;
  // The state itself names the year only when nothing more pressing stands there.
  const otherYear = state.kind !== "import" && state.kind !== "imported" && yearOf(taken);
  const overdue = isOverdue(item, today, unknown || isImported(taken));
  const reason = item.import_error ? translateError(item.import_error) : !item.settled && tr("einvoicing-unsettled");
  const deciding = view === InboxView.ToApprove;
  const openPage = () => actions.open(importRoute(item, yearOf(taken)));
  // The narrow row is a card. In the wide one every part has its own column of the list.
  return <li className={cn("col-span-full grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-3 py-2.5 @4xl:grid-cols-subgrid @4xl:items-center",
    selected && "bg-muted")}>
    <Checkbox className="mt-0.5 @4xl:mt-0" checked={selected} onCheckedChange={value => select(value === true)}
      aria-label={tr("received-select", { document: `${supplierName(item)} ${documentName(item)}` })} />
    <div className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
      <button type="button" className="min-w-0 cursor-pointer justify-self-start rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
        title={supplierName(item)} onClick={openPage}><bdi className="line-clamp-2">{supplierName(item)}</bdi></button>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-muted-foreground"><button type="button" className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
          onClick={openPage}><bdi>{documentName(item)}</bdi></button>{kind && ` · ${tr(kind)}`}{otherYear && ` · ${tr("received-belongs", { year: otherYear })}`}</span>
        <RowLabels profile={profile} item={item} />
      </div>
    </div>
    <span className="text-right font-medium whitespace-nowrap tabular-nums @4xl:col-start-4 @4xl:row-start-1">
      {item.total && tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}
    </span>
    <div className="col-span-2 col-start-2 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 @4xl:contents">
      <div className="flex basis-full flex-wrap items-baseline gap-x-3 tabular-nums @md:basis-auto @4xl:col-start-3 @4xl:row-start-1 @4xl:grid">
        <time dateTime={item.received_at} className="whitespace-nowrap">{formatLocalDateTime(item.received_at, "date")}</time>
        {item.due_date && <time dateTime={item.due_date} className={cn("whitespace-nowrap text-xs", overdue ? "font-medium text-destructive-text" : "text-muted-foreground")}>
          {tr(overdue ? "received-overdue" : "received-due", { date: formatTemporal(item.due_date) })}
        </time>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 @4xl:col-start-5 @4xl:row-start-1 @4xl:grid @4xl:min-w-32 @4xl:justify-items-start @4xl:pl-3">
        {!(unknown && (state.kind === "approved" || state.kind === "received")) && <StateText state={state} />}
      </div>
      <div className="ml-auto grid min-w-0 @4xl:col-start-6 @4xl:row-start-1 @4xl:ml-0 @4xl:min-w-38">
        {(deciding || !unknown) && <MainAction {...{ item, taken, deciding, mayImport, busy, actions }} />}
      </div>
    </div>
    {reason && <p className="col-span-2 col-start-2 text-warning-text @4xl:col-end-[-1]">{reason}</p>}
  </li>;
}

/**
 * The one button of a row. It opens the page of the invoice, where the person sees what is imported or decided. An imported one
 * leads to our record instead, and one that did not arrive whole is brought here again.
 */
function MainAction({ item, taken, deciding, mayImport, busy, actions }: {
  item: ReceivedDocument; taken?: Taken; deciding: boolean; mayImport: boolean; busy: boolean; actions: RowActions;
}) {
  const openPage = () => actions.open(importRoute(item, yearOf(taken)));
  if (deciding) return <Button size="sm" onClick={openPage}>{tr("received-check")}</Button>;
  if (hasProblem(item) && !item.record_id) return mayImport && <Button size="sm" disabled={busy} onClick={actions.importAgain}>
    {tr(item.not_fetched ? "postman-fetch-again" : item.settled ? "inbox-import-again" : "postman-finish")}
  </Button>;
  const state = taken?.state;
  if (state?.kind === "takenBy") return <Button size="sm" variant="link" className="px-0" onClick={openPage}>{tr("received-show-import")}</Button>;
  if (state?.kind !== "done") return <Button size="sm" variant={isRejected(item) ? "outline" : "default"} onClick={openPage}>{tr("received-import")}</Button>;
  const { profile, groups } = taken!.connection;
  const [record] = state.records;
  const label = () => {
    const heading = recordHeading(groups, record.table);
    // The row already shows the number once.
    return record.display === item.document_id ? heading : `${heading} ${rowLabel(record.display, record.row)}`;
  };
  return <Button size="sm" variant="link" className="h-auto min-h-8 max-w-48 px-0 whitespace-normal [overflow-wrap:anywhere]"
    onClick={() => record ? openRecord(profile, record.table, record.row, actions.open) : openPage()}>
    <bdi>{record ? label() : tr("received-show-import")}</bdi>{record && <ExternalLink aria-hidden />}
  </Button>;
}
