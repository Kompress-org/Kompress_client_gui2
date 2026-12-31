import { useEffect, useState } from "react";
import { DEFAULT_TEXT_PDF_LAYOUT, documentsApi } from "@/documents/api";
import { startTable } from "@/documents/lib/invoiceHydration";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { TemplateWarnings } from "@/documents/components/TemplateWarnings";
import { readRecordPreview } from "@/documents/textEditor/recordPreview";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import { chooseProfile } from "@/workspace/profile_switch/profileSwitch";
import type { TemplateSetup } from "./useTemplateSetup";

type Result = { url?: string; warnings?: string[]; error?: string; busy?: boolean };

/** The PDF of a real record with the connections chosen in the form. Saving never needs it. */
export function TemplatePreview({ setup, disabled }: { setup: TemplateSetup; disabled: boolean }) {
  const { state, form, tables, fields } = setup;
  const { profile, format, source } = form;
  const reads = state?.plan.reads;
  const root = reads && tables && startTable(tables, reads.existingTables.root_table, profile);
  const layout = form.layout ?? (state?.active ?? state?.published)?.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT;
  const [picking, setPicking] = useState(false);
  const [record, setRecord] = useState<{ profile: string; table: string; id: string }>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const id = record && record.profile === profile && record.table === root?.name ? record.id : undefined;

  useEffect(() => {
    setResult(undefined);
    if (!id || !reads || !tables || !fields) return;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    void (async () => {
      const { data } = await readRecordPreview(recordsApi, { profile, tables, fields, format, signal }, reads, id);
      const json = JSON.stringify(data);
      const { pdf, warnings } = format === "typst" ? await documentsApi.renderInvoicePdf(profile, source, json)
        : await documentsApi.renderTextPdf(profile, await documentsApi.renderTextInvoice(source, json), layout);
      if (signal.aborted) return;
      url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
      setResult({ url, warnings });
    })().catch(cause => {
      if (!signal.aborted) setResult({ error: translateError(cause), busy: isRendererBusy(cause) });
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, reads, tables, fields, profile, format, source, layout, attempt]);

  if (!root || root.issued === "list") return null;
  return <section className="min-w-0 space-y-2">
    <h3 className="font-medium">{tr("gui-preview")}</h3>
    <div className="flex flex-wrap items-center gap-2">
      {/* Records are read only in the selected profile, so the one of the form gets selected first. */}
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => void chooseProfile(profile).then(chosen => setPicking(chosen))}>
        {tr("text-workspace-choose")}
      </Button>
      {id && <span className="text-muted-foreground">#{id} · {root.name}</span>}
    </div>
    <RecordPickDialog key={JSON.stringify([profile, root.name])} open={picking && !disabled} onOpenChange={setPicking}
      profile={root.profileName ?? profile} targetTable={root.name} fieldName={root.name}
      onChoose={picked => {
        const chosen = normalizeRecordId(picked);
        if (chosen) setRecord({ profile, table: root.name, id: chosen });
      }} />
    {id && !result && <p role="status" className="text-muted-foreground">{tr("common-loading")}</p>}
    {result?.busy ? <PdfRetry onRetry={() => setAttempt(value => value + 1)} /> : result?.error && <ErrorAlert>{result.error}</ErrorAlert>}
    {result?.warnings && <TemplateWarnings warnings={result.warnings} />}
    {result?.url && <PdfViewer url={result.url} title={tr("gui-preview")} allowOutput={false} className="h-[60dvh] w-full" />}
    {result?.url && <p className="text-muted-foreground">{tr("text-workspace-record-note")}</p>}
  </section>;
}
