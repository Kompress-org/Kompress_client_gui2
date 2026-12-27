import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { RecordWarnings } from "@/shared/record-warnings/RecordWarnings";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { amountOf } from "@/shared/utils/money";
import { XmlLinkMiss, type Channel, type ReceivedDocument } from "../api";
import { AnswerDialog } from "../answers/AnswerDialog";
import type { Answers } from "../answers/model";
import { ProviderCapability } from "../postman/model";

export function ReceivedLine({ profile, item, channel, mayAnswer, update, children }: {
  profile: string; item: ReceivedDocument; channel?: Pick<Channel, "capabilities">; mayAnswer: boolean;
  update: (view: Answers) => void; children?: ReactNode;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const [expanded, setExpanded] = useState(false);
  const answers = item.answer_summary && channel?.capabilities?.includes(ProviderCapability.InvoiceAnswers);
  // A rejection is already shown in the answer and is advice for the Allow screen.
  const warnings = item.warnings.filter(warning => !answers || !warning.kind?.RejectedDocument);
  const several = item.unfilled_links.some(link => link.reason === XmlLinkMiss.Several);
  const attention = warnings.length > 0 || !item.settled || several || item.import_error;
  return <article className="col-span-full grid min-w-0 grid-cols-subgrid text-sm">
    <div className="col-span-full grid min-h-12 grid-cols-subgrid items-center py-1">
      <bdi className="truncate font-medium" title={item.supplier_name}>{item.supplier_name || tr("postman-no-supplier")}</bdi>
      <bdi className="truncate" title={item.document_id}>{item.document_id || tr("postman-no-number")}</bdi>
      <span className="text-right tabular-nums">{item.total && tr("postman-money", { amount: amountOf(item.total), currency: item.total.currency })}</span>
      <time dateTime={item.received_at} className="text-muted-foreground tabular-nums">{formatLocalDateTime(item.received_at, "date")}</time>
      <bdi className="truncate text-muted-foreground" title={item.channel}>{item.channel}</bdi>
      <div className="min-w-0">
        {answers && <AnswerDialog profile={profile} item={item} mayAnswer={mayAnswer} update={update} />}
      </div>
      <div className={attention ? "grid max-w-64 min-w-36 gap-1" : ""}>
        {warnings.length > 0 && <RecordWarnings compact inline profile={profile} warnings={warnings} />}
        {!item.settled && <span className="text-warning-text">{tr("einvoicing-unsettled")}</span>}
        {several && <span className="text-warning-text">{tr("postman-several")}</span>}
        {item.import_error && <span className="text-warning-text">{translateError(item.import_error)}</span>}
      </div>
      <Button variant="ghost" size="icon" aria-expanded={expanded} aria-label={tr("postman-invoice-details")}
        onClick={() => setExpanded(!expanded)}><Ellipsis /></Button>
    </div>
    {expanded && <div className="col-span-full grid gap-3 pb-3">
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
        <span>{tr("postman-inbox-id", { id: item.id })}</span>
        <span><bdi>{tr("postman-provider-id", { id: item.provider_document_id })}</bdi></span>
        {item.sender_participant_id && <span><bdi>{tr("postman-sender-id", { id: item.sender_participant_id })}</bdi></span>}
        {item.receiver_participant_id && <span><bdi>{tr("postman-receiver-id", { id: item.receiver_participant_id })}</bdi></span>}
        {item.document_type_id && <span><bdi>{tr("postman-document-type", { id: item.document_type_id })}</bdi></span>}
        {item.process_id && <span><bdi>{tr("postman-process-id", { id: item.process_id })}</bdi></span>}
        {item.archive_id && <span>{tr("legal-archive-stored", { id: item.archive_id })}</span>}
        {warnings.map((warning, index) => {
          const other = warning.kind?.SimilarDocument;
          if (other) return <span key={index}>{tr("postman-similar-id", { id: String(other.record_id) })}</span>;
          const key = warning.kind?.ProviderWarning?.unknown_code;
          return key && <span key={index}><bdi>{tr("postman-warning-code", { code: key })}</bdi></span>;
        })}
      </div>
      {item.unfilled_links.map(link => <div key={JSON.stringify([link.table, link.row_id, link.link_column])}>
        {tr(link.reason === XmlLinkMiss.Several ? "inbox-many-matches" : "inbox-no-match",
          { field: tr("postman-link-field", { table: link.table, id: String(link.row_id), column: link.link_column }) })}
      </div>)}
    </div>}
  </article>;
}
