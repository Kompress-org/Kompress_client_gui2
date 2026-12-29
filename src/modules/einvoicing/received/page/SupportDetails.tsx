import { translate as tr } from "@/i18n";
import { RecordButton } from "@/modules/connect_tables/review/RecordButton";
import { XmlLinkMiss, type ReceivedDocument } from "../../api";
import { withoutCode } from "../state";

/** What only a support person asks for, and the links the received tables could not choose by themselves. */
export function SupportDetails({ profile, item }: { profile: string; item: ReceivedDocument }) {
  const several = item.unfilled_links.filter(link => link.reason === XmlLinkMiss.Several);
  const { code: refused } = withoutCode(item.checklist?.decision?.postman_refused ?? "");
  const ids = [
    tr("received-page-postman", { name: item.channel }), tr("postman-inbox-id", { id: item.id }),
    item.provider_document_id && tr("postman-provider-id", { id: item.provider_document_id }),
    item.sender_participant_id && tr("postman-sender-id", { id: item.sender_participant_id }),
    item.receiver_participant_id && tr("postman-receiver-id", { id: item.receiver_participant_id }),
    item.document_type_id && tr("postman-document-type", { id: item.document_type_id }),
    item.process_id && tr("postman-process-id", { id: item.process_id }),
    item.archive_id && tr("legal-archive-stored", { id: item.archive_id }),
    refused && tr("postman-refusal-code", { code: refused }),
    ...item.warnings.map(({ kind }) => kind?.SimilarDocument ? tr("postman-similar-id", { id: String(kind.SimilarDocument.record_id) })
      : kind?.ProviderWarning?.unknown_code && tr("postman-warning-code", { code: kind.ProviderWarning.unknown_code })),
  ].filter(Boolean);
  return <details className="min-w-0 border-t pt-3 text-sm [overflow-wrap:anywhere]">
    <summary className="w-fit cursor-pointer text-muted-foreground">{tr("received-page-support")}</summary>
    <div className="grid min-w-0 justify-items-start gap-2 pt-3">
      {several.map(link => <p key={JSON.stringify([link.table, link.row_id, link.link_column])}>
        {tr("inbox-many-matches", { field: tr("postman-link-field", { table: link.table, id: String(link.row_id), column: link.link_column }) })}</p>)}
      {several.length > 0 && item.record_id && <RecordButton profile={profile} table={{ id: 0, name: "received_invoices", global: false }} row={item.record_id} label={tr("received-open-record")} />}
      <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-muted-foreground">{ids.map((text, index) => <bdi key={index}>{text}</bdi>)}</div>
    </div>
  </details>;
}
