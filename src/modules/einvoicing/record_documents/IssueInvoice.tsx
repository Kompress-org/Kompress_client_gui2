import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { translate as tr, useTranslation } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import type { IssueRequest } from "../outgoing/api";
import { IssueDialog } from "../outgoing/DraftInvoice";
import { enterInvoiceYear, reviewInvoice, submitReview, type Review } from "../outgoing/files";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { templateToUse, usableTemplates } from "../printed/model";
import { TemplateChoice, type OpenTemplates } from "../printed/TemplateChoice";
import { useInvoiceAction } from "../useInvoiceAction";
import { documentLanguages, type RecordInvoice } from "./api";

/** The final step. One template of the person's own prints the issued PDF, several wait for a choice,
 * and without any the standard invoice is archived. */
export function IssueInvoice({ profile, record: { invoice }, openTemplates, onOpenInvoice, onClose, onIssued }: {
  profile: string; record: RecordInvoice; openTemplates: OpenTemplates;
  onOpenInvoice: () => void; onClose: () => void; onIssued: () => void;
}) {
  const { language } = useTranslation();
  const [template, setTemplate] = useState(() => templateToUse(invoice.templates));
  const choosing = !template && usableTemplates(invoice.templates).length > 0;
  const [review, setReview] = useState<Review>();
  const [attempt, setAttempt] = useState(0);
  const { busy, run, error, retryPreview } = useInvoiceAction();
  const guard = useGuardedAction(profile, invoice, template);
  const again = () => setAttempt(count => count + 1);

  const prepare = useEffectEvent((isCurrent: () => boolean) => run(async () => {
    if (!await enterInvoiceYear(invoice, template)) { if (isCurrent()) onClose(); return; }
    const next = await reviewInvoice(profile, invoice.record_id, template, template ? undefined : documentLanguages[language]);
    if (isCurrent()) setReview(next);
  }, again));
  useEffect(() => {
    setReview(undefined);
    if (choosing) return;
    let current = true;
    void prepare(() => current);
    return () => { current = false; };
  }, [profile, invoice, template, choosing, language, attempt]);

  function issue(request: IssueRequest) {
    if (busy || !review) return;
    void guard(null, current => run(async () => {
      if (!await enterInvoiceYear(invoice, request.template ?? undefined) || !current()) return;
      // The invoice changed after the review. It has to be seen again.
      await submitReview(request, () => { if (current()) setReview(undefined); });
      if (!current()) return;
      toast.success(tr("outgoing-issued"));
      onIssued();
    }, again));
  }

  if (review) return <IssueDialog key={review.preview.review_sha256} profile={profile} invoice={invoice} review={review}
    busy={busy} error={error} retryPreview={retryPreview} onClose={onClose} onIssue={issue} onEdit={onOpenInvoice} />;
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="min-w-0">
      <DialogHeader>
        <DialogTitle>{tr("record-docs-issue")} <bdi>{invoice.number || "#" + invoice.record_id}</bdi></DialogTitle>
        <DialogDescription>{invoiceSummary(invoice)}</DialogDescription>
      </DialogHeader>
      {choosing && <TemplateChoice templates={invoice.templates} year={invoice.source_profile} chosen={template}
        onChoose={setTemplate} openTemplates={openTemplates} />}
      {busy && <LoadingStatus label={tr("common-loading")} />}
      {retryPreview && <PdfRetry onRetry={retryPreview} />}
      {error && <>
        <ErrorAlert>{error}</ErrorAlert>
        <Button className="justify-self-start" variant="outline" disabled={busy} onClick={again}>{tr("common-retry")}</Button>
      </>}
    </DialogContent>
  </Dialog>;
}
