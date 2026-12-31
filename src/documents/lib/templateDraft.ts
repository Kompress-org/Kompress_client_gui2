import type { TextPdfLayout } from "../api";
import type { ProfileTemplateAccess } from "../../auth/authz";
import { parentScope, type ExistingTextTables } from "./invoiceHydration.ts";
import type { InvoiceTemplateSummary, TemplateHeads } from "./invoiceTemplates";
import type { LinkMode } from "../../tables/lib/linkMode";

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

export function importedText(source: string) {
  return source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function importedName(filename: string) {
  return filename.replace(/\.(typ|txt)$/i, "").toLocaleLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "invoice";
}

export type PrivateTemplateDraft = {
  id: number;
  name: string;
  // Saved only in the profile, not in the shared library.
  profileLocal?: boolean;
  source: string;
  layout: TextPdfLayout;
  filename: string;
  root: string;
  createTable: string | null;
  parentLinks: Record<string, string>;
  linkModes: Record<string, LinkMode>;
  base?: TemplateHeads;
  registered?: { id: string; signature: string };
};

export function textDraft(layout: TextPdfLayout, template?: InvoiceTemplateSummary, base?: TemplateHeads): PrivateTemplateDraft {
  return {
    id: 0, name: template?.templateName ?? "", profileLocal: template?.profileLocal, source: template?.sourceCode ?? "",
    layout: { ...layout, ...template?.pdfLayout }, filename: "", root: template?.existingTables?.root_table ?? template?.inputTableName ?? "",
    createTable: null, parentLinks: {}, linkModes: {}, base,
  };
}

export function copyTextDraft(draft: PrivateTemplateDraft, catalogue: InvoiceTemplateSummary[], attachment?: InvoiceTemplateSummary["existingTables"]) {
  const base = draft.name.trim() || "template";
  let name = base + "_copy";
  let index = 2;
  while (catalogue.some(template => template.templateName.toLocaleLowerCase() === name.toLocaleLowerCase())) name = base + "_copy_" + index++;
  const parentLinks = { ...draft.parentLinks };
  if (attachment && attachment.root_table === draft.root) {
    for (const list of attachment.lists) {
      const scope = list.collection_path;
      const parentPath = parentScope(scope);
      const parent = parentPath ? attachment.lists.find(item => item.collection_path === parentPath)?.table_name : attachment.root_table;
      if (!parent) continue;
      const key = attachmentLinkKey(attachment.root_table, { scope, parent, table: list.table_name, links: [] });
      parentLinks[key] ??= list.parent_link;
    }
  }
  return { ...draft, id: 0, name, parentLinks, base: undefined, registered: undefined };
}

// The workspace replaces its session object on logout or a server, endpoint or user change.
// Never serialize a preview, record id, test values, or any of the editor's transient state.
type DraftSession = { isCurrent(): boolean };
let nextSessionId = 0;
const sessions = new WeakMap<DraftSession, { key: number; drafts: Map<string, Map<number, PrivateTemplateDraft>>; nextId: number }>();

// Administrators keep the drafts of both scopes together. Creators have their own, always for the profile.
export function templateDrafts(session: DraftSession, profile: string, access: ProfileTemplateAccess = "admin") {
  const previous = sessions.get(session);
  const store = previous ?? { key: ++nextSessionId, drafts: new Map<string, Map<number, PrivateTemplateDraft>>(), nextId: 1 };
  if (!previous) sessions.set(session, store);
  const scope = JSON.stringify([profile, access]);
  const drafts = store.drafts.get(scope) ?? new Map<number, PrivateTemplateDraft>();
  store.drafts.set(scope, drafts);
  return {
    key: store.key,
    list: () => session.isCurrent() ? [...drafts.values()] : [],
    save(draft: PrivateTemplateDraft) {
      if (!session.isCurrent()) return;
      const { name, source, layout, filename, root, createTable, parentLinks, linkModes, base, registered } = draft;
      const profileLocal = access === "creator" || draft.profileLocal || undefined;
      const saved = { id: draft.id || store.nextId++, name, profileLocal, source, layout, filename, root, createTable, parentLinks, linkModes, base, registered };
      drafts.set(saved.id, saved);
      return saved;
    },
    discard(id: number) {
      if (session.isCurrent()) drafts.delete(id);
    },
  };
}

export function draftRegistrationSignature(name: string, inputTable: string, source: string, layout: TextPdfLayout) {
  return JSON.stringify([name.trim(), inputTable, source, layout]);
}

export function draftPublication(draft: PrivateTemplateDraft, current: TemplateHeads, signature: string) {
  const base = draft.base ?? { active: null, published: null };
  if (draft.registered) {
    if (base.active === current.active && draft.registered.id === current.published && draft.registered.signature === signature) return "retry";
    return "stale";
  }
  return base.active === current.active && base.published === current.published ? "publish" : "stale";
}
