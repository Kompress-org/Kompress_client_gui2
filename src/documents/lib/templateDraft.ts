import type { TextPdfLayout } from "../api";
import type { ExistingTextTables } from "./invoiceHydration.ts";
import type { InvoiceTemplateSummary, TemplateHeads } from "./invoiceTemplates";

type DocumentDraft = {
  name: string;
  table: string;
  path: string;
  source: string;
  layout: TextPdfLayout;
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
    || Object.keys(defaultLayout).some((key) => draft.layout[key as keyof TextPdfLayout] !== layout[key as keyof TextPdfLayout]);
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

export function importedText(source: string) {
  return source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function importedName(filename: string) {
  return filename.replace(/\.(typ|txt)$/i, "").toLocaleLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "invoice";
}

export type TextTemplateDraft = {
  name: string;
  // Saved only in the profile, not in the shared library.
  profileLocal?: boolean;
  source: string;
  layout: TextPdfLayout;
  filename: string;
  root: string;
  parentLinks: Record<string, string>;
  base?: TemplateHeads;
};

export function textDraft(layout: TextPdfLayout, template?: InvoiceTemplateSummary, base?: TemplateHeads): TextTemplateDraft {
  return {
    name: template?.templateName ?? "", profileLocal: template?.profileLocal, source: template?.sourceCode ?? "",
    layout: { ...layout, ...template?.pdfLayout }, filename: "", root: template?.existingTables?.root_table ?? template?.inputTableName ?? "",
    parentLinks: {}, base,
  };
}
