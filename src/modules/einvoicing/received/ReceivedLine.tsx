import { useSyncExternalStore } from "react";
import { translate as tr, translateError } from "@/i18n";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { ReceivedKind, type ReceivedDocument } from "../api";
import { RowLabels, StateText } from "./RowState";
import { invoiceRoute, isDeleted, isOverdue, rowState } from "./state";

const kinds: Partial<Record<ReceivedKind, string>> = {
  [ReceivedKind.CreditNote]: "received-kind-credit", [ReceivedKind.SelfBilling]: "received-kind-self", [ReceivedKind.DebitNote]: "received-read-debit-note",
};

/** Of a document that is not here yet only the electronic address of the sender is known. */
export function documentName(item: ReceivedDocument) {
  return item.document_id || (item.not_fetched && item.sender_participant_id ? tr("received-sender", { id: item.sender_participant_id }) : tr("postman-no-number"));
}

export function supplierName(item: ReceivedDocument) {
  return item.supplier_name || tr("postman-no-supplier");
}

export function ReceivedLine({ profile, year, item, today, selected, select, open }: {
  profile: string; year: string; item: ReceivedDocument; today: string; selected: boolean; select: (selected: boolean) => void; open: (route: string) => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const kind = kinds[item.kind];
  const state = rowState(item, year);
  const overdue = isOverdue(item, today);
  const reason = state.kind === "problem" && (item.import_error ? translateError(item.import_error) : !item.settled ? tr("einvoicing-unsettled") : isDeleted(item) && tr("received-deleted"));
  const openPage = () => open(invoiceRoute(item));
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
          onClick={openPage}><bdi>{documentName(item)}</bdi></button>{kind && ` · ${tr(kind)}`}</span>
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
        <StateText state={state} />
        {state.kind === "approved" && state.left && <span className="text-warning-text tabular-nums">{tr("received-state-part", state.left)}</span>}
        {state.kind === "approved" && state.changed && <span className="text-warning-text">{tr("received-changed-since")}</span>}
      </div>
      <Button size="sm" variant="outline" className="ml-auto @4xl:col-start-6 @4xl:row-start-1 @4xl:ml-0" onClick={openPage}>{tr("gui-open")}</Button>
    </div>
    {reason && <p className="col-span-2 col-start-2 text-warning-text @4xl:col-end-[-1]">{reason}</p>}
  </li>;
}
