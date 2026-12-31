import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { translate as tr, useTranslation } from "@/i18n";
import { lockedByHint } from "@/records/lib/fieldInfo";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { CheckFindings } from "../CheckFindings";
import type { IssueRequest } from "../outgoing/api";
import { download, FilePreview } from "../outgoing/FilePreview";
import { enterInvoiceYear, issueRequest, missingFile, reviewInvoice, submitReview, type FileKind, type Review } from "../outgoing/files";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { templateToUse, usableTemplates } from "../printed/model";
import { TemplateChoice, type OpenTemplates } from "../printed/TemplateChoice";
import { StandardDocument, standardLayout, type RecordInvoice } from "./api";
import { useFiles } from "./useFiles";

/** The date is changed where it is written: on the invoice, or on the record that fills it in.
 * `openedFrom` is the table of the record behind this window, so closing it leads there. */
export function ReviewedDate({ review: { preview }, openedFrom, busy, onEdit, onClose }: {
  review: Review; openedFrom: string; busy: boolean; onEdit: () => void; onClose: () => void;
}) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const { issue_date: date, issue_date_locked: locked, issue_date_source: source } = preview;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <strong>{tr("outgoing-issue-date")}</strong>
    {date ? <time className="tabular-nums" dateTime={date}>{formatTemporal(date)}</time>
      : <span className="text-warning-text">{tr("outgoing-date-missing")}</span>}
    {!locked ? <Button variant="outline" size="sm" disabled={busy} onClick={onEdit}>{tr("outgoing-edit-date")}</Button>
      : source && source === openedFrom ? <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>{tr("outgoing-edit-date-in", { table: source })}</Button>
      : <span className="text-muted-foreground">{lockedByHint(source)}</span>}
  </div>;
}

/** What was reviewed and what the person still has to agree to. Another review starts without any consent. */
function Reviewed({ profile, record: { invoice }, openedFrom, review, busy, blocked, onEdit, onClose, onIssue }: {
  profile: string; record: RecordInvoice; openedFrom: string; review: Review; busy: boolean; blocked: boolean;
  onEdit: () => void; onClose: () => void; onIssue: (request: IssueRequest) => void;
}) {
  const [missing, setMissing] = useState(false);
  const [override, setOverride] = useState(false);
  const [kind, setKind] = useState<FileKind>(review.pdf.length ? "pdf" : "xml");
  const [failure, setFailure] = useState("");
  const request = issueRequest(profile, invoice.record_id, review, { missingFile: missing, validationErrors: override });
  const warning = missingFile(review);
  return <>
    <ReviewedDate review={review} openedFrom={openedFrom} busy={busy} onEdit={onEdit} onClose={onClose} />
    {review.pdf.length > 0 && review.xml && <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={kind === "pdf" ? "default" : "outline"} onClick={() => setKind("pdf")}>{tr("outgoing-preview-pdf")}</Button>
      <Button size="sm" variant={kind === "xml" ? "default" : "outline"} onClick={() => setKind("xml")}>{tr("outgoing-preview-xml")}</Button>
    </div>}
    <FilePreview files={review} kind={kind} onDownload={() => void download(invoice, review, "pdf").catch(() => setFailure(tr("outgoing-download-failed")))} />
    {failure && <ErrorAlert>{failure}</ErrorAlert>}
    <CheckFindings check={review.preview} />
    {!review.preview.can_issue && <FeedbackAlert tone="warning">{tr("outgoing-blocked")}</FeedbackAlert>}
    <p className="text-sm">{tr("outgoing-issue-help")}</p>
    {warning && <FeedbackAlert tone="warning">
      {!review.pdf.length && <p>{tr("outgoing-no-pdf")} <bdi>{review.pdfUnavailable}</bdi></p>}
      {!review.xml && <p>{tr("outgoing-no-xml")} <bdi>{review.xmlUnavailable}</bdi></p>}
      <p>{tr("outgoing-later")}</p>
      <label className="flex items-start gap-2"><Checkbox disabled={busy} checked={missing}
        onCheckedChange={value => setMissing(value === true)} />{tr(warning)}</label>
    </FeedbackAlert>}
    {review.preview.requires_validation_override && <label className="flex items-start gap-2 text-sm text-warning-text">
      <Checkbox disabled={busy} checked={override} onCheckedChange={value => setOverride(value === true)} />
      {tr("outgoing-accept-errors")}
    </label>}
    <DialogFooter>
      <Button variant="outline" disabled={busy} onClick={onClose}>{tr("common-cancel")}</Button>
      <Button disabled={busy || blocked || !request} onClick={() => request && onIssue(request)}>{tr("outgoing-issue")}</Button>
    </DialogFooter>
  </>;
}

/** The final step. One template of the person's own prints the issued PDF, several wait for a choice,
 * and without any the standard invoice is archived. */
export function IssueInvoice({ profile, record, openedFrom, openTemplates, onOpenInvoice, onClose, onIssued }: {
  profile: string; record: RecordInvoice; openedFrom: string; openTemplates: OpenTemplates;
  onOpenInvoice: () => void; onClose: () => void; onIssued: () => void;
}) {
  const { invoice } = record;
  const { language } = useTranslation();
  const [template, setTemplate] = useState(() => templateToUse(invoice.templates));
  const own = usableTemplates(invoice.templates).length > 0;
  const { files: review, setFiles: setReview, again, busy, run, error, retryPreview } = useFiles(async isCurrent => {
    if (own && !template) return;
    if (!await enterInvoiceYear(invoice, template)) { if (isCurrent()) onClose(); return; }
    return reviewInvoice(profile, invoice.record_id, template ? { Template: template } : standardLayout(StandardDocument.Invoice, language));
  }, [profile, invoice, template, language]);
  const guard = useGuardedAction(profile, invoice, template);

  function issue(request: IssueRequest) {
    if (busy || !review) return;
    void guard(null, current => run(async () => {
      if (!await enterInvoiceYear(invoice, template) || !current()) return;
      // The invoice changed after the review. It has to be seen again.
      await submitReview(request, () => { if (current()) setReview(undefined); });
      if (!current()) return;
      toast.success(tr("outgoing-issued"));
      onIssued();
    }, again));
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle>{tr("record-docs-issue")} <bdi>{invoice.number || "#" + invoice.record_id}</bdi></DialogTitle>
        <DialogDescription>{invoiceSummary(invoice)}</DialogDescription>
      </DialogHeader>
      {own && <TemplateChoice templates={invoice.templates} chosen={template} disabled={busy} onChoose={setTemplate} openTemplates={openTemplates} />}
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {retryPreview && <PdfRetry onRetry={retryPreview} />}
      {error && <>
        <ErrorAlert>{error}</ErrorAlert>
        <Button className="justify-self-start" variant="outline" disabled={busy} onClick={again}>{tr("common-retry")}</Button>
      </>}
      {review && <Reviewed key={review.preview.review_sha256} profile={profile} record={record} openedFrom={openedFrom} review={review} busy={busy}
        blocked={!!error || !!retryPreview} onEdit={onOpenInvoice} onClose={onClose} onIssue={issue} />}
    </DialogContent>
  </Dialog>;
}
