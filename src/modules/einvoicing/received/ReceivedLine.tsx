import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, ExternalLink, Eye } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { recordHeading } from "@/modules/connect_tables/review/sourceState";
import { openRecord } from "@/modules/connect_tables/review/RecordButton";
import { rowLabel } from "@/modules/connect_tables/review/values";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { amountOf } from "@/shared/utils/money";
import { cn } from "@/shared/utils/utils";
import { Advanced } from "../Advanced";
import { OriginalDocument } from "../postman/OriginalDocument";
import { CopyKind, CopyState, InboxView, OriginalFile, ReceivedKind, XmlLinkMiss, type Channel, type ReceivedDocument } from "../api";
import { summaryText } from "../answers/model";
import { Act } from "../answers/offers";
import { ProviderCapability } from "../postman/model";
import { ReceivedFiles } from "./ReceivedFiles";
import { RowLabels, StateText } from "./RowState";
import { storedName } from "./saving";
import { hasProblem, importRoute, isImported, isOverdue, offersAnswers, pdfAccess, PdfAccess, rowState, waitsForApproval, yearOf, type Taken } from "./state";

const kinds: Partial<Record<ReceivedKind, string>> = {
  [ReceivedKind.CreditNote]: "received-kind-credit", [ReceivedKind.SelfBilling]: "received-kind-self",
};

export type RowActions = {
  open: (route: string) => void;
  saveXml: () => void;
  decide: (act: Act) => void;
  importAgain: () => void;
};

/** Of a document that is not here yet only the electronic address of the sender is known. */
export function documentName(item: ReceivedDocument) {
  return item.document_id || (item.not_fetched && item.sender_participant_id ? tr("received-sender", { id: item.sender_participant_id }) : tr("postman-no-number"));
}

export function supplierName(item: ReceivedDocument) {
  return item.supplier_name || tr("postman-no-supplier");
}

/** With `reviewing` it is still being read how far the document is in the person's own tables. */
export function ReceivedLine({ profile, item, channel, taken, reviewing, view, today, selected, select, mayAnswer, busy, actions, details }: {
  profile: string; item: ReceivedDocument; channel?: Channel; taken?: Taken; reviewing: boolean; view: InboxView; today: string;
  selected: boolean; select: (selected: boolean) => void; mayAnswer: boolean; busy: boolean; actions: RowActions; details?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [expanded, setExpanded] = useState(false);
  const kind = kinds[item.kind];
  const state = rowState(item, taken);
  const unknown = reviewing && !taken;
  // The state itself names the year only when nothing more pressing stands there.
  const otherYear = state.kind !== "import" && state.kind !== "imported" && yearOf(taken);
  const overdue = isOverdue(item, today, unknown || isImported(taken));
  const several = item.unfilled_links.some(link => link.reason === XmlLinkMiss.Several);
  const reasons = [item.import_error ? translateError(item.import_error) : !item.settled && tr("einvoicing-unsettled"), several && tr("postman-several")].filter(Boolean);
  const approving = mayAnswer && waitsForApproval(item) && offersAnswers(item, channel);
  // Where the person came to approve, that is the main thing to do.
  const approveFirst = approving && view === InboxView.ToApprove;
  const hasPdf = pdfAccess(item, channel) !== PdfAccess.None;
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
      <div className="flex flex-wrap items-baseline gap-x-3 tabular-nums @4xl:col-start-3 @4xl:row-start-1 @4xl:grid">
        <time dateTime={item.received_at} className="whitespace-nowrap">{formatLocalDateTime(item.received_at, "date")}</time>
        {item.due_date && <time dateTime={item.due_date} className={cn("whitespace-nowrap text-xs", overdue ? "font-medium text-destructive-text" : "text-muted-foreground")}>
          {tr(overdue ? "received-overdue" : "received-due", { date: formatTemporal(item.due_date) })}
        </time>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 @4xl:col-start-5 @4xl:row-start-1 @4xl:grid @4xl:min-w-32 @4xl:justify-items-start @4xl:pl-3">
        {!(unknown && (state.kind === "approved" || state.kind === "received")) && <StateText state={state} />}
        {approving && <div className="flex gap-1">
          <Button size="xs" variant={approveFirst ? "default" : "outline"} disabled={busy} onClick={() => actions.decide(Act.Approve)}>{tr("received-approve")}</Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => actions.decide(Act.Reject)}>{tr("postman-reject")}</Button>
        </div>}
      </div>
      <div className="ml-auto flex items-center gap-2 @4xl:contents">
        <div className="flex justify-end @4xl:col-start-6 @4xl:row-start-1">
          {!item.not_fetched && <>
            <Button size="sm" variant="ghost" className="px-1.5" title={tr(hasPdf ? "received-show-pdf" : "received-show-readable")}
              aria-label={tr(hasPdf ? "received-show-pdf" : "received-show-readable")} onClick={() => actions.open(importRoute(item, yearOf(taken), hasPdf))}>{hasPdf ? "PDF" : <Eye />}</Button>
            <Button size="sm" variant="ghost" className="px-1.5" title={tr("postman-save-xml")} aria-label={tr("postman-save-xml")}
              onClick={actions.saveXml}>XML</Button>
          </>}
        </div>
        <div className="grid min-w-0 @4xl:col-start-7 @4xl:row-start-1 @4xl:min-w-38">
          {!unknown && <MainAction item={item} taken={taken} secondary={approveFirst || state.kind === "rejected"} mayImport={mayAnswer} busy={busy} actions={actions} />}
        </div>
        <Button variant="ghost" size="icon-sm" className="@4xl:col-start-8 @4xl:row-start-1" aria-expanded={expanded} aria-label={tr("postman-invoice-details")}
          title={tr("postman-invoice-details")} onClick={() => setExpanded(!expanded)}>
          <ChevronDown className={cn("transition-transform", expanded && "rotate-180")} />
        </Button>
      </div>
    </div>
    {reasons.length > 0 && <div className="col-span-2 col-start-2 grid gap-1 text-warning-text [overflow-wrap:anywhere] @4xl:col-end-[-1]">
      {reasons.map((reason, index) => <p key={index}>{reason}</p>)}
    </div>}
    {expanded && <ReceivedDetails profile={profile} item={item} channel={channel} actions={actions} imported={taken?.state.kind === "done"}>{details}</ReceivedDetails>}
  </li>;
}

/** The one button that goes on with the document. An imported one leads to our record instead. */
function MainAction({ item, taken, secondary, mayImport, busy, actions }: {
  item: ReceivedDocument; taken?: Taken; secondary: boolean; mayImport: boolean; busy: boolean; actions: RowActions;
}) {
  if (hasProblem(item) && !item.record_id) return mayImport && <Button size="sm" disabled={busy} onClick={actions.importAgain}>
    {tr(item.not_fetched ? "postman-fetch-again" : item.settled ? "inbox-import-again" : "postman-finish")}
  </Button>;
  const state = taken?.state;
  const begun = state?.kind === "partial";
  if (state?.kind === "takenBy") return <Button size="sm" variant="link" className="px-0"
    onClick={() => actions.open(importRoute(item, state.year))}>{tr("received-show-import")}</Button>;
  if (state?.kind !== "done") return <Button size="sm" variant={secondary ? "outline" : "default"}
    onClick={() => actions.open(importRoute(item, yearOf(taken)))}>{tr(begun ? "received-finish-import" : "received-import")}</Button>;
  const { profile, groups } = taken!.connection;
  const [record] = state.records;
  const label = () => {
    const heading = recordHeading(groups, record.table);
    // The row already shows the number once.
    return record.display === item.document_id ? heading : `${heading} ${rowLabel(record.display, record.row)}`;
  };
  return <Button size="sm" variant="link" className="h-auto min-h-8 max-w-48 px-0 whitespace-normal [overflow-wrap:anywhere]"
    onClick={() => record ? openRecord(profile, record.table, record.row, actions.open) : actions.open(importRoute(item))}>
    <bdi>{record ? label() : tr("received-show-import")}</bdi>{record && <ExternalLink aria-hidden />}
  </Button>;
}

const copyNotes = {
  [CopyKind.Pdf]: { [CopyState.Waiting]: "received-pdf-waiting", [CopyState.Unavailable]: "received-pdf-missing" },
  [CopyKind.Envelope]: { [CopyState.Waiting]: "received-envelope-waiting", [CopyState.Unavailable]: "received-envelope-missing" },
};

function copyNote(item: ReceivedDocument, kind: keyof typeof copyNotes) {
  const state = item.copies.find(copy => copy.kind === kind)?.state;
  return state === CopyState.Waiting || state === CopyState.Unavailable ? tr(copyNotes[kind][state]) : "";
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{tr(label)}</dt><dd>{children}</dd></div>;
}

export function ReceivedDetails({ profile, item, channel, actions, imported, children }: {
  profile: string; item: ReceivedDocument; channel?: Channel; actions: RowActions; imported?: boolean; children?: ReactNode;
}) {
  const capabilities = channel?.capabilities ?? [];
  const answers = offersAnswers(item, channel) && item.answer_summary;
  // A rejection is already told by the state and the answer.
  const warnings = item.warnings.filter(warning => !warning.kind?.RejectedDocument);
  const pdfNote = copyNote(item, CopyKind.Pdf);
  const envelopeNote = copyNote(item, CopyKind.Envelope);
  const envelope = item.copies.some(({ kind, state }) => kind === CopyKind.Envelope && state === CopyState.Saved)
    || !envelopeNote && !!item.provider_document_id && capabilities.includes(ProviderCapability.ReceivedEnvelope);
  return <div className="col-span-full grid min-w-0 grid-cols-1 gap-3 rounded-md border bg-background p-3 text-foreground [overflow-wrap:anywhere]">
    {warnings.length > 0 && <RecordWarnings profile={profile} warnings={warnings} />}
    <dl className="flex min-w-0 flex-wrap gap-x-8 gap-y-2">
      <Fact label="received-fact-received">{formatLocalDateTime(item.received_at, "minute")}</Fact>
      {item.issue_date && <Fact label="received-fact-issued">{formatTemporal(item.issue_date)}</Fact>}
      {item.due_date && <Fact label="received-fact-due">{formatTemporal(item.due_date)}</Fact>}
      {item.ibans.length > 0 && <Fact label="received-fact-iban">{item.ibans.map(iban => <bdi key={iban} className="block">{iban}</bdi>)}</Fact>}
      <Fact label="received-fact-postman"><bdi>{item.channel}</bdi></Fact>
      {answers && <Fact label="postman-supplier-answer">{summaryText(answers, item.provider_approval) || tr("answer-section-none")}</Fact>}
    </dl>
    {pdfNote && <p className="text-muted-foreground">{pdfNote}</p>}
    <div className="flex flex-wrap items-center gap-2 empty:hidden">
      {imported && <Button size="sm" variant="outline" onClick={() => actions.open(importRoute(item))}>{tr("received-show-import")}</Button>}
      {children}
    </div>
    {!item.not_fetched && <ReceivedFiles profile={profile} item={item} />}
    <Advanced>
      {!item.not_fetched && <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {capabilities.includes(ProviderCapability.Evidence) &&
          <OriginalDocument source={OriginalFile.Evidence} profile={profile} item={item} name={storedName(item, OriginalFile.Evidence)} />}
        {envelope && <OriginalDocument source={OriginalFile.Envelope} profile={profile} item={item} name={storedName(item, OriginalFile.Envelope)} />}
      </div>}
      {envelopeNote && <p className="text-muted-foreground">{envelopeNote}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
        <span>{tr("postman-inbox-id", { id: item.id })}</span>
        <span><bdi>{tr("postman-provider-id", { id: item.provider_document_id })}</bdi></span>
        {item.sender_participant_id && <span><bdi>{tr("postman-sender-id", { id: item.sender_participant_id })}</bdi></span>}
        {item.receiver_participant_id && <span><bdi>{tr("postman-receiver-id", { id: item.receiver_participant_id })}</bdi></span>}
        {item.document_type_id && <span><bdi>{tr("postman-document-type", { id: item.document_type_id })}</bdi></span>}
        {item.process_id && <span><bdi>{tr("postman-process-id", { id: item.process_id })}</bdi></span>}
        {item.archive_id && <span>{tr("legal-archive-stored", { id: item.archive_id })}</span>}
        {item.warnings.map((warning, index) => {
          const other = warning.kind?.SimilarDocument;
          if (other) return <span key={index}>{tr("postman-similar-id", { id: String(other.record_id) })}</span>;
          const key = warning.kind?.ProviderWarning?.unknown_code;
          return key && <span key={index}><bdi>{tr("postman-warning-code", { code: key })}</bdi></span>;
        })}
      </div>
      {item.unfilled_links.filter(link => link.reason === XmlLinkMiss.Several).map(link =>
        <div key={JSON.stringify([link.table, link.row_id, link.link_column])}>
          {tr("inbox-many-matches", { field: tr("postman-link-field", { table: link.table, id: String(link.row_id), column: link.link_column }) })}
        </div>)}
    </Advanced>
  </div>;
}
