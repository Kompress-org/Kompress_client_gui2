import { useState } from "react";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { DraftKind, type PreparedInvoice } from "../api";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { templateToUse, type InvoiceTemplate } from "../printed/model";
import { TemplateChoice, type OpenTemplates } from "../printed/TemplateChoice";
import { useInvoiceAction } from "../useInvoiceAction";
import { ManualInvoiceState, outgoingApi, type IssuedInvoice } from "./api";
import { download, FileActions, FilePreview } from "./FileActions";
import { issuedFiles, mayMarkSent, type Archived, type FileKind } from "./files";

export function IssuedDetails({ profile, invoice, issue, mayMark, openTemplates, onMarked, createDraft }: {
  profile: string; invoice: PreparedInvoice; issue: IssuedInvoice; mayMark: boolean; openTemplates: OpenTemplates;
  onMarked: () => void; createDraft: (kind: DraftKind) => Promise<void>;
}) {
  const [files, setFiles] = useState<Archived>();
  const [kind, setKind] = useState<FileKind>();
  const [templates, setTemplates] = useState<InvoiceTemplate[]>();
  const [picked, setPicked] = useState<InvoiceTemplate>();
  const template = templates && templateToUse(templates, picked);
  const { busy, run, error, setError, retryPreview } = useInvoiceAction();
  const guard = useGuardedAction(profile, issue, mayMark, picked);

  function open(file: FileKind, save: boolean) {
    void guard(null, current => run(async () => {
      const next = files?.[file].length ? files : await issuedFiles(profile, issue, template);
      if (!current()) return;
      setFiles(next);
      setTemplates(next.templates);
      if (!save) setKind(file);
      else if (next[file].length) await download(invoice, next, file);
    }, () => open(file, save)));
  }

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
    {!issue.pdf_sha256 && templates && <TemplateChoice templates={templates} year={invoice.source_profile} chosen={template}
      disabled={busy} openTemplates={openTemplates} onChoose={next => { setPicked(next); setFiles(undefined); setKind(undefined); setError(""); }} />}
    <FileActions busy={busy} files={files} onFile={open} />
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {retryPreview && <PdfRetry onRetry={retryPreview} />}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {files && <FilePreview files={files} kind={kind} onDownload={() => open("pdf", true)} />}
    <div className="flex flex-wrap gap-2">
      {mayMarkSent(issue, mayMark) && <Button disabled={busy} onClick={mark}>{tr("outgoing-mark")}</Button>}
      {issue.draft_kinds.map(draft => <Button key={draft} variant="outline" disabled={busy}
        onClick={() => run(() => createDraft(draft))}>
        {tr(draft === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
      </Button>)}
    </div>
  </>;
}
