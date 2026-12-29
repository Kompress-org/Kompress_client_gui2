import { useState } from "react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { einvoicingApi, type PreparedInvoice } from "../api";
import { CheckFindings, ConfirmationWarnings } from "../CheckFindings";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { RunInvoiceAction } from "../useInvoiceAction";
import { DocumentPdf } from "./DocumentPdf";
import { objection, templateKey, templateToUse, Way, type InvoiceTarget, type InvoiceTemplate, type PrintedCheck, type PrintedInvoice } from "./model";
import { TemplateChoice, type OpenTemplates } from "./TemplateChoice";

/** Only PDF closes the invoice for good, so it first says what that means. */
export function onlyPdfConfirmation(invoice: PreparedInvoice, template?: InvoiceTemplate, issues: PrintedCheck["issues"] = []): ConfirmRequest {
  const against = objection(Way.OnlyPdf, invoice.suggestion);
  return {
    title: tr("printed-confirm", { number: invoice.number }),
    description: <>
      <bdi className="block font-medium text-foreground">{invoiceSummary(invoice)}</bdi>
      {template && <bdi className="block">{template.profile_name} · {template.template_name}</bdi>}
      <span className="block">{tr("documents-workspace-pdf-lock")}</span>
      {tr("printed-confirm-help")}{against && <> {tr(against)}</>}
      <ConfirmationWarnings issues={issues} />
    </>,
    confirmLabel: tr("printed-issue-only"),
    tone: "warning",
  };
}

/** What a check found, with the PDF as it would be issued. */
export function PrintedFindings({ check, number }: { check: PrintedCheck; number: string }) {
  return <div className="grid min-w-0 grid-cols-1 gap-2">
    <FeedbackAlert tone={check.can_issue ? "success" : "warning"}>{tr(check.can_issue ? "printed-ready" : "printed-not-ready")}</FeedbackAlert>
    <CheckFindings check={{ issues: check.issues, provider_findings_omitted: 0 }} />
    {check.revision && <DocumentPdf number={number} document={{ ...check.revision, version_number: check.revision.expected_version_number }} />}
  </div>;
}

/** Issues the reviewed draft. When the data changed meanwhile nothing is issued and `look` checks it again. */
export async function issueReviewed<Issued>(issue: () => Promise<Issued>, refused: () => void, look?: () => Promise<void>) {
  try { return await issue(); }
  catch (cause) {
    refused();
    // The refusal stays above the new check, so a check that fails too is not reported.
    if (look && grpcErrorCode(cause) === ConnectionErrorCode.Aborted) await look().catch(() => {});
    throw cause;
  }
}

/** Check, look at the PDF, issue it. The same steps for an open invoice and for an accepted one that has no PDF yet. */
export function PrintInvoice({ profile, target, number, templates, year, busy, run, confirm, openTemplates, onIssued, onRefused, review }: {
  profile: string; target: InvoiceTarget; number: string; templates: InvoiceTemplate[]; year?: string;
  busy: boolean; run: RunInvoiceAction; confirm?: (check: PrintedCheck) => ConfirmRequest; openTemplates: OpenTemplates;
  onIssued: (document: PrintedInvoice) => void; onRefused: () => void;
  review?: { template?: InvoiceTemplate; onCheck: () => void };
}) {
  const [picked, setPicked] = useState<InvoiceTemplate>();
  const [check, setCheck] = useState<{ template: string; result: PrintedCheck }>();
  const template = review ? review.template : templateToUse(templates, picked);
  // Another template, or a newer version of this one, has to be checked again.
  const checked = template && check?.template === templateKey(template) ? check.result : undefined;
  const guard = useGuardedAction(profile, JSON.stringify(target), template, checked, templates, busy);

  async function look() {
    if (!template) return;
    review?.onCheck();
    setCheck(undefined);
    const result = await einvoicingApi.checkPrinted(profile, target, template);
    setCheck({ template: templateKey(template), result });
  }
  async function issue() {
    if (busy || !checked?.can_issue || !checked.revision) return;
    const { revision } = checked;
    await guard(confirm?.(checked) ?? null, () => run(async () => onIssued(await issueReviewed(
      () => einvoicingApi.issuePrinted(profile, target, revision),
      () => { setCheck(undefined); onRefused(); }, review ? undefined : look))));
  }

  return <>
    {!review && <TemplateChoice templates={templates} year={year} chosen={template} disabled={busy} onChoose={setPicked} openTemplates={openTemplates} />}
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={busy || !template} onClick={() => void run(look)}>{tr("einvoicing-check")}</Button>
      <Button disabled={busy || !checked?.can_issue || !checked.revision} onClick={() => void issue()}>
        {tr("Record" in target ? "printed-issue-only" : "printed-issue")}
      </Button>
      {template && !checked && <span className="text-sm text-muted-foreground">{tr("printed-check-first")}</span>}
    </div>
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {checked && <PrintedFindings check={checked} number={number} />}
  </>;
}
