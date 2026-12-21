import { useEffect, useState } from "react";
import { FileDown } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { documentsApi } from "@/documents/api";
import { translate as tr, translateError } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import type { ActivePaymentNotice, InvoiceCorrection } from "./correction";
import { Severity, invoiceFields, invoicePdfText, type ReceivedDiscrepancy, type ReceivedInvoice, type ReceivedVatDifference } from "./receivedInvoice";

function Download({ id, data }: { id: string; data: string | Uint8Array }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError("");
    try {
      const ext = typeof data === "string" ? "xml" : "pdf";
      const path = await save({ defaultPath: `received-${id}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!path) return;
      if (typeof data === "string") await writeTextFile(path, data);
      else await writeFile(path, data);
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <Button size="sm" variant="outline" disabled={busy} onClick={download}><FileDown />
      {tr(typeof data === "string" ? "inbox-save-xml" : "print-invoice-save-pdf")}
    </Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
  </div>;
}

function PdfPreview({ id, text }: { id: string; text: string }) {
  const [rendered, setRendered] = useState<{ bytes: Uint8Array; url: string }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    let url = "";
    setRendered(undefined);
    setError("");
    void documentsApi.renderTextPdf(text, null).then(result => {
      if (!current) return;
      const bytes = Uint8Array.from(result.pdf);
      url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setRendered({ bytes, url });
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [text]);
  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!rendered) return <p role="status">{tr("common-loading")}</p>;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">{tr("inbox-generated")}</p>
      <Download id={id} data={rendered.bytes} />
    </div>
    <object data={rendered.url} type="application/pdf" aria-label={tr("record-documents-preview")} className="h-[55dvh] w-full">
      <p>{tr("print-invoice-preview-unavailable")}</p>
    </object>
  </div>;
}

export function ReceivedPreview({ id, xml, digest, invoice, correction, activePayment, differences, discrepancies }: {
  id: string; xml: string; digest: string; invoice: ReceivedInvoice | null; differences: ReceivedVatDifference[];
  discrepancies: ReceivedDiscrepancy[]; correction: InvoiceCorrection | null; activePayment: ActivePaymentNotice | null;
}) {
  const view = invoice && invoiceFields(invoice, formatTemporal, tr, correction, activePayment);
  const affected = new Map<string, Severity>();
  for (const row of discrepancies) {
    if (row.line_id && affected.get(row.line_id) !== Severity.Error) affected.set(row.line_id, row.severity);
  }
  const [tab, setTab] = useState(view ? "fields" : "xml");
  return <Tabs value={tab} onValueChange={setTab} className="min-w-0">
    <TabsList className="max-w-full overflow-x-auto">
      {view && <TabsTrigger value="fields">{tr("inbox-details")}</TabsTrigger>}
      {view && <TabsTrigger value="pdf">PDF</TabsTrigger>}
      <TabsTrigger value="xml">{tr("inbox-original")}</TabsTrigger>
    </TabsList>
    {view && <TabsContent value="fields" className="grid min-w-0 gap-4 text-sm">
      <dl className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
        {view.fields.map(([label, value], i) => <div key={i} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{tr(label)}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]"><bdi>{value}</bdi></dd>
        </div>)}
      </dl>
      {view.tables.map(table => <section key={table.title} className="min-w-0">
        <h3 className="mb-1 font-semibold">{tr(table.title)}</h3>
        <div className="max-h-64 overflow-auto rounded-lg border"><Table>
          <TableHeader><TableRow>{table.labels.map(label => <TableHead key={label} className="bg-muted last:text-right">{tr(label)}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{table.rows.map((row, i) => {
            const severity = table.highlightLines && affected.get(row[0]);
            return <TableRow key={i} className={severity === Severity.Error ? "bg-destructive/10" : severity ? "bg-warning-surface" : ""}>
              {row.map((value, j) => <TableCell key={j} className="tabular-nums [overflow-wrap:anywhere] last:text-right">
                <bdi>{value}</bdi>
                {j === 0 && severity && <p className="text-xs font-medium">
                  {tr(severity === Severity.Error ? "inbox-calculation-error" : "inbox-calculation-warning")}
                </p>}
              </TableCell>)}
            </TableRow>;
          })}</TableBody>
        </Table></div>
      </section>)}
      <dl className="ml-auto grid w-full max-w-sm gap-1">
        {view.totals.map(([label, value]) => <div key={label} className={`flex justify-between gap-3 ${label === "inbox-gross" || label === "inbox-payable" ? "border-t pt-1 font-semibold" : ""}`}>
          <dt>{tr(label)}</dt><dd className="tabular-nums">{value}</dd>
        </div>)}
      </dl>
    </TabsContent>}
    {view && tab === "pdf" && <TabsContent value="pdf"><PdfPreview id={id} text={invoicePdfText(view, digest, tr, differences, discrepancies)} /></TabsContent>}
    <TabsContent value="xml" className="grid min-w-0 gap-2">
      <Download id={id} data={xml} />
      <pre className="max-h-[45dvh] overflow-auto rounded-md border bg-muted p-3 text-xs">{xml}</pre>
    </TabsContent>
  </Tabs>;
}
