import { useState } from "react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { DraftKind, type PreparedInvoice } from "../api";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { OpenTemplates } from "../printed/TemplateChoice";
import type { DocumentChoice } from "../record_documents/api";
import { DocumentWindow } from "../record_documents/DocumentWindow";
import { invoiceActionLabel, originals } from "../record_documents/model";
import { useInvoiceAction } from "../useInvoiceAction";
import { ManualInvoiceState, outgoingApi, type IssuedInvoice } from "./api";
import { mayMarkSent } from "./files";

export function IssuedDetails({ profile, invoice, issue, mayMark, openTemplates, onMarked, createDraft }: {
  profile: string; invoice: PreparedInvoice; issue: IssuedInvoice; mayMark: boolean; openTemplates: OpenTemplates;
  onMarked: () => void; createDraft: (kind: DraftKind) => Promise<void>;
}) {
  const [shown, setShown] = useState<DocumentChoice>();
  const { busy, run, error } = useInvoiceAction();
  const guard = useGuardedAction(profile, issue, mayMark);

  function mark() {
    if (busy || !mayMarkSent(issue, mayMark)) return;
    void guard({
      title: tr("outgoing-mark-title", { number: invoice.number || "#" + invoice.record_id }),
      description: <><bdi className="block font-medium">{invoiceSummary(invoice)}</bdi>{tr("outgoing-mark-help")}</>,
      confirmLabel: tr("outgoing-mark"), tone: "warning",
    }, current => run(async () => {
      await outgoingApi.markSent(profile, issue.id);
      if (current()) onMarked();
    }));
  }

  return <>
    <p>{tr("outgoing-issued-by", { name: issue.issued_by, date: formatLocalDateTime(issue.issued_at) })}</p>
    {issue.state === ManualInvoiceState.MarkedSent && <p>
      {tr("outgoing-marked-by", { name: issue.sent_by, date: formatLocalDateTime(issue.sent_at) })}
    </p>}
    <p className="text-muted-foreground">{tr("outgoing-manual")}</p>
    <p>{tr("delivery-archived", { id: issue.archive_id })} · {tr("outgoing-frozen-data")}
      {issue.pdf_sha256 && " + PDF"}{issue.xml_sha256 && " + XML"}
    </p>
    {(!issue.pdf_sha256 || !issue.xml_sha256) && <p className="text-muted-foreground">{tr("outgoing-later")}</p>}
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {shown && <DocumentWindow profile={profile} record={{ invoice, open: false, issue_id: issue.id }} choice={shown}
      openTemplates={openTemplates} onClose={() => setShown(undefined)} />}
    <div className="flex flex-wrap gap-2">
      {originals.map(choice => <Button key={choice.kind} variant="outline" onClick={() => setShown(choice)}>{invoiceActionLabel(choice)}</Button>)}
      {mayMarkSent(issue, mayMark) && <Button disabled={busy} onClick={mark}>{tr("outgoing-mark")}</Button>}
      {issue.draft_kinds.map(draft => <Button key={draft} variant="outline" disabled={busy}
        onClick={() => run(() => createDraft(draft))}>
        {tr(draft === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
      </Button>)}
    </div>
  </>;
}
