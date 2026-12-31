import { useEffect, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { translate as tr, translateError, translateRefusal, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { FilePreview } from "../outgoing/FileActions";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { OpenTemplates } from "../printed/TemplateChoice";
import { recordDocumentsApi, type DocumentChoice, type DocumentFile, type RecordInvoice } from "./api";
import { documentFilePrefix, documentKey, documentLabel, invoiceState, ownDocuments, readyDocuments } from "./model";

type Printed = { file?: DocumentFile; error?: string; busy?: boolean };

/** Prints again for every choice, so the window always shows the invoice as it is now. */
function usePrinted(profile: string, record: RecordInvoice, choice?: DocumentChoice) {
  const { language } = useTranslation();
  const [printed, setPrinted] = useState<Printed>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setPrinted(undefined);
    if (!choice) return;
    let current = true;
    recordDocumentsApi.print(profile, record, choice, language).then(
      file => { if (current) setPrinted(file.unavailable ? { error: translateError(file.unavailable) } : { file }); },
      cause => { if (current) setPrinted(isRendererBusy(cause) ? { busy: true } : { error: translateRefusal(cause) }); },
    );
    return () => { current = false; };
  }, [profile, record, choice, language, attempt]);
  return { printed, retry: () => setAttempt(count => count + 1) };
}

/** Without `initial` the person picks one of the templates attached to the invoice table. */
export function DocumentWindow({ profile, record, initial, openTemplates, onOpenInvoice, onClose }: {
  profile: string; record: RecordInvoice; initial?: DocumentChoice;
  openTemplates: OpenTemplates; onOpenInvoice: () => void; onClose: () => void;
}) {
  const { invoice } = record;
  const [ready, own] = [readyDocuments(record), ownDocuments(record)];
  const [choice, setChoice] = useState(() => initial ?? (own.length === 1 ? own[0] : undefined));
  const [failure, setFailure] = useState("");
  const { printed, retry } = usePrinted(profile, record, choice);
  const file = printed?.file;
  const year = invoice.source_profile;
  const state = invoiceState(record);

  async function download() {
    if (!choice || !file) return;
    setFailure("");
    try {
      const path = await save({
        defaultPath: `${invoiceFileStem(documentFilePrefix(choice), invoice.record_id, invoice)}.pdf`,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (path) await writeFile(path, file.pdf);
    } catch { setFailure(tr("outgoing-download-failed")); }
  }
  const options = (choices: DocumentChoice[]) => choices.map(item =>
    <option key={documentKey(item)} value={documentKey(item)}>{documentLabel(item)}</option>);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {choice ? documentLabel(choice) : tr("record-docs-choose")}<bdi>{invoice.number || "#" + invoice.record_id}</bdi>
          {state && <Badge variant={record.open ? "outline" : "secondary"}>{state}</Badge>}
        </DialogTitle>
        <DialogDescription>{invoiceSummary(invoice)}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm" aria-label={tr("record-docs-document")}
          value={choice ? documentKey(choice) : ""} onChange={event => {
            setFailure("");
            setChoice([...ready, ...own].find(item => documentKey(item) === event.target.value));
          }}>
          {!choice && <option value="" disabled>{tr("printed-choose-template")}</option>}
          {options(ready)}
          {own.length > 0 && <optgroup label={tr("record-docs-own")}>{options(own)}</optgroup>}
        </select>
        <Button size="sm" variant="outline" onClick={onOpenInvoice}>{tr("record-docs-open-invoice")}</Button>
      </div>
      {!initial && !own.length && <FeedbackAlert>
        <p>{year ? tr("printed-no-template-year", { year }) : tr("printed-no-template")}</p>
        {openTemplates && <Button variant="link" className="h-auto px-0 text-current underline" onClick={() => openTemplates(year)}>
          {tr("printed-open-templates")}
        </Button>}
      </FeedbackAlert>}
      {choice && !printed && <LoadingStatus label={tr("common-loading")} />}
      {printed?.busy && <PdfRetry onRetry={retry} />}
      {(printed?.error || failure) && <ErrorAlert>{printed?.error || failure}</ErrorAlert>}
      {file && <FilePreview kind="pdf" onDownload={() => void download()}
        files={{ pdf: file.pdf, pages: file.pages, xml: "", xmlUnavailable: "", pdfUnavailable: "" }} />}
    </DialogContent>
  </Dialog>;
}
