import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { amountOf } from "@/shared/utils/money";
import { Advanced } from "../Advanced";
import { InvoicePdf } from "../postman/InvoicePdf";
import { OriginalDocument } from "../postman/OriginalDocument";
import { DownloadHistory } from "../postman/DownloadHistory";
import { DocumentSource, OriginalFile, XmlLinkMiss, type Channel, type ReceivedDocument } from "../api";
import { ReceivedFiles } from "./ReceivedFiles";
import { AnswerDialog } from "../answers/AnswerDialog";
import type { Answers } from "../answers/model";
import { ProviderCapability } from "../postman/model";

/** `retry` stands beside the reason of a document that could not be fetched. */
export function ReceivedLine({ profile, item, channel, review, retry, mayAnswer, update, children }: {
  profile: string; item: ReceivedDocument; channel?: Channel; mayAnswer: boolean;
  review: ReactNode; retry?: ReactNode; update: (view: Answers) => void; children?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [expanded, setExpanded] = useState(false);
  const answers = item.answer_summary && channel?.capabilities?.includes(ProviderCapability.InvoiceAnswers);
  // A rejection is already shown in the answer and is advice for the Allow screen.
  const warnings = item.warnings.filter(warning => !answers || !warning.kind?.RejectedDocument);
  const several = item.unfilled_links.some(link => link.reason === XmlLinkMiss.Several);
  const attention = warnings.length > 0 || !item.settled || several || item.import_error;
  return <article className="col-span-full grid min-w-0 grid-cols-subgrid text-sm">
    <div className="relative col-span-full grid min-h-12 min-w-0 grid-cols-2 items-center gap-x-3 gap-y-2 py-2 @4xl:grid-cols-subgrid">
      <div className="grid min-w-0">
        <bdi className="font-medium [overflow-wrap:anywhere]" title={item.supplier_name}>{item.supplier_name
          || (item.not_fetched && item.sender_participant_id) || tr("postman-no-supplier")}</bdi>
        <bdi className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{item.channel}</bdi>
      </div>
      <bdi className="min-w-0 pr-9 [overflow-wrap:anywhere] @4xl:pr-0" title={item.document_id}>{item.document_id
        || (item.not_fetched ? tr("postman-provider-id", { id: item.provider_document_id }) : tr("postman-no-number"))}</bdi>
      <span className="min-w-0 overflow-x-auto whitespace-nowrap tabular-nums @4xl:text-right">{item.total && tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</span>
      <time dateTime={item.received_at} className="whitespace-nowrap text-muted-foreground tabular-nums">{formatLocalDateTime(item.received_at, "date")}</time>
      <div className="grid min-w-0 justify-items-start gap-1 self-start">
        {review && <span className="text-xs text-muted-foreground">{tr("connect-review-ours")}</span>}
        {review}
      </div>
      <div className="min-w-0 self-start [overflow-wrap:anywhere]">
        {answers && <>
          <span className="block text-xs text-muted-foreground">{tr("postman-supplier-answer")}</span>
          <AnswerDialog profile={profile} item={item} mayAnswer={mayAnswer} update={update} />
        </>}
      </div>
      <div className="col-span-full justify-self-start @4xl:col-span-1">
        {!item.not_fetched && <InvoicePdf source={DocumentSource.Inbox} profile={profile} item={item} channel={channel} />}
      </div>
      <Button variant="ghost" size="icon" className="absolute top-1 right-0 @4xl:static" aria-expanded={expanded} aria-label={tr("postman-invoice-details")}
        onClick={() => setExpanded(!expanded)}><Ellipsis /></Button>
    </div>
    {attention && <div className="col-span-full grid min-w-0 grid-cols-1 gap-1 pb-2">
      {warnings.length > 0 && <RecordWarnings compact inline profile={profile} warnings={warnings} />}
      {!item.settled && <span className="text-amber-900 [overflow-wrap:anywhere] dark:text-amber-200">{tr("einvoicing-unsettled")}</span>}
      {several && <span className="text-amber-900 [overflow-wrap:anywhere] dark:text-amber-200">{tr("postman-several")}</span>}
      {item.import_error && <span className="text-amber-900 [overflow-wrap:anywhere] dark:text-amber-200">{translateError(item.import_error)}</span>}
      {retry && <div>{retry}</div>}
    </div>}
    {expanded && <ReceivedDetails profile={profile} item={item} channel={channel}>{children}</ReceivedDetails>}
  </article>;
}

export function ReceivedDetails({ profile, item, channel, children }: {
  profile: string; item: ReceivedDocument; channel?: Channel; children?: ReactNode;
}) {
  const capabilities = channel?.capabilities ?? [];
  return <div className="col-span-full grid min-w-0 grid-cols-1 gap-3 pb-3 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {!item.not_fetched && item.provider_document_id && capabilities.includes(ProviderCapability.DownloadHistory) &&
        <DownloadHistory profile={profile} item={item} />}
    </div>
    {!item.not_fetched && <ReceivedFiles profile={profile} item={item} />}
    <Advanced>
      {!item.not_fetched && <div className="flex flex-wrap items-center gap-2">
        <OriginalDocument source={OriginalFile.Inbox} profile={profile} item={item} />
        {capabilities.includes(ProviderCapability.Evidence) &&
          <OriginalDocument source={OriginalFile.Evidence} profile={profile} item={item} />}
        {item.provider_document_id && capabilities.includes(ProviderCapability.ReceivedEnvelope) &&
          <OriginalDocument source={OriginalFile.Envelope} profile={profile} item={item} />}
      </div>}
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
