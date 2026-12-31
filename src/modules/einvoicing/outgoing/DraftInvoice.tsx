import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { FilePenLine } from "lucide-react";
import { toast } from "sonner";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { translate as tr } from "@/i18n";
import { recordsApi } from "@/records/api";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { switchProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { useEnabledModules } from "@/workspace/useModuleConfiguration";
import { AttachFile } from "../AttachFile";
import { attachDocument, type sharedAttachmentTarget } from "../attachments";
import type { PreparedInvoice } from "../api";
import { CheckFindings } from "../CheckFindings";
import { OfficialReport } from "../local_validation/OfficialReport";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { invoiceTemplateRoute } from "../prepared/review";
import { templateToUse, type InvoiceTemplate } from "../printed/model";
import { TemplateChoice, templateLabel, type OpenTemplates } from "../printed/TemplateChoice";
import { useInvoiceAction } from "../useInvoiceAction";
import type { IssueRequest } from "./api";
import { download, FileActions, FilePreview } from "./FileActions";
import { enterInvoiceYear, issueRequest, missingFile, reusableReview, reviewInvoice, submitReview, type FileKind, type Review } from "./files";

function Findings({ review }: { review: Review }) {
  return <>
    <CheckFindings check={review.preview} />
    <OfficialReport report={review.preview.official_validation} context="current" />
    {!review.preview.can_issue && <FeedbackAlert tone="warning">{tr("outgoing-blocked")}</FeedbackAlert>}
  </>;
}

export function ReviewedDate({ review, busy, onEdit }: { review: Review; busy: boolean; onEdit?: () => void }) {
  useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const date = review.preview.issue_date;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <strong>{tr("outgoing-issue-date")}</strong>
    {date ? <time className="tabular-nums" dateTime={date}>{formatTemporal(date)}</time>
      : <span className="text-warning-text">{tr("outgoing-date-missing")}</span>}
    {onEdit && <Button variant="outline" size="sm" disabled={busy} onClick={onEdit}>{tr("outgoing-edit-date")}</Button>}
  </div>;
}

export function IssueDialog({ profile, invoice, review, busy, error, retryPreview, onClose, onIssue, onEdit }: {
  profile: string; invoice: PreparedInvoice; review: Review; busy: boolean;
  error: string; retryPreview?: () => void;
  onClose: () => void; onIssue: (request: IssueRequest) => void; onEdit?: () => void;
}) {
  const [missing, setMissing] = useState(false);
  const [override, setOverride] = useState(false);
  const [kind, setKind] = useState<FileKind>(review.pdf.length ? "pdf" : "xml");
  const [failure, setFailure] = useState("");
  const request = issueRequest(profile, invoice.record_id, review, { missingFile: missing, validationErrors: override });
  const warning = missingFile(review);
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle>{tr("outgoing-issue")} · <bdi>{invoice.number || "#" + invoice.record_id}</bdi></DialogTitle>
        <DialogDescription>{invoiceSummary(invoice)}</DialogDescription>
      </DialogHeader>
      <ReviewedDate review={review} busy={busy} onEdit={onEdit} />
      {review.preview.template && <bdi className="text-sm">{templateLabel(review.preview.template)}</bdi>}
      <div className="flex flex-wrap gap-2">
        {review.pdf.length > 0 && <Button size="sm" variant={kind === "pdf" ? "default" : "outline"}
          onClick={() => setKind("pdf")}>{tr("outgoing-preview-pdf")}</Button>}
        {review.xml && <Button size="sm" variant={kind === "xml" ? "default" : "outline"}
          onClick={() => setKind("xml")}>{tr("outgoing-preview-xml")}</Button>}
      </div>
      <FilePreview files={review} kind={kind} onDownload={() => void download(invoice, review, "pdf").catch(() => setFailure(tr("outgoing-download-failed")))} />
      {failure && <ErrorAlert>{failure}</ErrorAlert>}
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {retryPreview && <PdfRetry onRetry={retryPreview} />}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Findings review={review} />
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
        <Button disabled={busy || !!retryPreview || !!error || !request} onClick={() => request && onIssue(request)}>{tr("outgoing-issue")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function DraftInvoice({ profile, table, invoice, initialTemplate, attachment, mayIssue, openTemplates, onIssued }: {
  profile: string; table?: string; invoice: PreparedInvoice; initialTemplate?: InvoiceTemplate;
  attachment: ReturnType<typeof sharedAttachmentTarget>; mayIssue: boolean; openTemplates: OpenTemplates; onIssued: () => void;
}) {
  const [picked, setPicked] = useState(initialTemplate);
  const [review, setReview] = useState<Review>();
  const [kind, setKind] = useState<FileKind>();
  const [confirming, setConfirming] = useState(false);
  const [stale, setStale] = useState(false);
  const template = templateToUse(invoice.templates, picked);
  const editable = useEnabledModules(template?.profile_name ?? "").includes("documents") && openTemplates;
  const navigate = useNavigate();
  const { busy, run, error, setError, retryPreview } = useInvoiceAction();
  const guard = useGuardedAction(profile, invoice, template, mayIssue);
  const recordId = invoice.record_id;

  function openInvoice() {
    if (!table || busy) return;
    setConfirming(false);
    if (!useWorkspace.getState().openExactRecord(profile, table, recordId)) {
      setError(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    setReview(undefined);
    setKind(undefined);
    navigate("/record?view=form");
  }

  function prepare(file?: FileKind, save = false, refresh = false) {
    void guard(null, current => run(async () => {
      // Files of another year may be looked at. Issuing starts with the question about the year.
      if (!file && (!await enterInvoiceYear(invoice, template) || !current())) return;
      const cached = refresh ? undefined : reusableReview(review, file);
      const next = cached ?? await reviewInvoice(profile, recordId, template);
      if (!current()) return;
      setReview(next);
      setStale(false);
      if (!file) setConfirming(true);
      else if (!save) setKind(file);
      else if (next[file].length) await download(invoice, next, file);
    }, () => prepare(file, save, true)));
  }

  function issue(request: IssueRequest) {
    if (!mayIssue || busy || !confirming || !review) return;
    void guard(null, current => run(async () => {
      if (!await enterInvoiceYear(invoice, request.template ?? undefined) || !current()) return;
      await submitReview(request, () => {
        if (current()) {
          setConfirming(false);
          setReview(undefined);
          setKind(undefined);
          setStale(true);
        }
      });
      if (current()) onIssued();
    }, () => prepare(undefined, false, true)));
  }

  return <>
    <div className="flex flex-wrap items-end gap-3">
      {table && <Button size="sm" variant="outline" disabled={busy} onClick={openInvoice}>{tr("gui-open-record")}</Button>}
      <TemplateChoice templates={invoice.templates} year={invoice.source_profile} chosen={template} disabled={busy}
        onChoose={next => { setPicked(next); setReview(undefined); setKind(undefined); setError(""); }}
        openTemplates={openTemplates} />
      {editable && template && table && <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
        if (!await switchProfile(template.profile_name)) return;
        navigate(invoiceTemplateRoute({ profile, table, record: recordId }, template));
      }}><FilePenLine />{tr("documents-workspace-edit")}</Button>}
    </div>
    {attachment && <div className="flex flex-wrap gap-2">
      <AttachFile described={!!attachment.description} disabled={busy} onAttach={async (file, description) => {
        let added = false;
        await guard(null, current => run(async () => {
          const result = await attachDocument(attachment, recordId, file, description, current, (target, data) => {
            setReview(undefined);
            setKind(undefined);
            return recordsApi.createRecord(profile, target, data);
          });
          if (result === "postman-attachment-added") {
            added = true;
            useWorkspace.getState().bumpRecordDataRevision();
            toast.success(tr(result, { name: file.name }));
          } else if (result) setError(tr(result));
        }));
        return added;
      }} />
    </div>}
    <FileActions busy={busy} files={review} onFile={prepare} />
    {!confirming && busy && <LoadingStatus label={tr("common-loading")} />}
    {!confirming && retryPreview && <PdfRetry onRetry={retryPreview} />}
    {!confirming && error && <ErrorAlert>{error}</ErrorAlert>}
    {stale && <FeedbackAlert tone="warning">{tr("outgoing-review-again")}</FeedbackAlert>}
    {review && !confirming && <>
      <Findings review={review} />
      <FilePreview files={review} kind={kind} onDownload={() => prepare("pdf", true)} />
    </>}
    {mayIssue
      ? <Button className="justify-self-start" disabled={busy} onClick={() => prepare()}>{tr("outgoing-issue")}</Button>
      : <p className="text-muted-foreground">{tr("printed-no-right-issue")}</p>}
    {confirming && review && <IssueDialog key={review.preview.review_sha256} profile={profile} invoice={invoice} review={review}
      busy={busy} error={error} retryPreview={retryPreview}
      onClose={() => { setConfirming(false); setError(""); }} onIssue={issue} onEdit={table ? openInvoice : undefined} />}
  </>;
}
