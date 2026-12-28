import type { TextPdfLayout } from "../api";
import type { ExistingTextTables } from "./invoiceHydration";
import type { InvoiceTemplateSummary } from "./invoiceTemplates";

type DocumentDraft = {
  name: string;
  table: string;
  path: string;
  source: string;
  layout: TextPdfLayout;
  listRows: Record<string, number>;
  positions: Record<string, number>;
  values: Record<string, string>;
  sampleEdited: boolean;
};

export function documentTemplateEdited(
  draft: DocumentDraft,
  editing: Pick<InvoiceTemplateSummary, "templateName" | "inputTableName" | "format" | "sourceCode" | "pdfLayout"> | undefined,
  defaultLayout: TextPdfLayout,
) {
  // Typst edits start with the saved name and table, but require a new file.
  const layout = editing?.pdfLayout ?? defaultLayout;
  return draft.name !== (editing?.templateName ?? "")
    || draft.table !== (editing?.inputTableName ?? "")
    || draft.path !== ""
    || draft.source !== (editing?.format === "text" ? editing.sourceCode : "")
    || Object.keys(defaultLayout).some((key) => draft.layout[key as keyof TextPdfLayout] !== layout[key as keyof TextPdfLayout])
    || Object.values(draft.listRows).some((rows) => rows !== 2)
    || Object.values(draft.positions).some((row) => row !== 1)
    || Object.keys(draft.values).length > 0
    || draft.sampleEdited;
}

type Mapping = { inputTableName: string; fieldPaths: string[]; templateVersionId: string };

// Keep the mapping mounted when only the sample, layout or wording changes.
export function templateMappingKey(mapping: Mapping) {
  return JSON.stringify([mapping.inputTableName, mapping.fieldPaths, mapping.templateVersionId]);
}

// Editing the text temporarily removes the table match while the new outline loads.
// Reuse a parent link only for the same list and pair of tables.
export function attachmentLinkKey(root: string, { scope, table, parent }: ExistingTextTables["lists"][number]) {
  return JSON.stringify([root, scope, table, parent]);
}

export function attachmentChoices(match: ExistingTextTables, parentLinks: Record<string, string>): Record<string, string> {
  return Object.fromEntries(match.lists.map(list => {
    const link = parentLinks[attachmentLinkKey(match.root, list)];
    return [list.scope, list.links.includes(link) ? link : ""];
  }));
}

export async function allowMappingPreview(
  edited: Mapping | null,
  next: Mapping,
  usesSavedMapping: boolean,
  confirmDiscard: () => Promise<boolean>,
  isCurrent: () => boolean,
) {
  if (!isCurrent()) return false;
  if (!edited || (!usesSavedMapping && templateMappingKey(next) === templateMappingKey(edited))) return true;
  return await confirmDiscard() && isCurrent();
}
