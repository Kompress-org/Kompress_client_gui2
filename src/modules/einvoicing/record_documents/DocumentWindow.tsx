import { useState } from "react";
import { Download } from "lucide-react";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { translate as tr, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { CheckFindings } from "../CheckFindings";
import { download, FilePreview, isCopy } from "../outgoing/FilePreview";
import type { FileKind } from "../outgoing/files";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { templateToUse } from "../printed/model";
import { TemplateChoice, type OpenTemplates } from "../printed/TemplateChoice";
import { recordDocumentsApi, type DocumentChoice, type RecordInvoice } from "./api";
import { documentFilePrefix, invoiceActionLabel, invoiceState } from "./model";
import { useFiles } from "./useFiles";

/** One file of an invoice, read when the window opens. */
export function DocumentWindow({ profile, record, choice, openTemplates, onOpenInvoice, onClose }: {
  profile: string; record: RecordInvoice; choice: DocumentChoice;
  openTemplates: OpenTemplates; onOpenInvoice?: () => void; onClose: () => void;
}) {
  const { invoice } = record;
  const { language } = useTranslation();
  const [templates, setTemplates] = useState(choice.kind === "template" ? invoice.templates : undefined);
  const [template, setTemplate] = useState(() => templateToUse(templates ?? []));
  const { files, busy, error, setError, retryPreview } = useFiles(async isCurrent => {
    const next = await recordDocumentsApi.files(profile, record, choice, language, template);
    // An invoice issued without a PDF can still be printed from its frozen data.
    if (choice.kind === "original" && next && "templates" in next && isCurrent()) setTemplates(next.templates);
    return next;
  }, [profile, invoice.record_id, record.issue_id, choice, language, template]);
  const xml = choice.kind === "xml";
  const kind: FileKind = xml ? "xml" : "pdf";
  const ready = !!files?.[kind].length;
  const state = invoiceState(record);
  const save = () => files && void download(invoice, files, kind, documentFilePrefix(choice, template?.template_name))
    .catch(() => setError(tr("outgoing-download-failed")));

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {choice.kind === "template" && template ? <bdi>{template.template_name}</bdi> : invoiceActionLabel(choice)}<bdi>{invoice.number || "#" + invoice.record_id}</bdi>
          {state && <Badge variant={record.open ? "outline" : "secondary"}>{state}</Badge>}
        </DialogTitle>
        <DialogDescription>{invoiceSummary(invoice)}</DialogDescription>
      </DialogHeader>
      {templates && <TemplateChoice templates={templates} year={invoice.source_profile} chosen={template ?? templateToUse(templates)}
        disabled={busy} onChoose={setTemplate} openTemplates={openTemplates} />}
      <div className="flex flex-wrap items-center gap-2">
        {ready && <Button size="sm" onClick={save}><Download />{tr(xml ? "outgoing-download-xml" : "outgoing-download-pdf")}</Button>}
        {onOpenInvoice && <Button size="sm" variant="outline" onClick={onOpenInvoice}>{tr("record-docs-open-invoice")}</Button>}
        {ready && files && "derivedPdf" in files && <span className="text-xs text-muted-foreground">
          {tr(isCopy(files, kind) ? "outgoing-copy" : "outgoing-original")}
        </span>}
      </div>
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {retryPreview && <PdfRetry onRetry={retryPreview} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {files && !ready && <FeedbackAlert tone="warning">
        {tr(xml ? "outgoing-no-xml" : "outgoing-no-pdf")} <bdi>{xml ? files.xmlUnavailable : files.pdfUnavailable}</bdi>
      </FeedbackAlert>}
      {files && "preview" in files && <CheckFindings check={files.preview} />}
      {files && <FilePreview files={files} kind={kind} onDownload={save} />}
    </DialogContent>
  </Dialog>;
}
