import { documentTitle, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import type { InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { canonicalTableName } from "@/tables/lib/tableNames";
import type { RecordSource } from "./api";

/** The documents that a year keeps of a record, and its templates that can still make one. */
export type OwnDocuments = { documents: { document: DocumentSnapshot; label: string }[]; templates: InvoiceTemplateSummary[] };

/** Each document once, under the name of its template while that is still in use. A document that only links the record counts too. */
export function ownDocuments({ profile, table, record }: RecordSource, documents: DocumentSnapshot[], templates: InvoiceTemplateSummary[]): OwnDocuments {
  const own = templates.filter(template => canonicalTableName(template.inputTableName) === canonicalTableName(table));
  const made = new Set(documents.filter(({ source_records: [root] }) => root?.profile_name === profile && root.record_id === record
    && canonicalTableName(root.table_name) === canonicalTableName(table)).map(document => document.template_revision_id));
  return {
    documents: documents.map(document => ({ document, label: [
      own.find(template => template.templateRevisionId === document.template_revision_id)?.templateName, documentTitle(document),
    ].filter(Boolean).join(" · ") })),
    templates: own.filter(template => !made.has(template.templateRevisionId)),
  };
}
