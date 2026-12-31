import { translate as tr } from "@/i18n";
import { conditionText } from "./model";
import type { RecordDocumentsFound } from "./useRecordDocuments";

/** Without an invoice it says what the record still needs before a connection makes one. */
export function NoInvoice({ invoices, own }: RecordDocumentsFound) {
  if (invoices?.invoices.length) return null;
  if (!invoices?.followed) return own?.documents.length || own?.templates.length ? null
    : <p className="max-w-72 p-2 text-sm">{tr("record-docs-nothing")}</p>;
  return <div className="max-w-72 space-y-1 p-2 text-sm">
    <p>{tr("record-docs-none")}</p>
    {invoices.conditions.length > 0 && <>
      <p className="text-muted-foreground">{tr("record-docs-needs")}</p>
      <ul className="list-inside list-disc">{invoices.conditions.map(condition => conditionText(condition))
        .map(text => <li key={text}><bdi>{text}</bdi></li>)}</ul>
    </>}
  </div>;
}
